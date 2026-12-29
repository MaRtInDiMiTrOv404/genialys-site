/**
 * Cloudflare Pages Function — POST /api/order
 * Validates the order, recomputes the total server-side, optionally stores
 * it (D1 `env.DB` or KV `env.ORDERS` if bound), then forwards it to Telegram.
 *
 * Required env vars (Cloudflare Pages → Settings → Environment variables):
 *   BOT_TOKEN, CHAT_ID          — Telegram bot (secrets, never in code/repo)
 * Optional:
 *   TURNSTILE_SECRET            — if set, a valid Turnstile token is required
 *   ALLOW_LOCALHOST = "1"       — preview/dev only; never set in production
 * Optional bindings:
 *   DB (D1) with table orders(ref TEXT PRIMARY KEY, created_at TEXT, total REAL, payload TEXT)
 *   ORDERS (KV) — orders stored under key `order:<ref>`
 */

const CATALOG = {
    'genialys-1': { name: 'Genialys Peptide Serum · 1 брой', units: 1, price: 29.00 },
    'genialys-2': { name: 'Genialys Peptide Serum · 2 броя', units: 2, price: 49.00 },
    'genialys-3': { name: 'Genialys Peptide Serum · 3 броя', units: 3, price: 69.00 },
};
const SHIPPING_COST = 0; // безплатна доставка за всички пакети
const COURIERS = {
    'econt': 'Еконт — до офис',
    'econt-address': 'Еконт — до адрес',
    'speedy': 'Спиди — до офис',
    'speedy-address': 'Спиди — до адрес',
};
const PAYMENTS = {
    'cod-cash': 'Наложен платеж — в брой',
    'cod-card': 'Наложен платеж — с карта',
};
const ALLOWED_ORIGINS = ['https://genialys.store', 'https://www.genialys.store'];
const MAX_PAYLOAD_BYTES = 8192;
const MAX_TOTAL_BOTTLES = 10;
const MIN_FORM_MS = 1200;          // по-бързо попълване = вероятно бот
const MAX_FORM_AGE_MS = 2 * 3600 * 1000;

function json(data, status = 200) {
    return new Response(JSON.stringify(data), {
        status,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    });
}
function fail(error, status = 400) { return json({ ok: false, error }, status); }

function isOriginAllowed(request, env) {
    const origin = request.headers.get('Origin') || '';
    if (!origin) return false; // Origin е задължителен
    if (ALLOWED_ORIGINS.includes(origin)) return true;
    if (env && env.ALLOW_LOCALHOST === '1' &&
        /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return true;
    return false;
}

function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function clean(str, maxLen) {
    if (str === null || str === undefined) return '';
    return String(str).trim().slice(0, maxLen);
}
function isValidPhone(phone) {
    const digits = phone.replace(/\D/g, '');
    return /^\+?[\d\s\-()]+$/.test(phone) && digits.length >= 9 && digits.length <= 15;
}
function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}
function makeRef() {
    const rand = crypto.getRandomValues(new Uint8Array(6));
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (const b of rand) code += alphabet[b % alphabet.length];
    return 'GEN-' + code;
}

function buildTelegramMessage(order) {
    const lines = [];
    lines.push('🔔 <b>Нова поръчка — Genialys</b>');
    lines.push(`📋 <b>Реф:</b> <code>${esc(order.ref)}</code>`);
    lines.push(`🕐 <b>Дата:</b> ${esc(new Date(order.placedAt).toLocaleString('bg-BG', { timeZone: 'Europe/Sofia' }))}`);
    lines.push('');
    lines.push('🛒 <b>Продукти:</b>');
    for (const item of order.items) {
        const p = CATALOG[item.id];
        const bottles = p.units * item.count;
        const label = item.count > 1 ? `${item.count} × ${p.name}` : p.name;
        lines.push(`   • ${esc(label)} — <b>€${(p.price * item.count).toFixed(2)}</b> <i>(${bottles} ${bottles === 1 ? 'серум' : 'серума'})</i>`);
    }
    lines.push('');
    lines.push(`📦 <b>Общо серуми:</b> ${order.totalBottles} бр.`);
    lines.push('🚚 <b>Доставка:</b> Безплатна');
    lines.push(`💰 <b>ОБЩО ЗА ПЛАЩАНЕ:</b> <b>€${order.total.toFixed(2)}</b>`);
    lines.push('');
    lines.push('👤 <b>Клиент:</b>');
    lines.push(`   <b>Име:</b> ${esc(order.customer.name)}`);
    lines.push(`   <b>Телефон:</b> ${esc(order.customer.phone)}`);
    if (order.customer.email) lines.push(`   <b>Имейл:</b> ${esc(order.customer.email)}`);
    lines.push(`   <b>Град:</b> ${esc(order.customer.city)}`);
    const addressLabel = order.customer.courier.endsWith('-address') ? 'Адрес' : 'Офис на куриера';
    lines.push(`   <b>${addressLabel}:</b> ${esc(order.customer.address)}`);
    lines.push(`   <b>Куриер:</b> ${esc(COURIERS[order.customer.courier])}`);
    lines.push(`   <b>Плащане:</b> ${esc(PAYMENTS[order.customer.payment])}`);
    if (order.customer.notes) lines.push(`   <b>Бележка:</b> <i>${esc(order.customer.notes)}</i>`);
    let message = lines.join('\n');
    if (message.length > 4000) message = message.slice(0, 3980) + '\n…<i>(отрязано)</i>';
    return message;
}

