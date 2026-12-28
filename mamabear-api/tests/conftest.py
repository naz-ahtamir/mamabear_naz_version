from datetime import date, timedelta
from decimal import Decimal
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.database import Base, get_db
from app.main import app
from app.models import Product, ProductVariant, PromoCode, StockBatch

SQLALCHEMY_TEST_URL = "sqlite:///./test_mamabear.db"
engine = create_engine(SQLALCHEMY_TEST_URL, connect_args={"check_same_thread": False})
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


@pytest.fixture()
def db_session():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    db = TestingSessionLocal()
    try:
        prod = Product(
            base_sku="AL.MMBR",
            name="MamaBear AlmonMix",
            category="AlmonMix",
            description="Minuman almond lactose free dengan daun katuk dan kelor untuk ibu menyusui.",
        )
        db.add(prod)
        db.flush()

        variant = ProductVariant(
            product_id=prod.id,
            sku="AL.COK",
            variant_name="Cokelat",
            base_price=Decimal("80000"),
            discount_price=Decimal("40000"),
            hpp=Decimal("20000"),
            weight_grams=250,
            min_stock=10,
        )
        db.add(variant)
        db.flush()

        # Older batch expires sooner (FEFO must deduct from B-OLD first)
        db.add(
            StockBatch(
                variant_id=variant.id,
                batch_code="B-OLD",
                quantity=3,
                expires_at=date.today() + timedelta(days=15),
            )
        )
        db.add(
            StockBatch(
                variant_id=variant.id,
                batch_code="B-NEW",
                quantity=10,
                expires_at=date.today() + timedelta(days=180),
            )
        )
        db.add(
            PromoCode(
                code="WELCOME10",
                discount_type="percent",
                discount_value=Decimal("10"),
                min_purchase=Decimal("50000"),
            )
        )
        db.commit()
        yield db
    finally:
        db.close()


@pytest.fixture()
def client(db_session):
    def _override_get_db():
        try:
            yield db_session
        finally:
            pass

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()
