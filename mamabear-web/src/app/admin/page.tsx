"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { apiFetch, formatRupiah, OrderRecord } from "@/lib/api";

export default function AdminPage() {
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  async function loadOrders() {
    setLoading(true);
    try {
      const data = await apiFetch<OrderRecord[]>("/api/ops/orders?channel=web_store");
      setOrders(data);
    } catch {
      setMessage("Backend FastAPI belum aktif. Jalankan uvicorn di port 8000 untuk melihat order live.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadOrders();
  }, []);

  async function handleStatusChange(orderNumber: string, status: string) {
    try {
      await apiFetch(`/api/admin/orders/${orderNumber}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setMessage(`Status ${orderNumber} diubah menjadi ${status}`);
      loadOrders();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Gagal update status");
    }
  }

  return (
    <div className="min-h-screen bg-[var(--mb-bg)] p-4 md:p-8">
      <div className="mx-auto max-w-5xl rounded-3xl border border-[var(--mb-line)] bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--mb-line)] pb-4">
          <div>
            <p className="text-xs font-bold uppercase text-[var(--mb-muted)]">Store Admin</p>
            <h1 className="text-2xl font-bold text-[var(--mb-brown)]">
              Kelola Pesanan Online Store
            </h1>
          </div>
          <div className="flex gap-2">
            <Link
              href="/"
              className="rounded-full border border-[var(--mb-line)] px-4 py-2 text-xs font-bold text-[var(--mb-brown)]"
            >
              ← Online Store
            </Link>
            <Link
              href="/ops"
              className="rounded-full bg-[var(--mb-pink)] px-4 py-2 text-xs font-bold text-[var(--mb-brown)]"
            >
              Ops Hub
            </Link>
          </div>
        </div>

        {message && (
          <div className="mt-4 rounded-xl bg-[var(--mb-pink)]/40 px-4 py-2.5 text-xs font-semibold text-[var(--mb-brown)]">
            {message}
          </div>
        )}

        <div className="mt-4 overflow-x-auto">
          {loading ? (
            <p className="text-sm text-[var(--mb-muted)]">Memuat pesanan...</p>
          ) : orders.length === 0 ? (
            <p className="text-sm text-[var(--mb-muted)]">
              Belum ada pesanan web_store atau backend belum terhubung.
            </p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="bg-[var(--mb-pink)]/40 text-xs uppercase text-[var(--mb-brown)]">
                <tr>
                  <th className="p-3">Order</th>
                  <th className="p-3">Pelanggan</th>
                  <th className="p-3">Total</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Ubah Status</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id} className="border-b border-[var(--mb-line)]/60">
                    <td className="p-3 font-bold text-[var(--mb-brown)]">{o.order_number}</td>
                    <td className="p-3">{o.customer_name}</td>
                    <td className="p-3 font-semibold">{formatRupiah(o.total_amount)}</td>
                    <td className="p-3">{o.status}</td>
                    <td className="p-3">
                      <select
                        value={o.status}
                        onChange={(e) => handleStatusChange(o.order_number, e.target.value)}
                        className="rounded-lg border border-[var(--mb-line)] px-2 py-1 text-xs"
                      >
                        <option value="new">new</option>
                        <option value="processing">processing</option>
                        <option value="packing">packing</option>
                        <option value="shipped">shipped</option>
                        <option value="completed">completed</option>
                        <option value="cancelled">cancelled</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
