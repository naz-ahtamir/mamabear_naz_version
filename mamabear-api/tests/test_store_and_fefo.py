from app.models import StockBatch


def test_list_products_and_promo(client):
    res = client.get("/api/products")
    assert res.status_code == 200
    data = res.json()
    assert len(data) == 1
    assert data[0]["variants"][0]["sku"] == "AL.COK"
    assert data[0]["variants"][0]["stock_total"] == 13

    promo_res = client.post("/api/promo/validate", json={"code": "WELCOME10", "subtotal": 100000})
    assert promo_res.status_code == 200
    assert promo_res.json()["valid"] is True
    assert float(promo_res.json()["discount_amount"]) == 10000.0


def test_checkout_deducts_stock_fefo_and_updates_ops(client, db_session):
    # Buy 5 units: 3 must come from B-OLD (leaving 0) and 2 from B-NEW (leaving 8)
    res = client.post(
        "/api/checkout",
        json={
            "customer_name": "Ibu Rina",
            "shipping_address": "Jl. Contoh 12, Sidoarjo",
            "city": "Sidoarjo",
            "promo_code": "WELCOME10",
            "items": [{"variant_id": 1, "quantity": 5}],
        },
    )
    assert res.status_code == 201
    order = res.json()
    assert order["channel"] == "web_store"
    # 5 * 40,000 = 200,000 - 10% (20,000) = 180,000 + 2kg*15,000 (30,000) = 210,000
    assert float(order["discount_amount"]) == 20000.0
    assert float(order["shipping_cost"]) == 30000.0
    assert float(order["total_amount"]) == 210000.0

    b_old = db_session.query(StockBatch).filter_by(batch_code="B-OLD").first()
    b_new = db_session.query(StockBatch).filter_by(batch_code="B-NEW").first()
    assert b_old.quantity == 0
    assert b_new.quantity == 8
