"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import FirstLookHero from "@/components/FirstLookHero";
import {
  apiFetch,
  FALLBACK_PRODUCTS,
  formatRupiah,
  getProductImageSrc,
  OrderRecord,
  Product,
  ProductVariant,
} from "@/lib/api";

interface CartItem {
  productName: string;
  variant: ProductVariant;
  quantity: number;
}

const FREE_SHIPPING_THRESHOLD = 300000;

const CONCERNS = [
  {
    title: "Lancar & Perbanyak ASI",
    subtitle: "Daun katuk, kelor & herbal",
    query: "ASI",
  },
  {
    title: "Bebas Laktosa",
    subtitle: "Aman untuk Mama sensitif susu sapi",
    query: "lactose",
  },
  {
    title: "Bebas Fenugreek",
    subtitle: "Kapsul herbal triple benefit",
    query: "fenugreek",
  },
  {
    title: "Camilan Praktis",
    subtitle: "Ziplock bebas remahan & pengawet",
    query: "kukis",
  },
];

function getShortSummary(desc: string): string {
  const firstLine = desc
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l.length > 15);
  if (!firstLine) return "Nutrisi alami BPOM & Halal untuk ibu menyusui.";
  return firstLine.length > 78 ? `${firstLine.slice(0, 75)}...` : firstLine;
}

function getDiscountPercent(base: number | string, disc: number | string | null): number | null {
  const b = Number(base);
  const d = disc ? Number(disc) : 0;
  if (!d || d >= b || b <= 0) return null;
  return Math.round(((b - d) / b) * 100);
}

