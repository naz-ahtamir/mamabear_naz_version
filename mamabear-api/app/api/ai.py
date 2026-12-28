from decimal import Decimal
import uuid
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_optional_user
from app.models import AILog, Order, OrderItem, ProductVariant, User
from app.schemas.schemas import (
    AIOpsAssistantResponse,
    AIProductFinderResponse,
    AIQueryRequest,
    ConfirmDraftOrderRequest,
)
from app.services.ai_service import run_ops_assistant, run_product_finder

router = APIRouter(prefix="/api/ai", tags=["AI Features"])


@router.post("/product-finder", response_model=AIProductFinderResponse)
async def ai_product_finder(
    payload: AIQueryRequest,
    db: Session = Depends(get_db),
    user: User | None = Depends(get_optional_user),
) -> AIProductFinderResponse:
    result = await run_product_finder(db, payload.prompt, user.id if user else None)
    return AIProductFinderResponse(**result)


@router.post("/ops-assistant", response_model=AIOpsAssistantResponse)
async def ai_ops_assistant(
    payload: AIQueryRequest,
    db: Session = Depends(get_db),
    user: User | None = Depends(get_optional_user),
) -> AIOpsAssistantResponse:
    result = await run_ops_assistant(db, payload.prompt, user.id if user else None)
    return AIOpsAssistantResponse(**result)


@router.post("/ops-assistant/confirm", status_code=status.HTTP_201_CREATED)
def confirm_ai_draft_order(payload: ConfirmDraftOrderRequest, db: Session = Depends(get_db)) -> dict:
    log = db.query(AILog).filter(AILog.id == payload.log_id).first()
    if not log:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="AI log not found")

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
        order_number=f"AI-{uuid.uuid4().hex[:6].upper()}",
        channel=payload.channel,
        status="new",
        customer_name=payload.customer_name,
        shipping_address=payload.shipping_address,
        city=payload.city,
        total_amount=total,
        items=order_items,
    )
    log.confirmed_action = True
    db.add(order)
    db.commit()
    return {"confirmed": True, "order_number": order.order_number, "total_amount": float(order.total_amount)}
