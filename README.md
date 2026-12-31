# Genialys — онлайн магазин / e-commerce store

**▶ Live: https://genialys.store**

Реален онлайн магазин за козметичен продукт (Genialys Peptide Serum), работещ на живо с реални поръчки и наложен платеж.

## Какво включва
- Продуктова страница с пакети (1/2/3 броя), количка и checkout форма с валидация
- Поръчки през Cloudflare Pages Functions (`functions/api/order.js`), запис в Cloudflare KV
- Известия за всяка поръчка в Telegram (бот)
- Админ CRM табло (`/admin`): посетители на живо, фуния до поръчка, източници/кампании (UTM), държави на карта, списък с поръчки — анонимно следене без бисквитки и IP адреси
- SEO: canonical, Open Graph, JSON-LD Product schema, sitemap, блог статии
- Сигурност: CSP/HSTS headers, rate limiting и WAF правила в Cloudflare, honeypot и сървърна валидация на поръчките, cookie consent (GTM само след съгласие)
- Правни страници: условия, поверителност, бисквитки

## Технологии
HTML · CSS · Vanilla JavaScript · Cloudflare Pages + Pages Functions · Cloudflare KV · Telegram Bot API · Google Tag Manager

## Пускане локално
Статичен сайт без build стъпка: `python3 -m http.server` в папката и отвори http://localhost:8000
(поръчките и CRM-ът изискват Cloudflare Pages Functions и KV binding `ORDERS`.)
