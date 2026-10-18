# Genialys Peptide Serum — Static Site (HTML + CSS + JS)

A sales-optimized landing page for the Genialys Peptide Serum product.
Pure static site — no build step required. Host it on any static host
(Cloudflare Pages, Netlify, Vercel, GitHub Pages, S3, Nginx, etc.).

## ✨ Features

- **Pure HTML + CSS + JS** — no framework, no build step, no Node runtime required.
- **SEO-ready for crawlers/bots:**
  - 5 JSON-LD structured-data blocks: `Organization`, `WebSite`, `Product` (with 3 Offers + `AggregateRating` + 3 `Review`s), `BreadcrumbList`, `FAQPage` (7 Q&As).
  - Full Open Graph + Twitter Card meta tags with absolute image URLs.
  - `<link rel="canonical">`, `<link rel="alternate" hreflang="bg-BG">`, `<link rel="sitemap">`.
  - `robots.txt` (allows Googlebot/Bingbot/Twitter/Facebook/WhatsApp/Telegram/etc + sitemap).
  - `sitemap.xml` (7 URLs with priority/changefreq).
  - `manifest.webmanifest` (PWA manifest with maskable icons + shortcuts).
  - Theme-color, color-scheme, application-name, robots meta, googlebot meta.
- **Mobile-first responsive design:**
  - Hamburger menu replaces desktop nav below 720px.
  - Sticky bottom CTA respects iOS safe-area-inset-bottom.
  - Larger touch targets (≥44px) on mobile.
  - No horizontal overflow at any viewport size.
  - Bundle selector wraps to two rows on very narrow phones (<380px).
- **Bug-fixed cart/checkout logic:**
  - Body-scroll-lock tracking — closing one overlay no longer restores scroll while another overlay is still open.
  - ESC closes all overlays (cart drawer + checkout modal + mobile nav).
  - Sticky-CTA no-JS fallback — visible even if IntersectionObserver fails.
  - Modal focus management (auto-focus first field on open).
- **Accessibility:**
  - Skip link for screen readers.
  - `aria-modal`, `role="dialog"`, `aria-labelledby` on the checkout modal.
  - `role="tablist"` + `role="tab"` + `aria-selected` on the hero gallery.
  - `role="radiogroup"` + `role="radio"` + `aria-checked` on the bundle selector.
  - `role="status"` + `aria-live="polite"` on the toast.
  - `autocomplete` on all form fields (name/tel/address-level2/street-address).
  - `:focus-visible` outlines on all interactive elements.
  - `prefers-reduced-motion` support (disables animations + announcement bar scroll).
  - Print-friendly CSS.

## 📁 Files

| File | Purpose |
|------|---------|
| `index.html` | The full landing page (server-rendered HTML, ~1100 lines). |
| `styles.css` | The stylesheet (~2800 lines, mobile-first responsive). |
| `script.js` | The cart/checkout/gallery/bundle-selector logic (vanilla JS, no dependencies). |
| `assets/` | Product images (webp + jpg + png logo). |
| `functions/api/order.js` | Cloudflare Pages Function that receives orders and forwards them to Telegram. |
| `robots.txt` | Crawler directives + sitemap reference. |
| `sitemap.xml` | XML sitemap (7 URLs). |
| `manifest.webmanifest` | PWA manifest. |
| `_headers` | Cloudflare Pages headers (security + caching). |
| `_routes.json` | Cloudflare Pages routes (only `/api/*` runs through the Functions runtime). |
| `wrangler.toml` | Cloudflare Workers/Pages config (optional). |
| `README.md` | This file. |

## 🚀 Deploy on Cloudflare Pages

1. Push this folder to a Git repo (GitHub/GitLab/Bitbucket).
2. In Cloudflare Pages → Create project → Connect to the Git repo.
3. Build command: *(leave empty — it's already static)*
4. Output directory: `.` (the project root)
5. Set environment variables (Settings → Environment variables):
   - `BOT_TOKEN` — Telegram bot token from [@BotFather](https://t.me/BotFather)
   - `CHAT_ID` — your personal Telegram chat ID (numeric, from [@userinfobot](https://t.me/userinfobot))
6. Deploy. Your site will be live at `https://<your-project>.pages.dev`.
7. Update `https://genialys.pages.dev/` in `index.html`, `sitemap.xml`, `robots.txt`, and `functions/api/order.js` (`ALLOWED_ORIGINS`) to your real domain.

## 🧪 Local testing

Just open `index.html` in a browser, OR run a tiny local server:

```bash
# Python 3
python3 -m http.server 8000

# Bun
bunx serve .

# Node
npx serve .
```

Then visit `http://localhost:8000`.

> The order API (`/api/order`) only runs on Cloudflare Pages. Locally,
> submitting the checkout form will return a 404 — that's expected. To
> test the form logic, deploy to Cloudflare Pages with the env vars set.

## 🔒 Security notes

- The Cloudflare Function recomputes the order total from its own server-side catalog. Client-sent prices are ignored (only logged).
- The function validates Origin/Referer, method, content-type, payload size, and field lengths.
- The Telegram bot token is **never** exposed to the client — it lives only in Cloudflare environment variables.
- All customer input is escaped before being inserted into the Telegram message body (HTML-escaped).

## 🛒 Catalog (server-side source of truth)

| ID | Bundle | Units | Price |
|----|--------|-------|-------|
| `genialys-1` | 1 Серум | 1 × 30ml | €29.00 |
| `genialys-2` | 2 Серума | 2 × 30ml | €49.00 (−15%) |
| `genialys-3` | 3 Серума | 3 × 30ml | €69.00 (−21%) |

Keep `BUNDLES` in `script.js` in sync with `CATALOG` in `functions/api/order.js`.

## 📝 License

© 2026 Genialys. All rights reserved.
