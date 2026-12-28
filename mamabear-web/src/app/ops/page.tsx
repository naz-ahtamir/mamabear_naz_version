"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { API_URL, apiFetch, formatRupiah, OrderRecord } from "@/lib/api";

type Tab = "dashboard" | "orders" | "stock" | "ai";

interface DashboardData {
  orders_to_process: number;
  total_sales: number;
  total_orders: number;
  below_minimum_products: number;
  below_minimum_materials: number;
  expiring_soon_count: number;
  sales_by_channel: { channel: string; orders: number; sales: number }[];
  daily_sales?: { date: string; sales: number }[];
  top_products: { product: string; units_sold: number; sales: number; margin_pct: number }[];
  expiring_batches?: { batch_code: string; sku: string; quantity: number; expires_at: string | null }[];
}

interface StockBatchRow {
  batch_id: number;
  batch_code: string;
  sku: string;
  variant_name: string;
  rack_location: string;
  quantity: number;
  min_stock: number;
  expires_at: string | null;
  days_to_expiry: number | null;
  status: string;
}

interface RawMaterialRow {
  id: number;
  name: string;
  category: string;
  unit: string;
  stock_qty: number;
  min_stock: number;
  status: string;
}

function StatusBadge({ status }: { status: string }) {
  const s = status.toLowerCase();
  let cls = "bg-slate-100 text-slate-700";
  if (s === "ok" || s === "completed" || s === "shipped") {
    cls = "bg-emerald-100 text-emerald-800";
  } else if (s.includes("expir") || s.includes("below") || s === "cancelled") {
    cls = "bg-red-100 text-red-800";
  } else if (s === "processing" || s === "packing" || s === "new") {
    cls = "bg-amber-100 text-amber-800";
  }
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold ${cls}`}>{status}</span>;
}

export default function OpsHubPage() {
  const [tab, setTab] = useState<Tab>("dashboard");
  const [statusMsg, setStatusMsg] = useState("");

  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [channelFilter, setChannelFilter] = useState("all");
  const [batches, setBatches] = useState<StockBatchRow[]>([]);
  const [materials, setMaterials] = useState<RawMaterialRow[]>([]);

  const [quickCustomer, setQuickCustomer] = useState("");
  const [quickSku, setQuickSku] = useState("AL.MMBR.COKELAT");
  const [quickQty, setQuickQty] = useState(1);

  const [takeBatchId, setTakeBatchId] = useState<number>(1);
  const [takeQty, setTakeQty] = useState<number>(0);

  const [aiPrompt, setAiPrompt] = useState("");
  const [aiAnswer, setAiAnswer] = useState("");
  const [aiLogId, setAiLogId] = useState<number | null>(null);
  const [draftOrder, setDraftOrder] = useState<{
    customer_name: string;
    city: string;
    channel: string;
    items: { sku: string; product_name: string; quantity: number; unit_price: number }[];
  } | null>(null);

  async function refreshAll() {
    try {
      const [dashRes, ordRes, stockRes] = await Promise.all([
        apiFetch<DashboardData>("/api/ops/dashboard"),
        apiFetch<OrderRecord[]>(`/api/ops/orders?channel=${channelFilter}`),
        apiFetch<{ finished_goods: StockBatchRow[]; raw_materials: RawMaterialRow[] }>("/api/ops/stock"),
      ]);
      setDashboard(dashRes);
      setOrders(ordRes);
      setBatches(stockRes.finished_goods);
      setMaterials(stockRes.raw_materials);
      if (stockRes.finished_goods.length > 0) {
        setTakeBatchId(stockRes.finished_goods[0].batch_id);
      }
      setStatusMsg("");
    } catch {
      setStatusMsg("Backend FastAPI belum aktif. Jalankan uvicorn app.main:app --reload --port 8000.");
    }
  }

  useEffect(() => {
    refreshAll();
  }, [channelFilter]);

  async function handleQuickEntry(e: React.FormEvent) {
    e.preventDefault();
    if (!quickCustomer.trim()) return;
    try {
      const created = await apiFetch<OrderRecord>("/api/ops/orders/quick-entry", {
        method: "POST",
        body: JSON.stringify({
          channel: "whatsapp",
          customer_name: quickCustomer,
          items: [{ sku: quickSku, quantity: Number(quickQty) }],
        }),
      });
      setStatusMsg(`Order ${created.order_number} berhasil dibuat.`);
      setQuickCustomer("");
      refreshAll();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Gagal membuat order");
    }
  }

  async function handleImportExcel(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const form = new FormData();
    form.append("file", file);
    try {
      const res = await apiFetch<{ imported_count: number; flagged_count: number }>(
        "/api/ops/orders/import",
        { method: "POST", body: form }
      );
      setStatusMsg(
        `Import selesai: ${res.imported_count} order masuk, ${res.flagged_count} baris ditandai bermasalah.`
      );
      refreshAll();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Gagal import Excel");
    }
  }

  async function handleStockTake(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch<{ batch_code: string; diff_qty: number }>("/api/ops/stock/take", {
        method: "POST",
        body: JSON.stringify({
          batch_id: Number(takeBatchId),
          physical_qty: Number(takeQty),
          notes: "Stock-take via Ops Hub",
          adjust_stock: true,
        }),
      });
      setStatusMsg(`Stock-take ${res.batch_code} tersimpan (selisih: ${res.diff_qty}).`);
      refreshAll();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Gagal simpan stock-take");
    }
  }

  async function handleAskOpsAI(customPrompt?: string) {
    const q = (customPrompt ?? aiPrompt).trim();
    if (!q) return;
    try {
      const res = await apiFetch<{
        answer: string;
        requires_confirmation: boolean;
        draft_order: typeof draftOrder;
        log_id: number;
      }>("/api/ai/ops-assistant", {
        method: "POST",
        body: JSON.stringify({ prompt: q }),
      });
      setAiAnswer(res.answer);
      setDraftOrder(res.requires_confirmation ? res.draft_order : null);
      setAiLogId(res.log_id);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Gagal memanggil AI Ops Assistant");
    }
  }

  async function handleConfirmDraftOrder() {
    if (!draftOrder || !aiLogId) return;
    try {
      const res = await apiFetch<{ order_number: string }>("/api/ai/ops-assistant/confirm", {
        method: "POST",
        body: JSON.stringify({
          log_id: aiLogId,
          customer_name: draftOrder.customer_name,
          city: draftOrder.city,
          channel: draftOrder.channel,
          items: draftOrder.items.map((i) => ({ sku: i.sku, quantity: i.quantity })),
        }),
      });
      setStatusMsg(`Draft order dikonfirmasi! No. Order: ${res.order_number}`);
      setDraftOrder(null);
      refreshAll();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Gagal konfirmasi draft order");
    }
  }

  const maxChannelSales = Math.max(
    1,
    ...(dashboard?.sales_by_channel.map((c) => c.sales) || [1])
  );

  const navItems: { id: Tab; label: string; desc: string }[] = [
    { id: "dashboard", label: "Dashboard & Margin", desc: "Ringkasan & analitik" },
    { id: "orders", label: "Order Hub", desc: "Semua kanal & import" },
    { id: "stock", label: "Stok & Gudang", desc: "Batch FEFO & opname" },
    { id: "ai", label: "AI Assistant", desc: "Tanya data & draft WA" },
  ];

  return (
    <div className="min-h-screen bg-[var(--mb-bg)]">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 p-4 md:flex-row md:p-6">
        {/* SIDEBAR NAVIGATION */}
        <aside className="w-full shrink-0 rounded-3xl border border-[var(--mb-line)] bg-white p-4 shadow-xs md:w-64 md:self-start">
          <div className="flex items-center gap-3 border-b border-[var(--mb-line)] pb-4">
            <img
              src="/images/logo-mamabear.png"
              alt="MamaBear"
              className="h-8 w-auto object-contain"
            />
            <div>
              <p className="text-xs font-extrabold uppercase tracking-wider text-[var(--mb-rose)]">
                Ops Hub
              </p>
              <p className="text-[11px] text-[var(--mb-muted)]">Internal Operations</p>
            </div>
          </div>

          <nav className="mt-4 flex gap-2 overflow-x-auto md:flex-col">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`shrink-0 rounded-2xl px-4 py-2.5 text-left transition ${
                  tab === item.id
                    ? "bg-[var(--mb-pink)]/70 text-[var(--mb-brown)]"
                    : "hover:bg-[var(--mb-bg)] text-[var(--mb-muted)]"
                }`}
              >
                <p className="text-sm font-bold text-[var(--mb-brown)]">{item.label}</p>
                <p className="hidden text-[11px] text-[var(--mb-muted)] md:block">{item.desc}</p>
              </button>
            ))}
          </nav>

          <div className="mt-6 hidden space-y-2 border-t border-[var(--mb-line)] pt-4 md:block">
            <Link
              href="/"
              className="block rounded-xl border border-[var(--mb-line)] px-3 py-2 text-center text-xs font-bold text-[var(--mb-brown)] hover:bg-[var(--mb-bg)]"
            >
              ← Buka Online Store
            </Link>
            <Link
              href="/admin"
              className="block rounded-xl bg-[var(--mb-bg)] px-3 py-2 text-center text-xs font-bold text-[var(--mb-muted)] hover:text-[var(--mb-brown)]"
            >
              Buka Store Admin
            </Link>
          </div>
        </aside>

        {/* MAIN CONTENT */}
        <main className="flex-1 space-y-5">
          {statusMsg && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900">
              {statusMsg}
            </div>
          )}

          {tab === "dashboard" && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-extrabold text-[var(--mb-brown)]">
                    Operations Dashboard
                  </h1>
                  <p className="text-xs text-[var(--mb-muted)]">
                    Pantau pesanan aktif, penjualan per kanal, margin HPP, dan peringatan stok.
                  </p>
                </div>
                <a
                  href={`${API_URL}/api/ops/reports/export`}
                  className="font-heading rounded-full bg-[var(--mb-rose)] px-4 py-2 text-xs font-bold text-[var(--mb-ink)] shadow-xs"
                >
                  Ekspor Laporan CSV
                </a>
              </div>

              {/* 4 KPI CARDS */}
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div className="rounded-2xl border border-[var(--mb-line)] bg-white p-4 shadow-2xs">
                  <p className="text-xs font-bold text-[var(--mb-muted)]">Order Perlu Diproses</p>
                  <p className="mt-1 text-3xl font-extrabold text-[var(--mb-brown)]">
                    {dashboard?.orders_to_process ?? 0}
                  </p>
                  <p className="mt-1 text-[11px] text-[var(--mb-muted)]">Baru / Diproses / Packing</p>
                </div>
                <div className="rounded-2xl border border-[var(--mb-line)] bg-white p-4 shadow-2xs">
                  <p className="text-xs font-bold text-[var(--mb-muted)]">Total Penjualan</p>
                  <p className="mt-1 text-2xl font-extrabold text-emerald-700 md:text-3xl">
                    {formatRupiah(dashboard?.total_sales ?? 0)}
                  </p>
                  <p className="mt-1 text-[11px] text-[var(--mb-muted)]">
                    {dashboard?.total_orders ?? 0} order aktif
                  </p>
                </div>
                <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 shadow-2xs">
                  <p className="text-xs font-bold text-amber-900">Di Bawah Stok Minimum</p>
                  <p className="mt-1 text-3xl font-extrabold text-amber-700">
                    {(dashboard?.below_minimum_products ?? 0) +
                      (dashboard?.below_minimum_materials ?? 0)}
                  </p>
                  <p className="mt-1 text-[11px] text-amber-800">
                    {dashboard?.below_minimum_products ?? 0} produk ·{" "}
                    {dashboard?.below_minimum_materials ?? 0} bahan baku
                  </p>
                </div>
                <div className="rounded-2xl border border-red-200 bg-red-50/60 p-4 shadow-2xs">
                  <p className="text-xs font-bold text-red-900">Kedaluwarsa &lt; 60 Hari</p>
                  <p className="mt-1 text-3xl font-extrabold text-red-700">
                    {dashboard?.expiring_soon_count ?? 0}
                  </p>
                  <p className="mt-1 text-[11px] text-red-800">Prioritaskan keluar (FEFO)</p>
                </div>
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                {/* DAILY SALES BAR CHART + CHANNEL DONUT */}
                <div className="rounded-2xl border border-[var(--mb-line)] bg-white p-5 shadow-2xs">
                  <h2 className="text-base font-bold text-[var(--mb-brown)]">
                    Grafik Penjualan Harian
                  </h2>
                  <p className="text-[11px] text-[var(--mb-muted)]">
                    Tren omzet harian (tidak termasuk order batal)
                  </p>
                  {(() => {
                    const days = dashboard?.daily_sales || [];
                    if (days.length === 0) {
                      return (
                        <p className="mt-6 text-xs text-[var(--mb-muted)]">
                          Belum ada data transaksi harian. Lakukan checkout atau import order untuk
                          melihat grafik.
                        </p>
                      );
                    }
                    const maxDay = Math.max(1, ...days.map((d) => d.sales));
                    return (
                      <div className="mt-5 flex h-44 items-end gap-3 border-b border-[var(--mb-line)] pb-2">
                        {days.map((d) => {
                          const hPct = Math.max(8, Math.round((d.sales / maxDay) * 100));
                          return (
                            <div
                              key={d.date}
                              className="group flex flex-1 flex-col items-center justify-end gap-1.5 h-full"
                              title={`${d.date}: ${formatRupiah(d.sales)}`}
                            >
                              <span className="text-[10px] font-bold text-[var(--mb-brown)] opacity-0 transition group-hover:opacity-100">
                                {formatRupiah(d.sales)}
                              </span>
                              <div
                                className="w-full max-w-10 rounded-t-xl bg-[var(--mb-rose)] transition-all group-hover:bg-[var(--mb-brown)]"
                                style={{ height: `${hPct}%` }}
                              />
                              <span className="text-[10px] font-semibold text-[var(--mb-muted)]">
                                {d.date.slice(5)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>

                {/* SALES BY CHANNEL WITH BARS */}
                <div className="rounded-2xl border border-[var(--mb-line)] bg-white p-5 shadow-2xs">
                  <h2 className="text-base font-bold text-[var(--mb-brown)]">
                    Penjualan per Kanal
                  </h2>
                  <div className="mt-4 space-y-3">
                    {(dashboard?.sales_by_channel || []).length === 0 ? (
                      <p className="text-xs text-[var(--mb-muted)]">
                        Belum ada data penjualan. Coba lakukan checkout di Online Store atau import
                        order marketplace.
                      </p>
                    ) : (
                      dashboard?.sales_by_channel.map((c) => {
                        const pct = Math.round((c.sales / maxChannelSales) * 100);
                        return (
                          <div key={c.channel}>
                            <div className="flex justify-between text-xs font-bold">
                              <span className="capitalize text-[var(--mb-brown)]">
                                {c.channel.replace("_", " ")} ({c.orders} order)
                              </span>
                              <span className="text-[var(--mb-brown)]">{formatRupiah(c.sales)}</span>
                            </div>
                            <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-[var(--mb-pink)]/40">
                              <div
                                className="h-full rounded-full bg-[var(--mb-rose)]"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* TOP PRODUCTS & MARGIN */}
                <div className="rounded-2xl border border-[var(--mb-line)] bg-white p-5 shadow-2xs">
                  <h2 className="text-base font-bold text-[var(--mb-brown)]">
                    Top Produk &amp; Margin HPP
                  </h2>
                  <div className="mt-4 space-y-2.5 text-xs">
                    {(dashboard?.top_products || []).length === 0 ? (
                      <p className="text-[var(--mb-muted)]">Belum ada transaksi produk.</p>
                    ) : (
                      dashboard?.top_products.map((p) => (
                        <div
                          key={p.product}
                          className="flex items-center justify-between rounded-xl bg-[var(--mb-bg)] px-3 py-2"
                        >
                          <div>
                            <p className="font-bold text-[var(--mb-brown)]">{p.product}</p>
                            <p className="text-[11px] text-[var(--mb-muted)]">
                              {p.units_sold} terjual
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="font-bold text-[var(--mb-brown)]">
                              {formatRupiah(p.sales)}
                            </p>
                            <span className="inline-block rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                              Margin {p.margin_pct}%
                            </span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === "orders" && (
            <div className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <form
                  onSubmit={handleQuickEntry}
                  className="space-y-3 rounded-2xl border border-[var(--mb-line)] bg-white p-5"
                >
                  <h2 className="text-sm font-bold text-[var(--mb-brown)]">
                    Quick Entry Order WhatsApp / Langsung
                  </h2>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={quickCustomer}
                      onChange={(e) => setQuickCustomer(e.target.value)}
                      placeholder="Nama Pelanggan"
                      className="flex-1 rounded-xl border border-[var(--mb-line)] px-3 py-2 text-xs"
                    />
                    <input
                      type="text"
                      value={quickSku}
                      onChange={(e) => setQuickSku(e.target.value)}
                      placeholder="SKU"
                      className="w-36 rounded-xl border border-[var(--mb-line)] px-3 py-2 text-xs"
                    />
                    <input
                      type="number"
                      min={1}
                      value={quickQty}
                      onChange={(e) => setQuickQty(Number(e.target.value))}
                      className="w-16 rounded-xl border border-[var(--mb-line)] px-2 py-2 text-xs"
                    />
                    <button
                      type="submit"
                      className="rounded-xl bg-[var(--mb-rose)] px-4 py-2 text-xs font-bold text-[var(--mb-ink)]"
                    >
                      Simpan
                    </button>
                  </div>
                </form>

                <div className="space-y-2 rounded-2xl border border-[var(--mb-line)] bg-white p-5">
                  <h2 className="text-sm font-bold text-[var(--mb-brown)]">
                    Import File Marketplace (.xlsx)
                  </h2>
                  <p className="text-xs text-[var(--mb-muted)]">
                    Mendukung validasi otomatis data kotor (SKU kosong, spasi berlebih, kota huruf
                    kecil).
                  </p>
                  <input
                    type="file"
                    accept=".xlsx"
                    onChange={handleImportExcel}
                    className="block w-full text-xs text-[var(--mb-muted)] file:mr-3 file:rounded-full file:border-0 file:bg-[var(--mb-pink)] file:px-4 file:py-1.5 file:font-bold file:text-[var(--mb-brown)]"
                  />
                </div>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-[var(--mb-line)] bg-white p-5">
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="text-base font-bold text-[var(--mb-brown)]">
                    Daftar Order Terpadu
                  </h2>
                  <select
                    value={channelFilter}
                    onChange={(e) => setChannelFilter(e.target.value)}
                    className="rounded-xl border border-[var(--mb-line)] px-3 py-1.5 text-xs font-semibold"
                  >
                    <option value="all">Semua Kanal</option>
                    <option value="web_store">Online Store</option>
                    <option value="shopee">Shopee</option>
                    <option value="tokopedia">Tokopedia</option>
                    <option value="tiktok_shop">TikTok Shop</option>
                    <option value="whatsapp">WhatsApp</option>
                  </select>
                </div>
                <table className="w-full text-left text-xs">
                  <thead className="bg-[var(--mb-pink)]/50 uppercase text-[var(--mb-brown)]">
                    <tr>
                      <th className="p-3">Order</th>
                      <th className="p-3">Kanal</th>
                      <th className="p-3">Pelanggan</th>
                      <th className="p-3">Kota</th>
                      <th className="p-3">Total</th>
                      <th className="p-3">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orders.map((o) => (
                      <tr key={o.id} className="border-b border-[var(--mb-line)]/50">
                        <td className="p-3 font-bold text-[var(--mb-brown)]">{o.order_number}</td>
                        <td className="p-3 capitalize">{o.channel.replace("_", " ")}</td>
                        <td className="p-3">{o.customer_name}</td>
                        <td className="p-3">{o.city || "-"}</td>
                        <td className="p-3 font-bold">{formatRupiah(o.total_amount)}</td>
                        <td className="p-3">
                          <StatusBadge status={o.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === "stock" && (
            <div className="space-y-4">
              <form
                onSubmit={handleStockTake}
                className="flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--mb-line)] bg-white p-5"
              >
                <span className="text-sm font-bold text-[var(--mb-brown)]">Catat Stock-Take:</span>
                <select
                  value={takeBatchId}
                  onChange={(e) => setTakeBatchId(Number(e.target.value))}
                  className="rounded-xl border border-[var(--mb-line)] px-3 py-2 text-xs"
                >
                  {batches.map((b) => (
                    <option key={b.batch_id} value={b.batch_id}>
                      {b.batch_code} · {b.sku} (Sistem: {b.quantity})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={0}
                  value={takeQty}
                  onChange={(e) => setTakeQty(Number(e.target.value))}
                  placeholder="Qty Fisik"
                  className="w-24 rounded-xl border border-[var(--mb-line)] px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-[var(--mb-rose)] px-4 py-2 text-xs font-bold text-[var(--mb-ink)]"
                >
                  Simpan Opname
                </button>
              </form>

              <div className="overflow-x-auto rounded-2xl border border-[var(--mb-line)] bg-white p-5">
                <h2 className="mb-3 text-base font-bold text-[var(--mb-brown)]">
                  Stok Barang Jadi (Per Batch)
                </h2>
                <table className="w-full text-left text-xs">
                  <thead className="bg-[var(--mb-pink)]/50 uppercase text-[var(--mb-brown)]">
                    <tr>
                      <th className="p-3">Batch</th>
                      <th className="p-3">SKU</th>
                      <th className="p-3">Varian</th>
                      <th className="p-3">Qty</th>
                      <th className="p-3">Kedaluwarsa</th>
                      <th className="p-3">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {batches.map((b) => (
                      <tr key={b.batch_id} className="border-b border-[var(--mb-line)]/50">
                        <td className="p-3 font-bold">{b.batch_code}</td>
                        <td className="p-3">{b.sku}</td>
                        <td className="p-3">{b.variant_name}</td>
                        <td className="p-3 font-bold">{b.quantity}</td>
                        <td className="p-3">{b.expires_at || "-"}</td>
                        <td className="p-3">
                          <StatusBadge status={b.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {materials.length > 0 && (
                <div className="overflow-x-auto rounded-2xl border border-[var(--mb-line)] bg-white p-5">
                  <h2 className="mb-3 text-base font-bold text-[var(--mb-brown)]">
                    Bahan Baku &amp; Kemasan
                  </h2>
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[var(--mb-pink)]/50 uppercase text-[var(--mb-brown)]">
                      <tr>
                        <th className="p-3">Nama</th>
                        <th className="p-3">Kategori</th>
                        <th className="p-3">Stok</th>
                        <th className="p-3">Minimum</th>
                        <th className="p-3">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {materials.map((m) => (
                        <tr key={m.id} className="border-b border-[var(--mb-line)]/50">
                          <td className="p-3 font-bold">{m.name}</td>
                          <td className="p-3">{m.category}</td>
                          <td className="p-3">
                            {m.stock_qty} {m.unit}
                          </td>
                          <td className="p-3">
                            {m.min_stock} {m.unit}
                          </td>
                          <td className="p-3">
                            <StatusBadge status={m.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === "ai" && (
            <div className="space-y-4 rounded-2xl border border-[var(--mb-line)] bg-white p-6">
              <div>
                <h2 className="text-lg font-bold text-[var(--mb-brown)]">AI Ops Assistant</h2>
                <p className="text-xs text-[var(--mb-muted)]">
                  Tanyakan soal stok/kedaluwarsa atau tempel chat order WhatsApp. Data tidak akan
                  berubah sebelum staf menekan tombol Konfirmasi.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const p = "Produk apa yang kedaluwarsa dalam 60 hari ke depan?";
                    setAiPrompt(p);
                    handleAskOpsAI(p);
                  }}
                  className="rounded-full bg-[var(--mb-pink)]/60 px-3.5 py-1.5 text-xs font-bold text-[var(--mb-brown)]"
                >
                  Cek Batch Kedaluwarsa
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const p = "Customer WhatsApp mau pesan AlmonMix cokelat kirim ke Sidoarjo";
                    setAiPrompt(p);
                    handleAskOpsAI(p);
                  }}
                  className="rounded-full bg-[var(--mb-pink)]/60 px-3.5 py-1.5 text-xs font-bold text-[var(--mb-brown)]"
                >
                  Simulasi Draft Order WA
                </button>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder="Tanya order, stok, atau tempel pesan WhatsApp..."
                  className="flex-1 rounded-xl border border-[var(--mb-line)] bg-[var(--mb-bg)] px-4 py-2.5 text-sm"
                />
                <button
                  type="button"
                  onClick={() => handleAskOpsAI()}
                  className="rounded-xl bg-[var(--mb-rose)] px-5 py-2.5 text-sm font-bold text-[var(--mb-ink)]"
                >
                  Kirim
                </button>
              </div>

              {aiAnswer && (
                <div className="rounded-2xl border border-[var(--mb-line)] bg-[var(--mb-bg)] p-4 text-sm">
                  <p>{aiAnswer}</p>
                  {draftOrder && (
                    <div className="mt-3 rounded-xl border border-[var(--mb-line)] bg-white p-4 text-xs">
                      <p className="font-bold text-[var(--mb-brown)]">
                        Draf Order: {draftOrder.customer_name} ({draftOrder.city})
                      </p>
                      <ul className="mt-1.5 list-disc pl-4">
                        {draftOrder.items.map((it) => (
                          <li key={it.sku}>
                            {it.quantity} × {it.product_name} ({formatRupiah(it.unit_price)})
                          </li>
                        ))}
                      </ul>
                      <button
                        type="button"
                        onClick={handleConfirmDraftOrder}
                        className="mt-3 rounded-full bg-[var(--mb-rose)] px-5 py-2 font-bold text-[var(--mb-ink)]"
                      >
                        Konfirmasi &amp; Simpan Order
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
