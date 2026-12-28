import io
import openpyxl


def test_marketplace_dirty_excel_import_and_dashboard_margin(client):
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.append(["no_order", "kanal", "sku", "nama_produk", "jumlah", "kota", "status", "nama_pelanggan"])
    # Valid row with leading/trailing space in SKU & lowercase city & external status
    ws.append(["SHP-001", "Shopee", " AL.COK ", "AlmonMix Cokelat", 2, "surabaya", "Perlu Dikirim", "Pelanggan A"])
    # Dirty row 1: empty SKU
    ws.append(["SHP-002", "Shopee", "", "AlmonMix Cokelat", 1, "jakarta", "Perlu Dikirim", "Pelanggan B"])
    # Dirty row 2: Produk Tidak Dikenal
    ws.append(["SHP-003", "Shopee", "UNKNOWN", "Produk Tidak Dikenal", 1, "bandung", "Selesai", "Pelanggan C"])

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)

    res = client.post(
        "/api/ops/orders/import",
        files={"file": ("export.xlsx", buf.getvalue(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["imported_count"] == 1
    assert body["flagged_count"] == 2

    dash = client.get("/api/ops/dashboard").json()
    assert dash["total_orders"] == 1
    assert dash["total_sales"] == 80000.0
    # Price 40,000, HPP 20,000 -> margin 50.0%
    assert dash["top_products"][0]["margin_pct"] == 50.0
