"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import "./first-look.css";

interface FirstLookHeroProps {
  cartCount: number;
  onOpenCart: () => void;
  onQuickAddProduct: (baseSku: string) => void;
}

const MAMABEAR_LOOKS = [
  {
    baseSku: "AL.MMBR",
    name: "AlmonMix 6 Sachet",
    price: "Rp 40.000",
    img: "/images/products/Salinan AlmonMix - Cokelat.png",
    w: 800,
    h: 800,
    ax: 0.5,
    rel: 1.0,
    desc: "Minuman almond kaya nutrisi dengan daun katuk & daun kelor, bebas laktosa.",
    facts: [
      ["Varian", "7 Rasa (Cokelat, Matcha, dll)"],
      ["Sertifikasi", "BPOM & Halal MUI"],
      ["Keunggulan", "Lactose Free · Tinggi Zat Besi"],
    ],
  },
  {
    baseSku: "ZM.MMBR",
    name: "ZoyaMix 10 Sachet",
    price: "Rp 38.000",
    img: "/images/products/Salinan Zoya Mix Cokelat 2.png",
    w: 800,
    h: 800,
    ax: 0.5,
    rel: 0.96,
    desc: "Sereal kedelai & rolled oat kaya protein, kalsium, dan omega 3 untuk Mama.",
    facts: [
      ["Kandungan", "Katuk, Kedelai, Rolled Oat"],
      ["Sertifikasi", "BPOM & Halal MUI"],
      ["Penyajian", "1 sachet + 150 ml air hangat"],
    ],
  },
  {
    baseSku: "TPA.MMBR",
    name: "Teh Pelancar ASI",
    price: "Rp 40.000",
    img: "/images/products/Salinan Teh Strawberry 1.png",
    w: 800,
    h: 800,
    ax: 0.5,
    rel: 0.94,
    desc: "Teh herbal antioksidan dengan aroma menenangkan, kantong teh bebas klorin.",
    facts: [
      ["Varian", "Strawberry & Blueberry (20 sachet)"],
      ["Komposisi", "Fenugreek, Habbatussauda, Kunir"],
      ["Catatan", "Khusus ibu menyusui (non-hamil)"],
    ],
  },
  {
    baseSku: "KU.MMBR",
    name: "Kukis Almond Oat",
    price: "Rp 54.000",
    img: "/images/products/Salinan kukis almond oat CC front.png",
    w: 800,
    h: 800,
    ax: 0.5,
    rel: 0.96,
    desc: "Camilan sehat tanpa pengawet dalam kemasan ziplock praktis bebas remahan.",
    facts: [
      ["Varian", "Choco Nut, Choco Chip, C&C"],
      ["Sertifikasi", "BPOM MD & Halal MUI"],
      ["Keunggulan", "Choco Nut bebas susu & telur"],
    ],
  },
  {
    baseSku: "CP.AB30",
    name: "ASI Booster 30 Kapsul",
    price: "Rp 61.900",
    img: "/images/products/Salinan Kapsul ASI Booster 1 (1).png",
    w: 800,
    h: 800,
    ax: 0.5,
    rel: 0.92,
    desc: "Kapsul herbal Triple Benefit dengan ekstrak katuk, kelor, jahe merah & almond.",
    facts: [
      ["Isi", "30 Kapsul · 17 Nutrisi Makro/Mikro"],
      ["Sertifikasi", "POM TR243057401 & Halal"],
      ["Keunggulan", "Fenugreek Free & Fish Free"],
    ],
  },
];

