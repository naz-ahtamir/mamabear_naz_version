export const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export interface ProductVariant {
  id: number;
  sku: string;
  variant_name: string;
  unit: string;
  base_price: number | string;
  discount_price: number | string | null;
  weight_grams: number;
  stock_total: number;
  image_url: string | null;
}

export interface Product {
  id: number;
  base_sku: string;
  name: string;
  category: string;
  description: string;
  variants: ProductVariant[];
}

export interface OrderRecord {
  id: number;
  order_number: string;
  channel: string;
  status: string;
  customer_name: string;
  city: string | null;
  courier: string | null;
  tracking_number: string | null;
  shipping_cost: number | string;
  discount_amount: number | string;
  total_amount: number | string;
  created_at: string;
}

export function formatRupiah(value: number | string): string {
  const num = typeof value === "string" ? Number(value) : value;
  return `Rp ${Math.round(num || 0).toLocaleString("id-ID")}`;
}

export function getProductImageSrc(imageUrl: string | null): string {
  if (!imageUrl) return "/images/logo-mamabear.png";
  if (imageUrl.startsWith("/") || imageUrl.startsWith("http")) return imageUrl;
  const filename = imageUrl.startsWith("Salinan ") ? imageUrl : `Salinan ${imageUrl}`;
  return `/images/products/${encodeURIComponent(filename)}`;
}

export const FALLBACK_PRODUCTS: Product[] = [
  {
    id: 1,
    base_sku: "AL.MMBR",
    name: "MamaBear AlmonMix Isi 6 Sachet",
    category: "AlmonMix",
    description:
      "Minuman Almond Kaya Nutrisi dengan Daun Katuk & Daun Kelor. Lactose free, tinggi vitamin A, B1, B2, B6, B9, B12, C, zat besi & serat pangan. BPOM & Halal.",
    variants: [
      { id: 1, sku: "AL.COK", variant_name: "Cokelat", unit: "box", base_price: 80000, discount_price: 40000, weight_grams: 220, stock_total: 100, image_url: "AlmonMix - Cokelat.png" },
      { id: 2, sku: "AL.HAZ", variant_name: "Choco Hazelnut", unit: "box", base_price: 80000, discount_price: 40000, weight_grams: 220, stock_total: 100, image_url: "AlmonMix - Choco Hazelnut.png" },
      { id: 3, sku: "AL.MAT", variant_name: "Matcha", unit: "box", base_price: 80000, discount_price: 40000, weight_grams: 220, stock_total: 100, image_url: "AlmonMix - Matcha.png" },
      { id: 4, sku: "AL.VAN", variant_name: "Vanilla", unit: "box", base_price: 80000, discount_price: 40000, weight_grams: 220, stock_total: 100, image_url: "AlmonMix - Vanilla.png" },
    ],
  },
  {
    id: 2,
    base_sku: "ZM.MMBR",
    name: "MamaBear ZoyaMix Rasa Cokelat Isi 10 Sachet",
    category: "ZoyaMix",
    description:
      "Sereal kaya nutrisi untuk ibu menyusui dengan daun katuk, kedelai, daun kelor, dan rolled oat. Sumber protein, kalsium, zinc, omega 3, dan zat besi.",
    variants: [
      { id: 5, sku: "ZM.COK", variant_name: "Cokelat", unit: "box", base_price: 80000, discount_price: 38000, weight_grams: 300, stock_total: 100, image_url: "Zoya Mix Cokelat 2.png" },
    ],
  },
  {
    id: 3,
    base_sku: "TPA.MMBR",
    name: "MamaBear Teh Pelancar ASI Isi 20 Sachet",
    category: "Teh Pelancar ASI",
    description:
      "Teh herbal antioksidan tanpa pengawet, kantong teh bebas klorin & biodegradable. Mengandung Fenugreek, Habbatussauda, Kunir, Fennel. (Tidak untuk ibu hamil).",
    variants: [
      { id: 6, sku: "MB.TPA.STR", variant_name: "Strawberry", unit: "box", base_price: 65000, discount_price: 40000, weight_grams: 100, stock_total: 100, image_url: "Teh Strawberry 1.png" },
      { id: 7, sku: "MB.TPA.BLU", variant_name: "Blueberry", unit: "box", base_price: 65000, discount_price: 40000, weight_grams: 100, stock_total: 100, image_url: "Teh Blueberry 1.png" },
    ],
  },
  {
    id: 4,
    base_sku: "KU.MMBR",
    name: "MamaBear Kukis Almond Oat",
    category: "Kukis",
    description:
      "Camilan sehat kaya nutrisi untuk ibu menyusui dengan packaging ziplock, bebas pengawet. Varian Choco Nut bebas susu sapi & telur. BPOM & Halal MUI.",
    variants: [
      { id: 8, sku: "KU.CPN", variant_name: "Choco Nut", unit: "pcs", base_price: 80000, discount_price: 40000, weight_grams: 180, stock_total: 100, image_url: "Kookite Bites - Choco Nut (Less Sugar).png" },
      { id: 9, sku: "KU.CPC", variant_name: "Choco Chip", unit: "pcs", base_price: 80000, discount_price: 54000, weight_grams: 180, stock_total: 100, image_url: "kukis almond oat CC front.png" },
      { id: 10, sku: "KU.CPO", variant_name: "Cookies & Cream", unit: "pcs", base_price: 80000, discount_price: 54000, weight_grams: 180, stock_total: 100, image_url: "kukis almond oat C&C front.png" },
    ],
  },
  {
    id: 5,
    base_sku: "CP.AB30",
    name: "MamaBear ASI Booster 30 Kapsul",
    category: "Kapsul ASI Booster",
    description:
      "Kapsul pelancar ASI Fenugreek Free & Fish Allergen Free dengan ekstrak daun katuk, daun kelor, jahe merah, dan serbuk almond. POM TR243057401 & Halal MUI.",
    variants: [
      { id: 11, sku: "CP.AB30", variant_name: "30 Kapsul", unit: "botol", base_price: 100000, discount_price: 61900, weight_grams: 120, stock_total: 100, image_url: "Kapsul ASI Booster 1 (1).png" },
    ],
  },
];

export async function apiFetch<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      ...(options?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...(options?.headers || {}),
    },
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(errText || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}