async function storeOrder(env, order) {
    // Устойчив запис, ако е вързан D1 (env.DB) или KV (env.ORDERS).
    // Без binding поръчката продължава към Telegram (виж README/доклада).
    const payload = JSON.stringify(order);
    if (env && env.DB && typeof env.DB.prepare === 'function') {
        await env.DB.prepare(
            'INSERT INTO orders (ref, created_at, total, payload) VALUES (?1, ?2, ?3, ?4)'
        ).bind(order.ref, order.placedAt, order.total, payload).run();
        return 'd1';
    }
    if (env && env.ORDERS && typeof env.ORDERS.put === 'function') {
        // Metadata само с анонимни полета — ползва се от /api/recent-orders,
        // за да не се четат целите поръчки с лични данни.
        await env.ORDERS.put('order:' + order.ref, payload, {
            metadata: {
                placedAt: order.placedAt,
                city: order.customer.city,
                bottles: order.totalBottles,
            },
        });
        return 'kv';
    }
    return null;
}

async function verifyTurnstile(env, token, ip) {
    const body = new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token || '' });
    if (ip) body.set('remoteip', ip);
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    try {
        const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
            method: 'POST', body, signal: ctrl.signal,
        });
        const data = await res.json().catch(() => ({}));
        return data.success === true;
    } finally { clearTimeout(t); }
}

async function sendToTelegram(botToken, chatId, text) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 10000);
    try {
        const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true }),
            signal: ctrl.signal,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) {
            const err = new Error('telegram_failed_' + res.status);
            err.telegramStatus = res.status;
            err.telegramDescription = String(data.description || '').slice(0, 120);
            throw err;
        }
        return data;
    } finally { clearTimeout(t); }
}

