from datetime import date, timedelta
from decimal import Decimal
import io
import uuid
import openpyxl
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models import (
    Order,
    OrderItem,
    ProductVariant,
    RawMaterial,
    StockBatch,
    StockTake,
)
from app.schemas.schemas import OrderOut, QuickOrderRequest, StockTakeRequest

router = APIRouter(prefix="/api/ops", tags=["Ops Hub"])

EXTERNAL_STATUS_MAP = {
    "perlu dikirim": "processing",
    "sedang dikemas": "packing",
    "dikirim": "shipped",
    "selesai": "completed",
    "dibatalkan": "cancelled",
    "batal": "cancelled",
}


def _normalize_status(raw_status: str | None) -> str:
    if not raw_status:
        return "new"
    key = raw_status.strip().lower()
    return EXTERNAL_STATUS_MAP.get(key, key if key in {"new", "processing", "packing", "shipped", "completed", "cancelled"} else "new")


@router.get("/dashboard")
def get_dashboard(db: Session = Depends(get_db)) -> dict:
    today = date.today()
    expiry_cutoff = today + timedelta(days=60)

    orders = db.query(Order).all()
    active_orders = [o for o in orders if o.status != "cancelled"]
    orders_to_process = sum(1 for o in orders if o.status in {"new", "processing", "packing"})
    total_sales = sum(o.total_amount for o in active_orders)

    channel_totals: dict[str, dict] = {}
    daily_totals: dict[str, Decimal] = {}
    for o in active_orders:
        entry = channel_totals.setdefault(o.channel, {"channel": o.channel, "orders": 0, "sales": Decimal("0")})
        entry["orders"] += 1
        entry["sales"] += o.total_amount
        day_key = o.created_at.date().isoformat() if o.created_at else today.isoformat()
        daily_totals[day_key] = daily_totals.get(day_key, Decimal("0")) + o.total_amount

    variants = db.query(ProductVariant).all()
    below_min_products = 0
    for v in variants:
        qty = sum(max(0, b.quantity) for b in v.batches)
        if qty < v.min_stock:
            below_min_products += 1

    raw_materials = db.query(RawMaterial).all()
    below_min_materials = sum(1 for m in raw_materials if m.stock_qty < m.min_stock)

    expiring_batches = (
        db.query(StockBatch)
        .filter(StockBatch.expires_at.is_not(None), StockBatch.expires_at <= expiry_cutoff, StockBatch.quantity > 0)
        .order_by(StockBatch.expires_at.asc())
        .all()
    )

    product_sales: dict[str, dict] = {}
    for o in active_orders:
        for item in o.items:
            key = item.product_name_snapshot
            rec = product_sales.setdefault(
                key,
                {"product": key, "units_sold": 0, "sales": Decimal("0"), "cost": Decimal("0")},
            )
            rec["units_sold"] += item.quantity
            rec["sales"] += item.subtotal
            if item.variant_id:
                v = db.query(ProductVariant).filter(ProductVariant.id == item.variant_id).first()
                if v:
                    rec["cost"] += v.hpp * item.quantity

    top_products = []
    for rec in sorted(product_sales.values(), key=lambda x: x["sales"], reverse=True)[:5]:
        margin_pct = float(((rec["sales"] - rec["cost"]) / rec["sales"] * 100)) if rec["sales"] > 0 else 0.0
        top_products.append(
            {
                "product": rec["product"],
                "units_sold": rec["units_sold"],
                "sales": float(rec["sales"]),
                "margin_pct": round(margin_pct, 1),
            }
        )

    return {
        "orders_to_process": orders_to_process,
        "total_sales": float(total_sales),
        "total_orders": len(active_orders),
        "below_minimum_products": below_min_products,
        "below_minimum_materials": below_min_materials,
        "expiring_soon_count": len(expiring_batches),
        "sales_by_channel": [
            {"channel": c["channel"], "orders": c["orders"], "sales": float(c["sales"])}
            for c in sorted(channel_totals.values(), key=lambda x: x["sales"], reverse=True)
        ],
        "daily_sales": [
            {"date": day, "sales": float(amount)}
            for day, amount in sorted(daily_totals.items())[-7:]
        ],
        "top_products": top_products,
        "expiring_batches": [
            {
                "batch_code": b.batch_code,
                "sku": b.variant.sku if b.variant else "",
                "quantity": b.quantity,
                "expires_at": b.expires_at.isoformat() if b.expires_at else None,
            }
            for b in expiring_batches[:5]
        ],
    }


