from datetime import date, timedelta
import re
import httpx
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models import AILog, Order, Product, ProductVariant, StockBatch

settings = get_settings()

MEDICAL_KEYWORDS = (
    "mastitis",
    "infeksi",
    "demam",
    "sakit",
    "nyeri",
    "bengkak",
    "berdarah",
    "nanah",
    "mengobati",
    "menyembuhkan",
    "obat",
    "dosis",
    "berapa kapsul sehari untuk",
    "resep dokter",
    "kanker",
    "alergi parah",
)

MUTATION_KEYWORDS = (
    "ubah stok",
    "kurangi stok",
    "tambah stok",
    "hapus order",
    "batalkan order",
    "pesan ",
    "mau pesan",
    "order ",
    "update status",
)


def is_medical_question(prompt: str) -> bool:
    """Detect medical/clinical treatment or dosage questions that must escalate to WhatsApp."""
    lowered = prompt.lower()
    if any(kw in lowered for kw in MEDICAL_KEYWORDS):
        return True
    if re.search(r"\b(obati|sembuh|penyakit|keluhan medis|gejala)\b", lowered):
        return True
    return False


async def _call_openrouter(system_prompt: str, user_prompt: str) -> str | None:
    """Call OpenRouter chat completions if API key is configured; return None on fallback."""
    if not settings.openrouter_api_key or settings.openrouter_api_key.startswith("your_"):
        return None
    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(
                "https://openrouter.ai/api/v1/chat/completions",
                headers={
                    "Authorization": f"Bearer {settings.openrouter_api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": settings.openrouter_model,
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt},
                    ],
                },
            )
            resp.raise_for_status()
            data = resp.json()
            return data["choices"][0]["message"]["content"]
    except Exception:
        return None


async def run_product_finder(db: Session, prompt: str, user_id: int | None = None) -> dict:
    """Answer shopper product needs using real catalog data, enforcing the medical guardrail."""
    wa_url = f"https://wa.me/{settings.whatsapp_escalation_number}"

    if is_medical_question(prompt):
        answer = (
            "Pertanyaan ini berkaitan dengan kondisi kesehatan atau penggunaan medis, "
            "sehingga paling tepat ditangani langsung oleh tim MamaBear. "
            "Silakan hubungi tim kami via WhatsApp ya, Ma. "
            "Aku tetap bisa bantu carikan produk berdasarkan rasa atau bentuk sajian kalau Mama mau."
        )
        db.add(
            AILog(
                app_source="store_finder",
                user_id=user_id,
                prompt=prompt,
                response=answer,
                guardrail_triggered=True,
                confirmed_action=False,
            )
        )
        db.commit()
        return {
            "answer": answer,
            "guardrail_triggered": True,
            "whatsapp_url": wa_url,
            "recommended_skus": [],
        }

    products = db.query(Product).filter(Product.is_active.is_(True)).all()
    catalog_lines = []
    matched_skus: list[str] = []
    tokens = [t for t in re.findall(r"\w+", prompt.lower()) if len(t) > 2]

    for p in products:
        catalog_lines.append(f"- {p.base_sku}: {p.name} ({p.category}) | {p.description[:220]}")
        haystack = f"{p.name} {p.description} {p.category}".lower()
        if any(tok in haystack for tok in tokens):
            matched_skus.append(p.base_sku)

    if not matched_skus and products:
        matched_skus = [p.base_sku for p in products[:2]]

    system_prompt = (
        "Kamu adalah asisten belanja MamaBear Indonesia yang hangat dan ramah. "
        "Jawab HANYA berdasarkan katalog produk berikut. Jangan pernah memberi diagnosis atau saran medis. "
        "Jika ditanya keluhan kesehatan/medis, arahkan ke WhatsApp MamaBear.\n\nKatalog:\n" + "\n".join(catalog_lines)
    )
    llm_reply = await _call_openrouter(system_prompt, prompt)

    if not llm_reply:
        names = [p.name for p in products if p.base_sku in matched_skus][:3]
        llm_reply = (
            "Halo Ma! Berdasarkan kebutuhan Mama, ini rekomendasi produk dari katalog resmi MamaBear: "
            + ", ".join(names)
            + ". Mama bisa klik produknya untuk melihat detail komposisi dan cara penyajian ya!"
        )

    db.add(
        AILog(
            app_source="store_finder",
            user_id=user_id,
            prompt=prompt,
            response=llm_reply,
            guardrail_triggered=False,
            confirmed_action=False,
        )
    )
    db.commit()

    return {
        "answer": llm_reply,
        "guardrail_triggered": False,
        "whatsapp_url": None,
        "recommended_skus": matched_skus[:3],
    }


async def run_ops_assistant(db: Session, prompt: str, user_id: int | None = None) -> dict:
    """Answer staff questions about orders/stock or parse WhatsApp order into an unconfirmed draft."""
    lowered = prompt.lower()
    today = date.today()
    expiry_cutoff = today + timedelta(days=60)

    is_draft_order = any(kw in lowered for kw in MUTATION_KEYWORDS) or ("whatsapp" in lowered and "pesan" in lowered)
    draft_order = None

    if is_draft_order:
        variants = db.query(ProductVariant).all()
        draft_items = []
        for v in variants:
            if v.variant_name.lower() in lowered or v.sku.lower() in lowered:
                draft_items.append(
                    {
                        "sku": v.sku,
                        "product_name": f"{v.product.name} - {v.variant_name}",
                        "quantity": 1,
                        "unit_price": float(v.discount_price or v.base_price),
                    }
                )
        if not draft_items and variants:
            v = variants[0]
            draft_items.append(
                {
                    "sku": v.sku,
                    "product_name": f"{v.product.name} - {v.variant_name}",
                    "quantity": 1,
                    "unit_price": float(v.discount_price or v.base_price),
                }
            )
        draft_order = {
            "customer_name": "Pelanggan WhatsApp",
            "city": "Sidoarjo" if "sidoarjo" in lowered else "Surabaya",
            "channel": "whatsapp",
            "items": draft_items,
        }
        answer = (
            "Saya membaca permintaan ini sebagai **draf perubahan/order**. "
            "Tidak ada data yang diubah di database sebelum staf menekan tombol **Konfirmasi**."
        )
    else:
        expiring = (
            db.query(StockBatch)
            .filter(StockBatch.expires_at.is_not(None), StockBatch.expires_at <= expiry_cutoff, StockBatch.quantity > 0)
            .order_by(StockBatch.expires_at.asc())
            .all()
        )
        total_orders = db.query(Order).count()
        context = (
            f"Total order tercatat: {total_orders}. "
            f"Batch kedaluwarsa <= 60 hari: {len(expiring)} batch. "
            + ", ".join(f"{b.batch_code} ({b.variant.sku if b.variant else ''}, {b.quantity} unit, exp {b.expires_at})" for b in expiring[:5])
        )
        llm_reply = await _call_openrouter(
            "Kamu adalah asisten operasional Mamabear Ops Hub. Jawab singkat dan akurat hanya dari data ini:\n" + context,
            prompt,
        )
        answer = llm_reply or f"Ringkasan data Ops Hub saat ini: {context}"

    log = AILog(
        app_source="ops_assistant",
        user_id=user_id,
        prompt=prompt,
        response=answer,
        guardrail_triggered=is_draft_order,
        confirmed_action=False,
    )
    db.add(log)
    db.commit()
    db.refresh(log)

    return {
        "answer": answer,
        "requires_confirmation": is_draft_order,
        "draft_order": draft_order,
        "log_id": log.id,
    }
