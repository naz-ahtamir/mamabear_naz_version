from datetime import date, datetime
from decimal import Decimal
from pydantic import BaseModel, EmailStr, Field


class RegisterRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user_id: int
    name: str
    email: str
    role: str


class VariantOut(BaseModel):
    id: int
    sku: str
    variant_name: str
    unit: str
    base_price: Decimal
    discount_price: Decimal | None
    weight_grams: int
    stock_total: int
    image_url: str | None


class ProductOut(BaseModel):
    id: int
    base_sku: str
    name: str
    category: str
    description: str
    variants: list[VariantOut]


class PromoValidateRequest(BaseModel):
    code: str
    subtotal: Decimal = Field(ge=0)


class PromoValidateResponse(BaseModel):
    valid: bool
    code: str
    discount_amount: Decimal
    message: str


class CheckoutItemIn(BaseModel):
    variant_id: int
    quantity: int = Field(gt=0)


class CheckoutRequest(BaseModel):
    customer_name: str = Field(min_length=2, max_length=150)
    shipping_address: str = Field(min_length=5)
    city: str = Field(min_length=2, max_length=100)
    courier: str = Field(default="JNE")
    payment_method: str = Field(default="BCA Virtual Account (Sandbox)")
    promo_code: str | None = None
    items: list[CheckoutItemIn] = Field(min_length=1)


class OrderOut(BaseModel):
    id: int
    order_number: str
    channel: str
    status: str
    customer_name: str
    city: str | None
    courier: str | None
    tracking_number: str | None
    shipping_cost: Decimal
    discount_amount: Decimal
    total_amount: Decimal
    created_at: datetime


class OrderStatusUpdate(BaseModel):
    status: str


class QuickOrderItemIn(BaseModel):
    sku: str
    quantity: int = Field(gt=0)


class QuickOrderRequest(BaseModel):
    channel: str = Field(default="whatsapp")
    customer_name: str
    shipping_address: str = ""
    city: str = "Sidoarjo"
    courier: str = "J&T"
    items: list[QuickOrderItemIn] = Field(min_length=1)


class StockTakeRequest(BaseModel):
    batch_id: int
    physical_qty: int = Field(ge=0)
    notes: str | None = None
    adjust_stock: bool = True


class AIQueryRequest(BaseModel):
    prompt: str = Field(min_length=2, max_length=1000)


class AIProductFinderResponse(BaseModel):
    answer: str
    guardrail_triggered: bool
    whatsapp_url: str | None = None
    recommended_skus: list[str] = []


class DraftOrderItem(BaseModel):
    sku: str
    product_name: str
    quantity: int
    unit_price: Decimal


class AIOpsAssistantResponse(BaseModel):
    answer: str
    requires_confirmation: bool = False
    draft_order: dict | None = None
    log_id: int | None = None


class ConfirmDraftOrderRequest(BaseModel):
    log_id: int
    customer_name: str
    city: str = "Sidoarjo"
    shipping_address: str = ""
    channel: str = "whatsapp"
    items: list[QuickOrderItemIn] = Field(min_length=1)