export default function FirstLookHero({
  cartCount,
  onOpenCart,
  onQuickAddProduct,
}: FirstLookHeroProps) {
  const rootRef = useRef<HTMLElement | null>(null);
  const onQuickAddRef = useRef(onQuickAddProduct);
  onQuickAddRef.current = onQuickAddProduct;

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    root.classList.add("is-live");

    const $ = <T extends Element>(s: string) => root.querySelector<T>(s)!;
    const $$ = <T extends Element>(s: string) => Array.from(root.querySelectorAll<T>(s));

    const stage = $<HTMLDivElement>(".fl-stage");
    const figs = $$<HTMLDivElement>(".fl-fig");
    const N = figs.length;

    const Q = [-1, 0, 1, 2, 3, 4, 5];
    const DX = [-0.3375, 0, 0.35125, 0.605, 0.8, 0.95125, 1.05625];
    const SC = [1.42, 1, 0.75, 0.57, 0.44, 0.34, 0.27];
    const BL = [17.4, 0, 2.9, 5.2, 7.5, 10.4, 12.7];

    function lerpAt(arr: number[], q: number) {
      const i = Math.max(0, Math.min(Q.length - 2, Math.floor(q) + 1));
      return arr[i] + (arr[i + 1] - arr[i]) * (q - Q[i]);
    }

    const BASE = 0.66;
    const BASE_STACKED = 0.62;
    let p = 0;
    let target = 0;
    let W = 1;
    let H = 1;
    let raf = 0;
    let current = -1;
    let dragging = false;
    let stacked = false;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const shots = $$<HTMLImageElement>(".fl-shot");
    const qshots = $$<HTMLImageElement>(".fl-qshot");
    const info = $<HTMLDivElement>(".fl-info");
    const hint = $<HTMLSpanElement>(".fl-hint");
    const live = $<HTMLParagraphElement>(".fl-sr");
    const ticks = $<HTMLSpanElement>(".fl-ticks");
    const side = $<HTMLDivElement>(".fl-side");
    const opener = $<HTMLButtonElement>(".fl-quick");
    const favBtn = $<HTMLButtonElement>(".fl-fav");
    const fav: boolean[] = [];
    const qv = $<HTMLDialogElement>(".fl-qv");

    ticks.innerHTML = "";
    MAMABEAR_LOOKS.forEach((_, i) => {
      const b = document.createElement("button");
      b.className = "fl-tick";
      b.setAttribute("aria-label", `Tampilkan Produk ${i + 1}`);
      b.addEventListener("click", () => goTo(i));
      ticks.appendChild(b);
    });

    function mod(a: number, n: number) {
      return ((a % n) + n) % n;
    }

    function geo() {
      const r = stage.getBoundingClientRect();
      W = r.width;
      H = r.height;
      stacked = getComputedStyle(side).display === "none";
    }

    function setLook(i: number) {
      const first = current === -1;
      current = i;
      const L = MAMABEAR_LOOKS[i];
      const n = ("0" + (i + 1)).slice(-2);
      $<HTMLElement>(".fl-count b").textContent = n;
      Array.from(ticks.children).forEach((t, k) => {
        t.setAttribute("aria-current", k === i ? "true" : "false");
      });
      shots.forEach((s, k) => s.classList.toggle("is-on", k === i));
      opener.setAttribute("aria-label", `Detail: ${L.name}, ${L.price}`);
      favBtn.setAttribute("aria-pressed", fav[i] ? "true" : "false");

      const fill = () => {
        $<HTMLElement>(".fl-name").textContent = L.name;
        $<HTMLElement>(".fl-price").textContent = L.price;
        info.classList.remove("is-out");
      };
      if (first || reduce) {
        fill();
      } else {
        info.classList.add("is-out");
        setTimeout(fill, 190);
      }
      live.textContent = `Produk ${n}: ${L.name}, ${L.price}`;
    }

    function place() {
      const base = H * (stacked ? BASE_STACKED : BASE);
      const feet = H * (stacked ? 0.92 : 0.88);
      const horizon = feet - base * 0.58;
      const x0 = W * (stacked ? 0.34 : 0.45);
      for (let i = 0; i < N; i++) {
        const q = mod(i - p, N);
        let dx: number, s: number, b: number, o: number, z: number;
        if (q > 4) {
          const u = q - 4;
          if (u < 0.5) {
            const a = u * 2;
            dx = DX[5] + (DX[6] - DX[5]) * a;
            s = SC[5] + (SC[6] - SC[5]) * a;
            b = BL[5] + (BL[6] - BL[5]) * a;
            o = 1 - a;
            z = 5;
          } else {
            const c = (u - 0.5) * 2;
            dx = DX[0] + (DX[1] - DX[0]) * c;
            s = SC[0] + (SC[1] - SC[0]) * c;
            b = BL[0] + (BL[1] - BL[0]) * c;
            o = c;
            z = 200;
          }
        } else {
          dx = lerpAt(DX, q);
          s = lerpAt(SC, q);
          b = lerpAt(BL, q);
          o = 1;
          z = 100 - Math.round(q * 10);
        }
        const L = MAMABEAR_LOOKS[i];
        const fh = base * L.rel;
        const fw = (fh * L.w) / L.h;
        const cx = x0 + dx * base;
        const bottom = horizon + (feet - horizon) * s;
        const el = figs[i];
        el.style.width = `${fw}px`;
        el.style.height = `${fh}px`;
        el.style.transform = `translate3d(${cx - L.ax * fw * s}px,${bottom - fh * s}px,0) scale(${s})`;
        const blur = (b * base) / 1000;
        el.style.filter = blur > 0.15 ? `blur(${blur.toFixed(2)}px)` : "none";
        el.style.opacity = o.toFixed(3);
        el.style.zIndex = String(z);
        if (Math.round(q) % N === 0) el.removeAttribute("data-back");
        else el.setAttribute("data-back", "");
      }
      const idx = mod(Math.round(p), N);
      if (idx !== current) setLook(idx);
    }

    let last = 0;
    function tick(now: number) {
      raf = 0;
      if (!dragging) {
        const d = target - p;
        const dt = last ? Math.min(64, now - last) : 16.7;
        if (reduce || Math.abs(d) < 0.0015) p = target;
        else p += d * (1 - Math.pow(0.89, dt / 16.7));
      }
      last = now;
      place();
      if (!dragging && p !== target) raf = requestAnimationFrame(tick);
      else last = 0;
    }

    function kick() {
      if (!raf) raf = requestAnimationFrame(tick);
    }
    function touched() {
      hint.classList.add("is-off");
    }
    function go(dir: number) {
      target = Math.round(target) + dir;
      touched();
      kick();
    }
    function goTo(i: number) {
      const cur = mod(Math.round(target), N);
      const fwd = mod(i - cur, N);
      target = Math.round(target) + (fwd <= N / 2 ? fwd : fwd - N);
      touched();
      kick();
    }

    let sx = 0, sy = 0, sp = 0, moved = 0, lastX = 0, lastT = 0, vel = 0;
    let pid: number | null = null;
    function unit() {
      return (DX[2] - DX[1]) * H * (stacked ? BASE_STACKED : BASE);
    }
    function release(e: PointerEvent, tap: boolean) {
      pid = null;
      if (dragging) {
        dragging = false;
        stage.classList.remove("is-dragging");
        if (!tap || e.timeStamp - lastT > 80) vel = 0;
        target = Math.round(p + Math.max(-0.6, Math.min(0.6, vel * 0.18)));
        kick();
      } else if (tap && moved < 6) {
        const f = (e.target as HTMLElement)?.closest?.(".fl-fig[data-back]");
        if (f) goTo(+(f.getAttribute("data-i") || 0));
      }
    }

    const onPointerDown = (e: PointerEvent) => {
      if (e.button) return;
      pid = e.pointerId;
      sx = lastX = e.clientX;
      sy = e.clientY;
      sp = p;
      moved = 0;
      vel = 0;
      lastT = e.timeStamp;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerId !== pid) return;
      if (e.pointerType === "mouse" && !(e.buttons & 1)) {
        release(e, false);
        return;
      }
      let dx = e.clientX - sx;
      moved = Math.max(moved, Math.abs(dx), Math.abs(e.clientY - sy));
      if (!dragging && Math.abs(dx) > 6) {
        dragging = true;
        stage.classList.add("is-dragging");
        touched();
        sp = p;
        sx = lastX = e.clientX;
        dx = 0;
        try {
          stage.setPointerCapture(pid);
        } catch {}
      }
      if (!dragging) return;
      p = sp - dx / unit();
      const dt = Math.max(1, e.timeStamp - lastT);
      vel = 0.7 * vel + 0.3 * ((-(e.clientX - lastX) / unit() / dt) * 1000);
      lastX = e.clientX;
      lastT = e.timeStamp;
      kick();
    };
    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerId === pid) release(e, true);
    };
    const onPointerCancel = (e: PointerEvent) => {
      if (e.pointerId === pid) release(e, false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") {
        go(1);
        e.preventDefault();
      }
      if (e.key === "ArrowLeft") {
        go(-1);
        e.preventDefault();
      }
    };

    stage.addEventListener("pointerdown", onPointerDown);
    stage.addEventListener("pointermove", onPointerMove);
    stage.addEventListener("pointerup", onPointerUp);
    stage.addEventListener("pointercancel", onPointerCancel);
    stage.addEventListener("keydown", onKeyDown);

    $$<HTMLButtonElement>(".fl-arrow").forEach((b) =>
      b.addEventListener("click", () => go(+(b.getAttribute("data-dir") || 1)))
    );

    function openQv() {
      const i = current;
      const L = MAMABEAR_LOOKS[i];
      qshots.forEach((s, k) => s.classList.toggle("is-on", k === i));
      $<HTMLElement>(".fl-qlook").textContent = `Produk ${("0" + (i + 1)).slice(-2)} / 05`;
      $<HTMLElement>(".fl-qname").textContent = L.name;
      $<HTMLElement>(".fl-qprice").textContent = L.price;
      $<HTMLElement>(".fl-qdesc").textContent = L.desc;
      $$<HTMLLIElement>(".fl-qlist li").forEach((li, k) => {
        li.children[0].textContent = L.facts[k][0];
        li.children[1].textContent = L.facts[k][1];
      });
      if (!qv.open) qv.showModal();
      void qv.offsetWidth;
      qv.classList.add("is-open");
    }

    function closeQv() {
      if (!qv.open || !qv.classList.contains("is-open")) return;
      qv.classList.remove("is-open");
      setTimeout(() => {
        qv.close();
        opener.focus();
      }, reduce ? 0 : 300);
    }

    opener.addEventListener("click", openQv);
    $<HTMLDivElement>(".fl-tile").addEventListener("click", (e) => {
      if (!(e.target as HTMLElement).closest(".fl-fav")) openQv();
    });
    favBtn.addEventListener("click", () => {
      const i = current;
      fav[i] = !fav[i];
      favBtn.setAttribute("aria-pressed", fav[i] ? "true" : "false");
    });
    $<HTMLButtonElement>(".fl-close").addEventListener("click", closeQv);
    qv.addEventListener("cancel", (e) => {
      e.preventDefault();
      closeQv();
    });
    qv.addEventListener("click", (e) => {
      if (e.target === qv) closeQv();
    });

    const sizes = $$<HTMLButtonElement>(".fl-size");
    sizes.forEach((s) => {
      s.addEventListener("click", () => {
        sizes.forEach((o) => o.setAttribute("aria-pressed", o === s ? "true" : "false"));
      });
    });

    $$<HTMLButtonElement>("[data-buy]").forEach((buy) => {
      buy.addEventListener("click", () => {
        const L = MAMABEAR_LOOKS[current];
        if (L) onQuickAddRef.current(L.baseSku);
        const t = buy.firstElementChild;
        if (t) {
          t.textContent = "Masuk Keranjang";
          setTimeout(() => {
            t.textContent = "+ Keranjang";
          }, 1400);
        }
      });
    });

    const layout = () => {
      geo();
      place();
    };
    window.addEventListener("resize", layout);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
    layout();

    return () => {
      window.removeEventListener("resize", layout);
      stage.removeEventListener("pointerdown", onPointerDown);
      stage.removeEventListener("pointermove", onPointerMove);
      stage.removeEventListener("pointerup", onPointerUp);
      stage.removeEventListener("pointercancel", onPointerCancel);
      stage.removeEventListener("keydown", onKeyDown);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <section
      ref={rootRef}
      className="fl mobile-snap-section"
      aria-label="MamaBear Indonesia, Nutrisi & Pelancar ASI"
    >
      <header className="fl-nav">
        <a className="fl-brand" href="#">
          MamaBear
        </a>
        <nav className="fl-links" aria-label="Utama">
          <a href="#katalog">
            <span>01</span>Katalog
          </a>
          <a href="#katalog" aria-current="page">
            <span>02</span>Bestsellers
          </a>
          <a href="#ai-finder">
            <span>03</span>AI Finder
          </a>
          <Link href="/ops">
            <span>04</span>Ops Hub
          </Link>
        </nav>
        <div className="fl-tools fl-label">
          <span className="fl-locale">ID / IDR</span>
          <a href="#ai-finder">Cari</a>
          <button type="button" onClick={onOpenCart} className="fl-cart">
            Keranjang <b>{cartCount}</b>
          </button>
        </div>
      </header>

      <div
        className="fl-stage"
        tabIndex={0}
        role="group"
        aria-roledescription="carousel"
        aria-label="Lima produk MamaBear berjajar. Geser ke samping atau gunakan tombol panah."
      >
        {MAMABEAR_LOOKS.map((look, i) => (
          <div key={look.baseSku} className="fl-fig" data-i={i}>
            <img
              src={look.img}
              width={look.w}
              height={look.h}
              alt={look.name}
              decoding="async"
            />
          </div>
        ))}
      </div>

      <div className="fl-col">
        <p className="fl-eyebrow fl-label">MamaBear Indonesia / ASI Booster</p>
        <h1 className="fl-h1">
          Nutrisi Alami
          <br />
          Untuk Mama.
        </h1>
        <aside className="fl-card" aria-label="Produk terpilih">
          <div className="fl-tile">
            {MAMABEAR_LOOKS.map((look, i) => (
              <img
                key={look.baseSku}
                className={`fl-shot ${i === 0 ? "is-on" : ""}`}
                src={look.img}
                width={look.w}
                height={look.h}
                alt=""
                decoding="async"
              />
            ))}
            <button
              className="fl-fav"
              type="button"
              aria-pressed="false"
              aria-label="Simpan Favorit"
            >
              <svg viewBox="0 0 24 24">
                <path d="M12 20.5 4.6 13.4a4.9 4.9 0 0 1 0-7 4.8 4.8 0 0 1 6.9 0l.5.5.5-.5a4.8 4.8 0 0 1 6.9 0 4.9 4.9 0 0 1 0 7Z" />
              </svg>
            </button>
          </div>
          <div className="fl-info">
            <span className="fl-name">{MAMABEAR_LOOKS[0].name}</span>
            <span className="fl-price">{MAMABEAR_LOOKS[0].price}</span>
          </div>
          <div className="fl-actions">
            <button className="fl-quick fl-line" type="button" aria-haspopup="dialog">
              Detail
            </button>
            <button className="fl-buy fl-dark" type="button" data-buy="true">
              <span>+ Keranjang</span>
            </button>
          </div>
        </aside>
      </div>

      <div className="fl-side">
        <p className="fl-label">5 Produk / 1 Pilihan Terbaik</p>
        <p className="fl-sub">
          Lima produk pelancar ASI berbahan alami BPOM &amp; Halal. Geser ke depan untuk memilih
          kebutuhan Mama.
        </p>
      </div>

      <div className="fl-ctrl">
        <span className="fl-hint fl-label">Geser Untuk Memilih</span>
        <span className="fl-count fl-label">
          <b>01</b> / 05
        </span>
        <span className="fl-ticks"></span>
        <span className="fl-arrows">
          <button
            className="fl-arrow fl-line"
            type="button"
            data-dir="-1"
            aria-label="Produk Sebelumnya"
          >
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M10 3 5 8l5 5" />
            </svg>
          </button>
          <button
            className="fl-arrow fl-line"
            type="button"
            data-dir="1"
            aria-label="Produk Berikutnya"
          >
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="m6 3 5 5-5 5" />
            </svg>
          </button>
        </span>
      </div>

      <dialog className="fl-qv" aria-labelledby="fl-qname">
        <div className="fl-panel">
          <div className="fl-qpic">
            {MAMABEAR_LOOKS.map((look, i) => (
              <img
                key={look.baseSku}
                className={`fl-qshot ${i === 0 ? "is-on" : ""}`}
                src={look.img}
                width={look.w}
                height={look.h}
                alt=""
                decoding="async"
              />
            ))}
          </div>
          <div className="fl-qbody">
            <div className="fl-qtop">
              <span className="fl-qlook fl-label">Produk 01 / 05</span>
              <button
                className="fl-close fl-line"
                type="button"
                aria-label="Tutup Detail"
              >
                <svg viewBox="0 0 13 13" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="m1.5 1.5 10 10M11.5 1.5l-10 10" />
                </svg>
              </button>
            </div>
            <h2 className="fl-qname" id="fl-qname">
              {MAMABEAR_LOOKS[0].name}
            </h2>
            <p className="fl-qprice">{MAMABEAR_LOOKS[0].price}</p>
            <p className="fl-qdesc">{MAMABEAR_LOOKS[0].desc}</p>
            <ul className="fl-qlist">
              <li>
                <b></b>
                <span></span>
              </li>
              <li>
                <b></b>
                <span></span>
              </li>
              <li>
                <b></b>
                <span></span>
              </li>
            </ul>
            <p className="fl-qsize fl-label">Paket</p>
            <div className="fl-sizes" role="group" aria-label="Paket">
              <button className="fl-size" type="button" aria-pressed="true">
                1 BOX
              </button>
              <button className="fl-size" type="button" aria-pressed="false">
                2 BOX
              </button>
              <button className="fl-size" type="button" aria-pressed="false">
                3 BOX
              </button>
              <button className="fl-size" type="button" aria-pressed="false">
                6 BOX
              </button>
              <button className="fl-size" type="button" aria-pressed="false">
                GIFT
              </button>
            </div>
            <button className="fl-qbuy fl-dark" type="button" data-buy="true">
              <span>+ Keranjang</span>
            </button>
            <p className="fl-qnote fl-label">Gratis Ongkir min. Rp 300.000 · BPOM &amp; Halal</p>
          </div>
        </div>
      </dialog>
      <p className="fl-sr" aria-live="polite"></p>
    </section>
  );
}
