from decimal import Decimal
import math
import uuid
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_optional_user
from app.models import (
    Order,
    OrderItem,
    Product,
    ProductVariant,
    PromoCode,
    StockBatch,
    User,
)
from app.schemas.schemas import (
    CheckoutRequest,
    OrderOut,
    OrderStatusUpdate,
    ProductOut,
    PromoValidateRequest,
    PromoValidateResponse,
    VariantOut,
)

router = APIRouter(prefix="/api", tags=["Storefront"])

FREE_SHIPPING_THRESHOLD = Decimal("300000")
BASE_SHIPPING_RATE_PER_KG = Decimal("15000")


def _variant_stock_total(variant: ProductVariant) -> int:
    return sum(max(0, b.quantity) for b in variant.batches)


def _deduct_stock_fefo(db: Session, variant: ProductVariant, qty_needed: int) -> None:
    """Deduct stock from batches ordered by earliest expiry date (FEFO)."""
    batches = (
        db.query(StockBatch)
        .filter(StockBatch.variant_id == variant.id, StockBatch.quantity > 0)
        .order_by(StockBatch.expires_at.asc().nullslast(), StockBatch.id.asc())
        .all()
    )
    available = sum(b.quantity for b in batches)
    if available < qty_needed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Stok tidak cukup untuk {variant.sku} (tersedia {available}, diminta {qty_needed})",
        )

    remaining = qty_needed
    for batch in batches:
        if remaining <= 0:
            break
        take = min(batch.quantity, remaining)
        batch.quantity -= take
        remaining -= take


def _calculate_promo(db: Session, code: str | None, subtotal: Decimal) -> tuple[Decimal, str]:
    if not code:
        return Decimal("0"), ""
    promo = db.query(PromoCode).filter(PromoCode.code == code.strip().upper(), PromoCode.is_active.is_(True)).first()
    if not promo:
        return Decimal("0"), "Kode promo tidak ditemukan atau tidak aktif"
    if subtotal < promo.min_purchase:
        return Decimal("0"), f"Minimal belanja Rp {int(promo.min_purchase):,} untuk kode ini"
    if promo.discount_type == "percent":
        discount = (subtotal * promo.discount_value / Decimal("100")).quantize(Decimal("1"))
    else:
        discount = min(subtotal, promo.discount_value)
    return discount, f"Promo {promo.code} berhasil diterapkan"


@router.get("/products", response_model=list[ProductOut])
def list_products(
    q: str | None = Query(default=None),
    category: str | None = Query(default=None),
    sort: str = Query(default="default"),
    db: Session = Depends(get_db),
) -> list[ProductOut]:
    query = db.query(Product).filter(Product.is_active.is_(True))
    if q:
        like_q = f"%{q.strip()}%"
        query = query.filter(Product.name.ilike(like_q) | Product.description.ilike(like_q))
    if category and category.lower() != "all":
        query = query.filter(Product.category.ilike(f"%{category.strip()}%"))

    products = query.all()
    result: list[ProductOut] = []
    for p in products:
        variants_out = [
            VariantOut(
                id=v.id,
                sku=v.sku,
                variant_name=v.variant_name,
                unit=v.unit,
                base_price=v.base_price,
                discount_price=v.discount_price,
                weight_grams=v.weight_grams,
                stock_total=_variant_stock_total(v),
                image_url=v.image_url,
            )
            for v in p.variants
            if v.is_active
        ]
        result.append(
            ProductOut(
                id=p.id,
                base_sku=p.base_sku,
                name=p.name,
                category=p.category,
                description=p.description,
                variants=variants_out,
            )
        )

    if sort == "price_asc":
        result.sort(
            key=lambda prod: min(
                (v.discount_price or v.base_price) for v in prod.variants
            )
            if prod.variants
            else Decimal("0")
        )
    elif sort == "price_desc":
        result.sort(
            key=lambda prod: max(
                (v.discount_price or v.base_price) for v in prod.variants
            )
            if prod.variants
            else Decimal("0"),
            reverse=True,
        )
    return result