@router.get("/orders", response_model=list[OrderOut])
def list_ops_orders(
    channel: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    q: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[OrderOut]:
    query = db.query(Order).order_by(Order.created_at.desc(), Order.id.desc())
    if channel and channel != "all":
        query = query.filter(Order.channel == channel)
    if status_filter and status_filter != "all":
        query = query.filter(Order.status == status_filter)
    if q:
        like_q = f"%{q.strip()}%"
        query = query.filter(Order.order_number.ilike(like_q) | Order.customer_name.ilike(like_q))

    return [OrderOut.model_validate(o, from_attributes=True) for o in query.limit(200).all()]


@router.post("/orders/quick-entry", response_model=OrderOut, status_code=status.HTTP_201_CREATED)
def create_quick_order(payload: QuickOrderRequest, db: Session = Depends(get_db)) -> OrderOut:
    total = Decimal("0")
    order_items: list[OrderItem] = []

    for item in payload.items:
        variant = db.query(ProductVariant).filter(ProductVariant.sku == item.sku.strip()).first()
        if not variant:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"SKU {item.sku} not found")
        unit_price = variant.discount_price or variant.base_price
        subtotal = unit_price * item.quantity
        total += subtotal
        order_items.append(
            OrderItem(
                variant_id=variant.id,
                product_name_snapshot=f"{variant.product.name} - {variant.variant_name}",
                quantity=item.quantity,
                unit_price=unit_price,
                subtotal=subtotal,
            )
        )

    order = Order(
        order_number=f"OPS-{uuid.uuid4().hex[:6].upper()}",
        channel=payload.channel.strip().lower(),
        status="new",
        customer_name=payload.customer_name.strip(),
        shipping_address=payload.shipping_address.strip(),
        city=payload.city.strip().title(),
        courier=payload.courier.strip(),
        total_amount=total,
        items=order_items,
    )
    db.add(order)
    db.commit()
    db.refresh(order)
    return OrderOut.model_validate(order, from_attributes=True)


@router.post("/orders/import")
async def import_marketplace_orders(file: UploadFile = File(...), db: Session = Depends(get_db)) -> dict:
    """Import Shopee/Tokopedia/TikTok .xlsx export with dirty-data validation."""
    content = await file.read()
    wb = openpyxl.load_workbook(io.BytesIO(content), data_only=True)
    ws = wb.active

    headers = [str(cell.value).strip().lower() if cell.value else "" for cell in next(ws.iter_rows(min_row=1, max_row=1))]
    idx = {h: i for i, h in enumerate(headers)}

    def _cell(row: tuple, *keys: str) -> str:
        for k in keys:
            if k in idx and idx[k] < len(row) and row[idx[k]] is not None:
                return str(row[idx[k]]).strip()
        return ""

    imported = 0
    flagged: list[dict] = []

    for row_num, row in enumerate(ws.iter_rows(min_row=2, values_only=True), start=2):
        raw_sku = _cell(row, "sku", "kode_sku", "product_sku")
        product_name = _cell(row, "nama_produk", "product_name", "produk")
        order_no = _cell(row, "no_order", "no_pesanan", "order_number") or f"IMP-{uuid.uuid4().hex[:6].upper()}"
        city = _cell(row, "kota", "city").title() or "Unknown"
        status_mapped = _normalize_status(_cell(row, "status", "status_pesanan"))
        qty_str = _cell(row, "jumlah", "qty", "quantity") or "1"
        qty = int(float(qty_str)) if qty_str.replace(".", "", 1).isdigit() else 1

        if not raw_sku or product_name.lower() == "produk tidak dikenal":
            flagged.append({"row": row_num, "order_number": order_no, "reason": "SKU kosong atau produk tidak dikenal"})
            continue

        variant = db.query(ProductVariant).filter(ProductVariant.sku == raw_sku).first()
        if not variant:
            flagged.append({"row": row_num, "order_number": order_no, "reason": f"SKU '{raw_sku}' tidak ditemukan di master"})
            continue

        existing = db.query(Order).filter(Order.order_number == order_no).first()
        if existing:
            continue

        unit_price = variant.discount_price or variant.base_price
        subtotal = unit_price * qty
        order = Order(
            order_number=order_no,
            channel=_cell(row, "kanal", "channel").lower() or "shopee",
            status=status_mapped,
            customer_name=_cell(row, "nama_pelanggan", "customer", "pembeli") or "Pelanggan Marketplace",
            city=city,
            courier=_cell(row, "ekspedisi", "kurir", "courier") or "JNE",
            tracking_number=_cell(row, "no_resi", "resi", "tracking_number") or None,
            total_amount=subtotal,
            items=[
                OrderItem(
                    variant_id=variant.id,
                    product_name_snapshot=variant.variant_name,
                    quantity=qty,
                    unit_price=unit_price,
                    subtotal=subtotal,
                )
            ],
        )
        db.add(order)
        imported += 1

    db.commit()
    return {"imported_count": imported, "flagged_count": len(flagged), "flagged_rows": flagged}


