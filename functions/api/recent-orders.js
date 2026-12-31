/**
 * Cloudflare Pages Function — GET /api/recent-orders
 *
 * Връща АНОНИМИЗИРАН списък с реални скорошни поръчки от KV (binding ORDERS,
 * ключове `order:<ref>`), за social-proof известията на сайта.
 *
 * Излизат САМО: град, общ брой серуми и време на поръчката.
 * Имена, телефони, адреси и имейли НИКОГА не се връщат.
 *
 * Отговор: { ok, orders: [{ city, bottles, placedAt }], ordersToday }
 *   - orders: максимум 10, САМО от текущия ден (Europe/Sofia, от 00:00),
 *     най-нови първи; стари поръчки от предишни дни НЕ се показват
 *   - ordersToday: реален брой поръчки за днес (Europe/Sofia)
 * Без KV binding или без поръчки — празен списък.
 */

const MAX_ORDERS = 10;
const MAX_KEYS = 1000; // предпазен лимит при четене от KV
// Промо наличност, зададена от собственика на 2026-12-28: 17 бройки.
// Намалява с бройките от реалните поръчки след този момент.
const PROMO_STOCK_START = 17;
const PROMO_STOCK_SINCE = Date.parse('2026-12-28T14:05:00Z');

function json(data, status = 200) {
    return new Response(JSON.stringify(data), {
        status,
        headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'public, max-age=60',
        },
    });
}

// Дата (YYYY-MM-DD) в Europe/Sofia за даден момент
function sofiaDate(date) {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Sofia', year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(date);
    const get = (t) => parts.find((p) => p.type === t).value;
    return `${get('year')}-${get('month')}-${get('day')}`;
}

function bottlesOf(order) {
    if (Number.isInteger(order.totalBottles) && order.totalBottles > 0) {
        return order.totalBottles;
    }
    if (Array.isArray(order.items)) {
        const units = { 'genialys-1': 1, 'genialys-2': 2, 'genialys-3': 3 };
        let n = 0;
        for (const item of order.items) {
            if (units[item.id] && Number.isInteger(item.count)) n += units[item.id] * item.count;
        }
        return n;
    }
    return 0;
}

// Извлича само анонимните полета; всичко останало се изхвърля тук.
function anonymize(order) {
    if (!order || typeof order !== 'object') return null;
    const placedAt = new Date(order.placedAt);
    if (isNaN(placedAt.getTime())) return null;
    const city = String((order.customer && order.customer.city) || '').trim().slice(0, 60);
    const bottles = bottlesOf(order);
    if (!city || bottles < 1) return null;
    return { city, bottles, placedAt: placedAt.toISOString(), ts: placedAt.getTime() };
}

export async function onRequestGet({ env }) {
    const empty = { ok: true, orders: [], ordersToday: 0, stockLeft: PROMO_STOCK_START };
    if (!env || !env.ORDERS || typeof env.ORDERS.list !== 'function') return json(empty);

    try {
        // Събира ключовете (с пагинация, до предпазния лимит)
        const keys = [];
        let cursor;
        do {
            const page = await env.ORDERS.list({ prefix: 'order:', limit: 1000, cursor });
            for (const k of page.keys || []) keys.push(k);
            cursor = page.list_complete ? undefined : page.cursor;
        } while (cursor && keys.length < MAX_KEYS);

        // Чете поръчките: от metadata, ако я има (нови записи), иначе цялата стойност
        const now = Date.now();
        const recent = [];
        const toFetch = [];
        for (const k of keys.slice(0, MAX_KEYS)) {
            const meta = k.metadata;
            if (meta && meta.placedAt && meta.city && meta.bottles) {
                const a = anonymize({
                    placedAt: meta.placedAt, totalBottles: meta.bottles,
                    customer: { city: meta.city },
                });
                if (a) recent.push(a);
            } else {
                toFetch.push(k.name);
            }
        }
        for (let i = 0; i < toFetch.length; i += 50) {
            const batch = toFetch.slice(i, i + 50);
            const values = await Promise.all(
                batch.map((name) => env.ORDERS.get(name, 'json').catch(() => null)));
            for (const v of values) {
                const a = anonymize(v);
                if (a) recent.push(a);
            }
        }

        // Само поръчки от текущия ден в Europe/Sofia — в полунощ списъкът
        // се нулира сам и стари поръчки не се показват публично.
        const today = sofiaDate(new Date(now));
        const inWindow = recent
            .filter((o) => o.ts <= now && sofiaDate(new Date(o.ts)) === today)
            .sort((a, b) => b.ts - a.ts);

        const ordersToday = inWindow.length;
        const soldSince = recent
            .filter((o) => o.ts > PROMO_STOCK_SINCE && o.ts <= now)
            .reduce((sum, o) => sum + o.bottles, 0);
        const stockLeft = Math.max(0, PROMO_STOCK_START - soldSince);

        return json({
            ok: true,
            orders: inWindow.slice(0, MAX_ORDERS)
                .map(({ city, bottles, placedAt }) => ({ city, bottles, placedAt })),
            ordersToday,
            stockLeft,
        });
    } catch (err) {
        console.error('recent_orders_failed', String(err && err.message || err));
        return json(empty);
    }
}

export async function onRequest() {
    return json({ ok: false, error: 'Методът не е позволен.' }, 405);
}