export async function onRequestPost({ request, env }) {
    if (!isOriginAllowed(request, env)) return fail('Невалиден източник на заявката.', 403);

    const ct = request.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return fail('Невалиден формат на заявката.', 415);

    const declared = parseInt(request.headers.get('content-length') || '0', 10);
    if (declared > MAX_PAYLOAD_BYTES) return fail('Заявката е твърде голяма.', 413);

    let raw;
    try { raw = await request.text(); } catch (_) { return fail('Невалидна заявка.'); }
    if (new TextEncoder().encode(raw).length > MAX_PAYLOAD_BYTES) {
        return fail('Заявката е твърде голяма.', 413);
    }
    let body;
    try { body = JSON.parse(raw); } catch (_) { return fail('Невалидна заявка.'); }
    if (!body || typeof body !== 'object') return fail('Невалидна заявка.');

    // Anti-spam: honeypot + време за попълване
    if (clean(body.website, 100)) return fail('Заявката не беше приета.');
    const formTs = Number(body.formTs) || 0;
    const age = Date.now() - formTs;
    if (!formTs || age < MIN_FORM_MS || age > MAX_FORM_AGE_MS) {
        return fail('Формата изтече или беше изпратена твърде бързо. Моля, опитайте отново.');
    }
    if (body.consent !== true) {
        return fail('Необходимо е съгласие с Общите условия и Политиката за поверителност.');
    }

    if (env && env.TURNSTILE_SECRET) {
        const ok = await verifyTurnstile(env, clean(body.turnstileToken, 2048),
            request.headers.get('CF-Connecting-IP') || '').catch(() => false);
        if (!ok) return fail('Проверката за сигурност не мина. Моля, опитайте отново.');
    }

    // Items: allowlist, без дубли, лимит на общия брой серуми
    const items = body.items;
    if (!Array.isArray(items) || items.length === 0) return fail('Количката е празна.');
    if (items.length > Object.keys(CATALOG).length) return fail('Невалидна количка.');
    const seen = new Set();
    const sanitizedItems = [];
    let total = 0, totalBottles = 0;
    for (const item of items) {
        const id = clean(item && item.id, 40);
        const count = item && item.count;
        if (!CATALOG[id]) return fail('Невалиден продукт в количката.');
        if (seen.has(id)) return fail('Невалидна количка.');
        seen.add(id);
        if (!Number.isInteger(count) || count < 1 || count > MAX_TOTAL_BOTTLES) {
            return fail('Невалидно количество в количката.');
        }
        totalBottles += CATALOG[id].units * count;
        if (totalBottles > MAX_TOTAL_BOTTLES) {
            return fail(`Максимум ${MAX_TOTAL_BOTTLES} серума в една поръчка. За по-голяма поръчка се обадете на 0876 966 886.`);
        }
        total += CATALOG[id].price * count;
        sanitizedItems.push({ id, count });
    }
    total = Math.round((total + SHIPPING_COST) * 100) / 100;

    const c = body.customer || {};
    const customer = {
        name: clean(c.name, 80),
        phone: clean(c.phone, 30),
        email: clean(c.email, 120),
        city: clean(c.city, 60),
        address: clean(c.address, 200),
        courier: clean(c.courier, 40),
        payment: clean(c.payment, 40),
        notes: clean(c.notes, 400),
    };
    if (customer.name.length < 2) return fail('Името е задължително.');
    if (!isValidPhone(customer.phone)) return fail('Невалиден телефонен номер.');
    if (customer.email && !isValidEmail(customer.email)) return fail('Невалиден имейл адрес.');
    if (customer.city.length < 2) return fail('Градът е задължителен.');
    if (!COURIERS[customer.courier]) return fail('Изберете куриер и начин на доставка.');
    if (customer.address.length < 5) {
        return fail(customer.courier.endsWith('-address')
            ? 'Адресът за доставка е задължителен.'
            : 'Посочете офиса на куриера.');
    }
    if (!PAYMENTS[customer.payment]) return fail('Изберете начин на плащане.');

    const order = {
        ref: makeRef(), // server-side референция
        items: sanitizedItems,
        totalBottles,
        total,
        shipping: SHIPPING_COST,
        customer,
        placedAt: new Date().toISOString(),
    };

    let stored = null;
    try { stored = await storeOrder(env, order); }
    catch (err) { console.error('order_store_failed', String(err && err.message || err)); }

    if (!env || !env.BOT_TOKEN || !env.CHAT_ID) {
        // Telegram не е конфигуриран: поръчката НЕ се отхвърля, ако е записана
        // устойчиво (KV/D1) — вижда се в CRM-а на /admin.
        console.error('order_api_not_configured');
        if (stored) {
            return json({ ok: true, ref: order.ref, total: order.total, stored: true, notified: false });
        }
        return fail('Поръчките временно не се приемат онлайн. Моля, обадете се на 0876 966 886.', 500);
    }

    try {
        const tg = await sendToTelegram(env.BOT_TOKEN, env.CHAT_ID, buildTelegramMessage(order));
        return json({ ok: true, ref: order.ref, total: order.total, stored: !!stored,
                      messageId: tg.result && tg.result.message_id });
    } catch (err) {
        console.error('order_telegram_failed', String(err && err.message || err));
        if (stored) {
            // Поръчката е записана устойчиво, дори Telegram да е недостъпен.
            return json({ ok: true, ref: order.ref, total: order.total, stored: true, notified: false,
                          notifyError: err.telegramStatus || null,
                          notifyDescription: err.telegramDescription || null });
        }
        return fail('Поръчката не можа да бъде изпратена. Моля, опитайте отново или се обадете на 0876 966 886.', 502);
    }
}

export async function onRequestGet() {
    return json({ ok: true, service: 'Genialys order API', methods: ['POST'], version: '2.0' });
}
export async function onRequest() {
    return fail('Методът не е позволен.', 405);
}