@router.get("/stock")
def list_stock(db: Session = Depends(get_db)) -> dict:
    today = date.today()
    expiry_cutoff = today + timedelta(days=60)

    batches = db.query(StockBatch).order_by(StockBatch.expires_at.asc().nullslast()).all()
    finished_goods = []
    for b in batches:
        days_left = (b.expires_at - today).days if b.expires_at else None
        status_label = "OK"
        if b.expires_at and b.expires_at <= expiry_cutoff:
            status_label = "Expiring soon"
        elif b.variant and b.quantity < b.variant.min_stock:
            status_label = "Below minimum"

        finished_goods.append(
            {
                "batch_id": b.id,
                "batch_code": b.batch_code,
                "sku": b.variant.sku if b.variant else "",
                "variant_name": b.variant.variant_name if b.variant else "",
                "rack_location": b.rack_location,
                "quantity": b.quantity,
                "min_stock": b.variant.min_stock if b.variant else 0,
                "expires_at": b.expires_at.isoformat() if b.expires_at else None,
                "days_to_expiry": days_left,
                "status": status_label,
            }
        )

    materials = [
        {
            "id": m.id,
            "name": m.name,
            "category": m.category,
            "unit": m.unit,
            "stock_qty": float(m.stock_qty),
            "min_stock": float(m.min_stock),
            "supplier_name": m.supplier_name,
            "status": "Below minimum" if m.stock_qty < m.min_stock else "OK",
        }
        for m in db.query(RawMaterial).all()
    ]
    return {"finished_goods": finished_goods, "raw_materials": materials}


@router.post("/stock/take", status_code=status.HTTP_201_CREATED)
def record_stock_take(payload: StockTakeRequest, db: Session = Depends(get_db)) -> dict:
    batch = db.query(StockBatch).filter(StockBatch.id == payload.batch_id).first()
    if not batch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Batch not found")

    diff = payload.physical_qty - batch.quantity
    take = StockTake(
        batch_id=batch.id,
        system_qty=batch.quantity,
        physical_qty=payload.physical_qty,
        diff_qty=diff,
        notes=payload.notes,
    )
    if payload.adjust_stock:
        batch.quantity = payload.physical_qty
    db.add(take)
    db.commit()
    return {"batch_code": batch.batch_code, "system_qty": take.system_qty, "physical_qty": take.physical_qty, "diff_qty": diff}


@router.get("/reports/export")
def export_sales_report(db: Session = Depends(get_db)) -> StreamingResponse:
    orders = db.query(Order).filter(Order.status != "cancelled").order_by(Order.created_at.desc()).all()
    lines = ["order_number,channel,status,customer_name,city,total_amount,created_at"]
    for o in orders:
        lines.append(f"{o.order_number},{o.channel},{o.status},{o.customer_name},{o.city or ''},{o.total_amount},{o.created_at.isoformat()}")
    csv_data = "\n".join(lines)
    return StreamingResponse(
        io.BytesIO(csv_data.encode("utf-8")),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=mamabear_sales_report.csv"},
    )
