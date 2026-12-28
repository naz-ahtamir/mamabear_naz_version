from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path
import openpyxl

from app.core.database import Base, SessionLocal, engine
from app.core.security import hash_password
from app.models import (
    Product,
    ProductVariant,
    PromoCode,
    RawMaterial,
    StockBatch,
    User,
)

DATASET_DIR = Path(__file__).resolve().parents[2] / "Revou x Mamabear Workingspace" / "04.Dataset"


def seed_all() -> None:
    """Seed users, catalog, HPP, stock batches, raw materials, and promo codes."""
    db = SessionLocal()
    try:
        # 1. Seed sample users
        sample_users = [
            ("Pemilik Mamabear", "pemilik@example.com", "owner"),
            ("Admin Penjualan", "admin1@example.com", "sales_admin"),
            ("Staf Gudang", "gudang1@example.com", "warehouse_staff"),
            ("Staf Finance", "finance@example.com", "finance_staff"),
            ("Mama Demo", "mama@example.com", "shopper"),
        ]
        for name, email, role in sample_users:
            if not db.query(User).filter_by(email=email).first():
                db.add(User(name=name, email=email, password_hash=hash_password("mamabear123"), role=role, is_verified=True))

        # 2. Seed Product Catalog.xlsx
        catalog_path = DATASET_DIR / "Product Catalog.xlsx"
        if catalog_path.exists():
            wb = openpyxl.load_workbook(catalog_path, data_only=True)
            ws = wb.active
            current_product: Product | None = None
            current_sku_prefix = ""

            for row in ws.iter_rows(min_row=2, values_only=True):
                name, sku, _main_img, desc, base_price, discount_price, stock, variant_name, variant_img, category = row[:10]
                if name and sku:
                    current_sku_prefix = str(sku).strip()
                    current_product = db.query(Product).filter_by(base_sku=current_sku_prefix).first()
                    if not current_product:
                        current_product = Product(
                            base_sku=current_sku_prefix,
                            name=str(name).strip(),
                            category=str(category or "Maternity Supplies").strip(),
                            description=str(desc or "").strip(),
                        )
                        db.add(current_product)
                        db.flush()

                if current_product and variant_name:
                    variant_slug = str(variant_name).strip().upper().replace(" ", "_")
                    variant_sku = f"{current_sku_prefix}.{variant_slug}"
                    variant = db.query(ProductVariant).filter_by(sku=variant_sku).first()
                    if not variant:
                        variant = ProductVariant(
                            product_id=current_product.id,
                            sku=variant_sku,
                            variant_name=str(variant_name).strip(),
                            base_price=Decimal(str(base_price or 0)),
                            discount_price=Decimal(str(discount_price)) if discount_price else None,
                            hpp=Decimal(str(int(discount_price or base_price or 40000) * 0.45)),
                            image_url=str(variant_img).splitlines()[0].strip() if variant_img else None,
                        )
                        db.add(variant)
                        db.flush()
                        db.add(
                            StockBatch(
                                variant_id=variant.id,
                                batch_code=f"B-2612-{variant.id:03d}",
                                rack_location="A-01",
                                quantity=int(stock or 100),
                                produced_at=date.today() - timedelta(days=30),
                                expires_at=date.today() + timedelta(days=365),
                            )
                        )

        # 3. Seed Ops Hub.xlsx raw materials
        ops_path = DATASET_DIR / "Ops Hub.xlsx"
        if ops_path.exists():
            wb_ops = openpyxl.load_workbook(ops_path, data_only=True)
            if "Bahan_Baku" in wb_ops.sheetnames:
                ws_mat = wb_ops["Bahan_Baku"]
                for row in ws_mat.iter_rows(min_row=2, values_only=True):
                    if not row or not row[1]:
                        continue
                    mat_name = str(row[1]).strip()
                    if not db.query(RawMaterial).filter_by(name=mat_name).first():
                        is_pkg = any(k in mat_name.lower() for k in ("box", "kemas", "pouch", "botol", "sachet"))
                        db.add(
                            RawMaterial(
                                name=mat_name,
                                category="packaging" if is_pkg else "raw_material",
                                unit=str(row[2] or "kg").strip(),
                                stock_qty=Decimal(str(row[3] or 0)),
                                min_stock=Decimal(str(row[4] or 0)),
                                supplier_name=str(row[6] or "").strip() or None,
                            )
                        )

        if not db.query(PromoCode).filter_by(code="WELCOME10").first():
            db.add(
                PromoCode(
                    code="WELCOME10",
                    discount_type="percent",
                    discount_value=Decimal("10"),
                    min_purchase=Decimal("50000"),
                )
            )

        db.commit()
        print("All seed data loaded successfully.")
    finally:
        db.close()


if __name__ == "__main__":
    Base.metadata.create_all(bind=engine)
    seed_all()