@router.post("/promo/validate", response_model=PromoValidateResponse)
def validate_promo(payload: PromoValidateRequest, db: Session = Depends(get_db)) -> PromoValidateResponse:
    discount, msg = _calculate_promo(db, payload.code, payload.subtotal)
    return PromoValidateResponse(
        valid=discount > 0,
        code=payload.code.strip().upper(),
        discount_amount=discount,
        message=msg,
    )


@router.post("/checkout", response_model=OrderOut, status_code=status.HTTP_201_CREATED)
def checkout(
    payload: CheckoutRequest,
    db: Session = Depends(get_db),
    user: User | None = Depends(get_optional_user),
) -> OrderOut:
    subtotal = Decimal("0")
    total_weight_grams = 0
    order_items_to_add: list[OrderItem] = []

    for item in payload.items:
        variant = db.query(ProductVariant).filter(ProductVariant.id == item.variant_id).first()
        if not variant:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Variant {item.variant_id} not found")

        _deduct_stock_fefo(db, variant, item.quantity)

        unit_price = variant.discount_price if variant.discount_price else variant.base_price
        line_subtotal = unit_price * item.quantity
        subtotal += line_subtotal
        total_weight_grams += variant.weight_grams * item.quantity

        order_items_to_add.append(
            OrderItem(
                variant_id=variant.id,
                product_name_snapshot=f"{variant.product.name} - {variant.variant_name}",
                quantity=item.quantity,
                unit_price=unit_price,
                subtotal=line_subtotal,
            )
        )

    discount_amount, _ = _calculate_promo(db, payload.promo_code, subtotal)
    net_subtotal = max(Decimal("0"), subtotal - discount_amount)

    weight_kg = max(1, math.ceil(total_weight_grams / 1000))
    shipping_cost = Decimal("0") if net_subtotal >= FREE_SHIPPING_THRESHOLD else BASE_SHIPPING_RATE_PER_KG * weight_kg
    total_amount = net_subtotal + shipping_cost

    order_number = f"WEB-{uuid.uuid4().hex[:8].upper()}"
    order = Order(
        order_number=order_number,
        user_id=user.id if user else None,
        channel="web_store",
        status="processing",
        customer_name=payload.customer_name.strip(),
        shipping_address=payload.shipping_address.strip(),
        city=payload.city.strip(),
        courier=payload.courier.strip(),
        tracking_number=f"SBX-{uuid.uuid4().hex[:6].upper()}",
        shipping_cost=shipping_cost,
        promo_code=payload.promo_code.strip().upper() if payload.promo_code and discount_amount > 0 else None,
        discount_amount=discount_amount,
        total_amount=total_amount,
        items=order_items_to_add,
    )
    db.add(order)
    db.commit()
    db.refresh(order)

    return OrderOut.model_validate(order, from_attributes=True)


@router.get("/orders/track/{order_number}", response_model=OrderOut)
def track_order(order_number: str, db: Session = Depends(get_db)) -> OrderOut:
    order = db.query(Order).filter(Order.order_number == order_number.strip().upper()).first()
    if not order:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
    return OrderOut.model_validate(order, from_attributes=True)


@router.patch("/admin/orders/{order_number}/status", response_model=OrderOut)
def update_order_status(order_number: str, payload: OrderStatusUpdate, db: Session = Depends(get_db)) -> OrderOut:
    allowed = {"new", "processing", "packing", "shipped", "completed", "cancelled"}
    new_status = payload.status.strip().lower()
    if new_status not in allowed:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Status must be one of {sorted(allowed)}")

    order = db.query(Order).filter(Order.order_number == order_number.strip().upper()).first()
    if not order:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")

    order.status = new_status
    db.commit()
    db.refresh(order)
    return OrderOut.model_validate(order, from_attributes=True)