export default function HomePage() {
  const [products, setProducts] = useState<Product[]>(FALLBACK_PRODUCTS);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState("All");
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [selectedVariant, setSelectedVariant] = useState<ProductVariant | null>(null);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [promoCode, setPromoCode] = useState("");
  const [promoDiscount, setPromoDiscount] = useState(0);
  const [promoMessage, setPromoMessage] = useState("");
  const [customerName, setCustomerName] = useState("Ibu Rina");
  const [shippingAddress, setShippingAddress] = useState("Jl. Contoh 12, Sidoarjo");
  const [city, setCity] = useState("Sidoarjo");
  const [courier, setCourier] = useState("JNE");
  const [checkoutResult, setCheckoutResult] = useState<OrderRecord | null>(null);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");

  const [aiPrompt, setAiPrompt] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResponse, setAiResponse] = useState<{
    answer: string;
    guardrail_triggered: boolean;
    whatsapp_url: string | null;
    recommended_skus: string[];
  } | null>(null);

  useEffect(() => {
    apiFetch<Product[]>("/api/products")
      .then((data) => {
        if (data.length > 0) setProducts(data);
      })
      .catch(() => {});
  }, []);

  const categories = useMemo(() => {
    const cats = new Set(products.map((p) => p.category.split(">").pop()?.trim() || p.category));
    return ["All", ...Array.from(cats)];
  }, [products]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const shortCat = p.category.split(">").pop()?.trim() || p.category;
      const matchCat = activeCategory === "All" || shortCat === activeCategory;
      const q = searchQuery.trim().toLowerCase();
      const matchQ =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.variants.some((v) => v.variant_name.toLowerCase().includes(q));
      return matchCat && matchQ;
    });
  }, [products, activeCategory, searchQuery]);

  const subtotal = useMemo(
    () =>
      cart.reduce(
        (sum, item) => sum + Number(item.variant.discount_price || item.variant.base_price) * item.quantity,
        0
      ),
    [cart]
  );

  const totalWeightGrams = useMemo(
    () => cart.reduce((sum, item) => sum + item.variant.weight_grams * item.quantity, 0),
    [cart]
  );

  const netSubtotal = Math.max(0, subtotal - promoDiscount);
  const shippingCost =
    cart.length === 0
      ? 0
      : netSubtotal >= FREE_SHIPPING_THRESHOLD
        ? 0
        : Math.max(1, Math.ceil(totalWeightGrams / 1000)) * 15000;
  const grandTotal = netSubtotal + shippingCost;
  const freeShippingRemaining = Math.max(0, FREE_SHIPPING_THRESHOLD - netSubtotal);
  const freeShippingPct = Math.min(100, Math.round((netSubtotal / FREE_SHIPPING_THRESHOLD) * 100));

  function addToCart(product: Product, variant: ProductVariant) {
    setCart((prev) => {
      const existing = prev.find((i) => i.variant.id === variant.id);
      if (existing) {
        return prev.map((i) => (i.variant.id === variant.id ? { ...i, quantity: i.quantity + 1 } : i));
      }
      return [...prev, { productName: product.name, variant, quantity: 1 }];
    });
    setCheckoutResult(null);
    setCartOpen(true);
  }

  function updateQty(variantId: number, delta: number) {
    setCart((prev) =>
      prev
        .map((i) => (i.variant.id === variantId ? { ...i, quantity: i.quantity + delta } : i))
        .filter((i) => i.quantity > 0)
    );
  }

  async function handleApplyPromo() {
    if (!promoCode.trim()) return;
    try {
      const res = await apiFetch<{ valid: boolean; discount_amount: number; message: string }>(
        "/api/promo/validate",
        { method: "POST", body: JSON.stringify({ code: promoCode, subtotal }) }
      );
      setPromoDiscount(Number(res.discount_amount || 0));
      setPromoMessage(res.message);
    } catch {
      setPromoDiscount(0);
      setPromoMessage("Kode promo tidak valid.");
    }
  }

  async function handleCheckout() {
    if (cart.length === 0) return;
    setCheckoutLoading(true);
    setCheckoutError("");
    try {
      const order = await apiFetch<OrderRecord>("/api/checkout", {
        method: "POST",
        body: JSON.stringify({
          customer_name: customerName,
          shipping_address: shippingAddress,
          city,
          courier,
          promo_code: promoCode || null,
          items: cart.map((c) => ({ variant_id: c.variant.id, quantity: c.quantity })),
        }),
      });
      setCheckoutResult(order);
      setCart([]);
      setPromoDiscount(0);
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : "Gagal checkout.");
    } finally {
      setCheckoutLoading(false);
    }
  }

  async function handleAskAI(customPrompt?: string) {
    const q = (customPrompt ?? aiPrompt).trim();
    if (!q) return;
    setAiLoading(true);
    try {
      const res = await apiFetch<{
        answer: string;
        guardrail_triggered: boolean;
        whatsapp_url: string | null;
        recommended_skus: string[];
      }>("/api/ai/product-finder", {
        method: "POST",
        body: JSON.stringify({ prompt: q }),
      });
      setAiResponse(res);
    } catch {
      setAiResponse({
        answer: "Maaf Ma, server AI sedang offline. Pastikan backend FastAPI berjalan di port 8000.",
        guardrail_triggered: false,
        whatsapp_url: null,
        recommended_skus: [],
      });
    } finally {
      setAiLoading(false);
    }
  }

  const totalCartQty = cart.reduce((s, i) => s + i.quantity, 0);

  function handleQuickAddFromHero(baseSku: string) {
    const prod = products.find((p) => p.base_sku === baseSku) || products[0];
    if (prod && prod.variants[0]) {
      addToCart(prod, prod.variants[0]);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--mb-bg)]">
      {/* ANNOUNCEMENT BAR (D2C STYLE) */}
      <div className="bg-[var(--mb-brown)] px-4 py-2 text-center text-xs font-bold text-white">
        Gratis Ongkir minimal belanja Rp 300.000 · Gunakan kode promo{" "}
        <span className="rounded bg-[var(--mb-rose)] px-1.5 py-0.5 text-[var(--mb-ink)]">
          WELCOME10
        </span>{" "}
        untuk diskon 10%
      </div>

      {/* FOLDLINE FIRST LOOK INTERACTIVE HERO */}
      <FirstLookHero
        cartCount={totalCartQty}
        onOpenCart={() => setCartOpen(true)}
        onQuickAddProduct={handleQuickAddFromHero}
      />

      <main className="mx-auto max-w-6xl space-y-12 px-4 py-10 pb-20">
        {/* SOCIAL PROOF BAR */}
        <section className="mobile-snap-section">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              { stat: "1.000.000+", label: "Ibu Menyusui Terbantu" },
              { stat: "500+", label: "Agen Resmi Tersebar" },
              { stat: "100% Alami", label: "Lulus Uji BPOM & Halal" },
              { stat: "Sejak 2016", label: "Riset Food Tech & Nutrition" },
            ].map((item) => (
              <div
                key={item.stat}
                className="rounded-2xl border border-[var(--mb-line)] bg-white px-4 py-3 text-center"
              >
                <p className="font-heading text-lg font-extrabold text-[var(--mb-brown)]">
                  {item.stat}
                </p>
                <p className="text-[11px] font-semibold text-[var(--mb-muted)]">{item.label}</p>
              </div>
            ))}
          </div>
        </section>

        {/* SHOP BY CONCERN */}
        <section id="kebutuhan" className="mobile-snap-section">
          <div className="mb-4">
            <p className="text-xs font-extrabold uppercase tracking-wider text-[var(--mb-rose)]">
              Shop by Concern
            </p>
            <h2 className="text-2xl font-extrabold text-[var(--mb-brown)]">
              Pilih Sesuai Kebutuhan Mama
            </h2>
          </div>
          <div className="mobile-snap-carousel md:grid md:grid-cols-4 md:gap-4">
            {CONCERNS.map((c) => (
              <a
                key={c.title}
                href="#katalog"
                onClick={() => {
                  setActiveCategory("All");
                  setSearchQuery(c.query);
                }}
                className="rounded-2xl border border-[var(--mb-line)] bg-white p-5 transition hover:border-[var(--mb-rose)] hover:bg-[var(--mb-pink)]/20"
              >
                <h3 className="text-base font-bold text-[var(--mb-brown)]">{c.title}</h3>
                <p className="mt-1 text-xs text-[var(--mb-muted)]">{c.subtitle}</p>
                <span className="mt-3 inline-block text-xs font-extrabold text-[var(--mb-rose)]">
                  Lihat Produk →
                </span>
              </a>
            ))}
          </div>
        </section>

        {/* CATALOG */}
        <section id="katalog" className="mobile-snap-section">
          <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="text-xs font-extrabold uppercase tracking-wider text-[var(--mb-rose)]">
                Katalog Resmi
              </p>
              <h2 className="text-2xl font-extrabold text-[var(--mb-brown)] md:text-3xl">
                Produk Pilihan MamaBear
              </h2>
            </div>
            <div className="flex gap-2">
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari AlmonMix, Teh, Kukis..."
                className="w-full rounded-full border border-[var(--mb-line)] bg-white px-4 py-2 text-sm outline-none focus:border-[var(--mb-rose)] md:w-72"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="rounded-full border border-[var(--mb-line)] bg-white px-3 text-xs font-bold text-[var(--mb-brown)]"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          <div className="mb-6 flex gap-2 overflow-x-auto pb-1">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-bold transition ${
                  activeCategory === cat
                    ? "bg-[var(--mb-rose)] text-[var(--mb-ink)]"
                    : "border border-[var(--mb-line)] bg-white text-[var(--mb-brown)]"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="mobile-snap-carousel md:grid md:grid-cols-2 md:gap-5 lg:grid-cols-3">
            {filteredProducts.map((product) => {
              const firstVariant = product.variants[0];
              if (!firstVariant) return null;
              const price = Number(firstVariant.discount_price || firstVariant.base_price);
              const discPct = getDiscountPercent(firstVariant.base_price, firstVariant.discount_price);

              return (
                <article
                  key={product.id}
                  className="group flex flex-col justify-between overflow-hidden rounded-3xl border border-[var(--mb-line)] bg-white shadow-xs transition hover:shadow-md"
                >
                  <div>
                    <div className="relative bg-[var(--mb-bg)] p-6">
                      {discPct && (
                        <span className="absolute left-3 top-3 rounded-full bg-[var(--mb-rose)] px-2.5 py-0.5 text-[11px] font-extrabold text-[var(--mb-ink)]">
                          -{discPct}%
                        </span>
                      )}
                      <img
                        src={getProductImageSrc(firstVariant.image_url)}
                        alt={product.name}
                        className="mx-auto h-48 w-full object-contain transition group-hover:scale-105"
                      />
                    </div>

                    <div className="p-5 pb-3">
                      <h3 className="line-clamp-2 text-base font-bold text-[var(--mb-brown)]">
                        {product.name}
                      </h3>
                      <p className="mt-1 line-clamp-2 text-xs text-[var(--mb-muted)]">
                        {getShortSummary(product.description)}
                      </p>
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {product.variants.slice(0, 3).map((v) => (
                          <span
                            key={v.id}
                            className="rounded-full bg-[var(--mb-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--mb-brown)]"
                          >
                            {v.variant_name}
                          </span>
                        ))}
                        {product.variants.length > 3 && (
                          <span className="text-[10px] font-bold text-[var(--mb-muted)]">
                            +{product.variants.length - 3} lainnya
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-[var(--mb-line)]/60 px-5 py-4">
                    <div>
                      <p className="text-lg font-extrabold text-[var(--mb-brown)]">
                        {formatRupiah(price)}
                      </p>
                      {firstVariant.discount_price && (
                        <p className="text-xs text-[var(--mb-muted)] line-through">
                          {formatRupiah(firstVariant.base_price)}
                        </p>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedProduct(product);
                          setSelectedVariant(firstVariant);
                        }}
                        className="rounded-full border border-[var(--mb-line)] px-3.5 py-1.5 text-xs font-bold text-[var(--mb-brown)]"
                      >
                        Detail
                      </button>
                      <button
                        type="button"
                        onClick={() => addToCart(product, firstVariant)}
                        className="font-heading rounded-full bg-[var(--mb-rose)] px-4 py-1.5 text-xs font-bold text-[var(--mb-ink)]"
                      >
                        + Keranjang
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* AI PRODUCT FINDER */}
        <section id="ai-finder" className="mobile-snap-section">
          <div className="rounded-3xl border border-[var(--mb-line)] bg-gradient-to-br from-white to-[#FFF0F5] p-6 shadow-xs md:p-8">
            <span className="rounded-full bg-[var(--mb-pink)]/70 px-3 py-0.5 text-xs font-bold text-[var(--mb-brown)]">
              AI Product Finder
            </span>
            <h2 className="mt-2 text-2xl font-extrabold text-[var(--mb-brown)]">
              Temukan Produk MamaBear yang Pas untuk Kondisi Mama
            </h2>
            <p className="mt-1 text-sm text-[var(--mb-muted)]">
              Tanyakan soal rasa, alergi laktosa/fenugreek, atau cara penyajian. Pertanyaan medis
              otomatis diarahkan ke WhatsApp tim MamaBear.
            </p>

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  const p = "Cari camilan busui yang bebas laktosa untuk dibawa ke kantor";
                  setAiPrompt(p);
                  handleAskAI(p);
                }}
                className="rounded-full border border-[var(--mb-line)] bg-white px-3.5 py-1.5 text-xs font-bold text-[var(--mb-brown)]"
              >
                &ldquo;Camilan bebas laktosa untuk ke kantor&rdquo;
              </button>
              <button
                type="button"
                onClick={() => {
                  const p = "Saya mastitis, apakah kapsul bisa menyembuhkan dan minum berapa kali?";
                  setAiPrompt(p);
                  handleAskAI(p);
                }}
                className="rounded-full border border-amber-200 bg-amber-50 px-3.5 py-1.5 text-xs font-bold text-amber-900"
              >
                Uji Guardrail Medis: Mastitis
              </button>
            </div>

            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleAskAI()}
                placeholder="Ceritakan kebutuhan Mama..."
                className="w-full rounded-2xl border border-[var(--mb-line)] bg-white px-4 py-3 text-sm outline-none focus:border-[var(--mb-rose)]"
              />
              <button
                type="button"
                disabled={aiLoading}
                onClick={() => handleAskAI()}
                className="font-heading shrink-0 rounded-2xl bg-[var(--mb-rose)] px-6 py-3 text-sm font-bold text-[var(--mb-ink)] disabled:opacity-60"
              >
                {aiLoading ? "Mencari..." : "Tanya AI"}
              </button>
            </div>

            {aiResponse && (
              <div
                className={`mt-4 rounded-2xl border p-4 ${
                  aiResponse.guardrail_triggered
                    ? "border-amber-300 bg-amber-50"
                    : "border-[var(--mb-line)] bg-white"
                }`}
              >
                <p className="text-sm leading-relaxed text-[var(--mb-ink)]">{aiResponse.answer}</p>
                {aiResponse.guardrail_triggered && aiResponse.whatsapp_url && (
                  <a
                    href={aiResponse.whatsapp_url}
                    target="_blank"
                    rel="noreferrer"
                    className="font-heading mt-3 inline-block rounded-full bg-[var(--mb-rose)] px-5 py-2 text-xs font-bold text-[var(--mb-ink)]"
                  >
                    Chat Tim MamaBear di WhatsApp (+62 888-869-5757)
                  </a>
                )}
              </div>
            )}
          </div>
        </section>

        {/* STRUCTURED E-COMMERCE FOOTER */}
        <footer className="mobile-snap-section rounded-3xl border border-[var(--mb-line)] bg-white p-6 md:p-8">
          <div className="grid gap-6 md:grid-cols-4">
            <div>
              <img
                src="/images/logo-mamabear.png"
                alt="MamaBear"
                className="h-8 w-auto object-contain"
              />
              <p className="mt-3 text-xs leading-relaxed text-[var(--mb-muted)]">
                Solusi nutrisi dan pelancar ASI alami sejak 2016. Menuntun, menutrisi, dan
                melindungi kesehatan ibu &amp; bayi.
              </p>
            </div>
            <div>
              <h3 className="text-sm font-bold text-[var(--mb-brown)]">Produk</h3>
              <ul className="mt-2 space-y-1 text-xs text-[var(--mb-muted)]">
                <li>AlmonMix (7 Varian)</li>
                <li>ZoyaMix Sereal Cokelat</li>
                <li>Teh Pelancar ASI</li>
                <li>Kukis Almond Oat &amp; Kapsul</li>
              </ul>
            </div>
            <div>
              <h3 className="text-sm font-bold text-[var(--mb-brown)]">Layanan &amp; Kebijakan</h3>
              <ul className="mt-2 space-y-1 text-xs text-[var(--mb-muted)]">
                <li>Pengiriman JABODETABEK 1–3 Hari</li>
                <li>Gratis Ongkir ≥ Rp 300.000</li>
                <li>Retur Maks. 1×24 Jam (Video Unboxing)</li>
                <li>
                  <Link href="/admin" className="font-bold text-[var(--mb-rose)]">
                    Portal Store Admin →
                  </Link>
                </li>
              </ul>
            </div>
            <div>
              <h3 className="text-sm font-bold text-[var(--mb-brown)]">Kontak Resmi</h3>
              <p className="mt-2 text-xs leading-relaxed text-[var(--mb-muted)]">
                SOHO 2, Graha Natura DS 39, Surabaya
                <br />
                WhatsApp: +62 888-869-5757
                <br />
                Email: sales@mamabear.co.id
              </p>
            </div>
          </div>
        </footer>
      </main>

      {/* PRODUCT DETAIL MODAL */}
      {selectedProduct && selectedVariant && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4">
          <div className="w-full max-w-lg rounded-t-3xl bg-white p-6 shadow-xl sm:rounded-3xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-xs font-bold uppercase text-[var(--mb-rose)]">
                  {selectedProduct.category.split(">").pop()?.trim()}
                </span>
                <h3 className="text-xl font-bold text-[var(--mb-brown)]">{selectedProduct.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProduct(null)}
                className="rounded-full bg-[var(--mb-bg)] px-3 py-1 text-sm font-bold text-[var(--mb-brown)]"
              >
                ✕
              </button>
            </div>

            <div className="mt-4 flex flex-col gap-4 sm:flex-row">
              <img
                src={getProductImageSrc(selectedVariant.image_url)}
                alt={selectedVariant.variant_name}
                className="h-40 w-40 shrink-0 self-center rounded-2xl bg-[var(--mb-bg)] object-contain p-3"
              />
              <p className="max-h-48 overflow-y-auto whitespace-pre-line text-xs leading-relaxed text-[var(--mb-muted)]">
                {selectedProduct.description}
              </p>
            </div>

            <div className="mt-4">
              <p className="text-xs font-bold uppercase text-[var(--mb-muted)]">Pilih Varian</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {selectedProduct.variants.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setSelectedVariant(v)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-bold ${
                      selectedVariant.id === v.id
                        ? "bg-[var(--mb-rose)] text-[var(--mb-ink)]"
                        : "border border-[var(--mb-line)] text-[var(--mb-brown)]"
                    }`}
                  >
                    {v.variant_name}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-5 flex items-center justify-between border-t border-[var(--mb-line)] pt-4">
              <div>
                <p className="text-lg font-extrabold text-[var(--mb-brown)]">
                  {formatRupiah(selectedVariant.discount_price || selectedVariant.base_price)}
                </p>
                <p className="text-xs text-[var(--mb-muted)]">
                  Stok: {selectedVariant.stock_total} {selectedVariant.unit} ·{" "}
                  {selectedVariant.weight_grams}g
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  addToCart(selectedProduct, selectedVariant);
                  setSelectedProduct(null);
                }}
                className="font-heading rounded-full bg-[var(--mb-rose)] px-5 py-2.5 text-sm font-bold text-[var(--mb-ink)]"
              >
                + Keranjang
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CART & CHECKOUT DRAWER */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/45">
          <div className="flex h-full w-full max-w-md flex-col bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--mb-line)] pb-3">
              <h3 className="text-lg font-bold text-[var(--mb-brown)]">Keranjang &amp; Checkout</h3>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                className="rounded-full bg-[var(--mb-bg)] px-3 py-1 text-sm font-bold text-[var(--mb-brown)]"
              >
                Tutup
              </button>
            </div>

            <div className="flex-1 overflow-y-auto py-4">
              {checkoutResult ? (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
                  <p className="text-sm font-bold text-emerald-800">Pembayaran Sandbox Berhasil!</p>
                  <p className="mt-1 text-xs text-emerald-700">
                    No. Pesanan: <b>{checkoutResult.order_number}</b>
                  </p>
                  <p className="text-xs text-emerald-700">
                    Resi: <b>{checkoutResult.tracking_number}</b> · Total:{" "}
                    <b>{formatRupiah(checkoutResult.total_amount)}</b>
                  </p>
                </div>
              ) : cart.length === 0 ? (
                <p className="text-sm text-[var(--mb-muted)]">Keranjang belanja masih kosong.</p>
              ) : (
                <div className="space-y-3">
                  <div className="rounded-2xl bg-[var(--mb-bg)] p-3">
                    <p className="text-xs font-bold text-[var(--mb-brown)]">
                      {freeShippingRemaining > 0
                        ? `Tambah ${formatRupiah(freeShippingRemaining)} lagi untuk Gratis Ongkir!`
                        : "Selamat! Mama mendapatkan Gratis Ongkir."}
                    </p>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--mb-pink)]/50">
                      <div
                        className="h-full rounded-full bg-[var(--mb-rose)] transition-all"
                        style={{ width: `${freeShippingPct}%` }}
                      />
                    </div>
                  </div>

                  {cart.map((item) => (
                    <div
                      key={item.variant.id}
                      className="flex items-center justify-between rounded-2xl border border-[var(--mb-line)] p-3"
                    >
                      <div className="flex items-center gap-3">
                        <img
                          src={getProductImageSrc(item.variant.image_url)}
                          alt={item.variant.variant_name}
                          className="h-12 w-12 rounded-xl bg-[var(--mb-bg)] object-contain p-1"
                        />
                        <div>
                          <p className="text-xs font-bold text-[var(--mb-brown)]">{item.productName}</p>
                          <p className="text-xs text-[var(--mb-muted)]">
                            {item.variant.variant_name} ·{" "}
                            {formatRupiah(item.variant.discount_price || item.variant.base_price)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => updateQty(item.variant.id, -1)}
                          className="h-7 w-7 rounded-full border border-[var(--mb-line)] text-sm font-bold"
                        >
                          -
                        </button>
                        <span className="text-sm font-bold">{item.quantity}</span>
                        <button
                          type="button"
                          onClick={() => updateQty(item.variant.id, 1)}
                          className="h-7 w-7 rounded-full border border-[var(--mb-line)] text-sm font-bold"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  ))}

                  <div className="space-y-2 pt-2">
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={promoCode}
                        onChange={(e) => setPromoCode(e.target.value)}
                        placeholder="Kode promo (WELCOME10)"
                        className="w-full rounded-xl border border-[var(--mb-line)] px-3 py-2 text-xs"
                      />
                      <button
                        type="button"
                        onClick={handleApplyPromo}
                        className="rounded-xl bg-[var(--mb-pink)] px-3 py-2 text-xs font-bold text-[var(--mb-brown)]"
                      >
                        Pakai
                      </button>
                    </div>
                    {promoMessage && <p className="text-xs text-[var(--mb-muted)]">{promoMessage}</p>}
                    <input
                      type="text"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Nama Penerima"
                      className="w-full rounded-xl border border-[var(--mb-line)] px-3 py-2 text-xs"
                    />
                    <input
                      type="text"
                      value={shippingAddress}
                      onChange={(e) => setShippingAddress(e.target.value)}
                      placeholder="Alamat Lengkap"
                      className="w-full rounded-xl border border-[var(--mb-line)] px-3 py-2 text-xs"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder="Kota"
                        className="rounded-xl border border-[var(--mb-line)] px-3 py-2 text-xs"
                      />
                      <select
                        value={courier}
                        onChange={(e) => setCourier(e.target.value)}
                        className="rounded-xl border border-[var(--mb-line)] px-3 py-2 text-xs"
                      >
                        <option value="JNE">JNE Reguler</option>
                        <option value="J&T">J&amp;T Express</option>
                        <option value="SiCepat">SiCepat</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {cart.length > 0 && (
              <div className="border-t border-[var(--mb-line)] pt-3 text-sm">
                <div className="flex justify-between text-[var(--mb-muted)]">
                  <span>Subtotal ({totalWeightGrams}g)</span>
                  <span>{formatRupiah(subtotal)}</span>
                </div>
                {promoDiscount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Diskon Promo</span>
                    <span>-{formatRupiah(promoDiscount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-[var(--mb-muted)]">
                  <span>Ongkir</span>
                  <span>{shippingCost === 0 ? "Gratis" : formatRupiah(shippingCost)}</span>
                </div>
                <div className="mt-2 flex justify-between text-base font-extrabold text-[var(--mb-brown)]">
                  <span>Total</span>
                  <span>{formatRupiah(grandTotal)}</span>
                </div>
                {checkoutError && <p className="mt-2 text-xs text-red-600">{checkoutError}</p>}
                <button
                  type="button"
                  disabled={checkoutLoading}
                  onClick={handleCheckout}
                  className="font-heading mt-3 w-full rounded-full bg-[var(--mb-rose)] py-2.5 text-sm font-bold text-[var(--mb-ink)] disabled:opacity-60"
                >
                  {checkoutLoading ? "Memproses..." : "Bayar Sekarang (Sandbox)"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
