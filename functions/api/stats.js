// CRM dashboard data. Protected by ADMIN_TOKEN (Bearer header).
export async function onRequestGet({ request, env }) {
  const auth = request.headers.get('Authorization') || '';
  if (!env.ADMIN_TOKEN || auth !== `Bearer ${env.ADMIN_TOKEN}`) {
    return Response.json({ error: 'unauthorized' }, { status: 401 });
  }
  if (!env.ORDERS) return Response.json({ error: 'no storage' }, { status: 500 });

  const now = Date.now();
  const weekAgo = now - 7 * 24 * 3600 * 1000;

  // Начало на текущия ден в Europe/Sofia (00:00 София) като UTC timestamp.
  // Дневните показатели се нулират автоматично в полунощ София.
  function sofiaParts(ts) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Sofia', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date(ts));
    const get = (t) => Number(parts.find((p) => p.type === t).value);
    return { y: get('year'), m: get('month'), d: get('day'), h: get('hour'), min: get('minute'), s: get('second') };
  }
  function sofiaOffsetMs(ts) {
    const p = sofiaParts(ts);
    return Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s) - Math.floor(ts / 1000) * 1000;
  }
  const sp = sofiaParts(now);
  const dayGuess = Date.UTC(sp.y, sp.m - 1, sp.d);
  let dayStart = dayGuess - sofiaOffsetMs(dayGuess);
  dayStart = dayGuess - sofiaOffsetMs(dayStart); // уточняване около DST преход
  const todayDate = `${sp.y}-${String(sp.m).padStart(2, '0')}-${String(sp.d).padStart(2, '0')}`;
  const sofiaHour = (ts) => sofiaParts(ts).h;

  async function listAll(prefix, limit = 1000) {
    const out = [];
    let cursor;
    do {
      const page = await env.ORDERS.list({ prefix, limit: Math.min(limit - out.length, 1000), cursor });
      out.push(...page.keys.map((k) => k.name));
      cursor = page.list_complete ? null : page.cursor;
    } while (cursor && out.length < limit);
    return out;
  }

  const [evtKeys, sessKeys, orderKeys] = await Promise.all([
    listAll('evt:'), listAll('sess:', 200), listAll('order:', 200),
  ]);

  const recentEvtKeys = evtKeys.filter((k) => Number(k.split(':')[1]) >= weekAgo).slice(-1000);
  const events = (await Promise.all(recentEvtKeys.map((k) => env.ORDERS.get(k, 'json')))).filter(Boolean);
  const sessions = (await Promise.all(sessKeys.map((k) => env.ORDERS.get(k, 'json')))).filter(Boolean);
  const orders = (await Promise.all(orderKeys.slice(-50).map((k) => env.ORDERS.get(k, 'json'))))
    .filter(Boolean)
    .sort((a, b) => (b.placedAt || '').localeCompare(a.placedAt || ''));

  const count = (list, fn) => list.filter(fn).length;
  const today = events.filter((e) => e.ts >= dayStart && e.ts <= now);
  const ordersToday = orders.filter((o) => {
    const ts = Date.parse(o.placedAt || '');
    return !isNaN(ts) && ts >= dayStart && ts <= now;
  });
  const uniq = (list) => new Set(list.map((e) => e.sid).filter(Boolean)).size;
  const group = (list, key) => {
    const m = {};
    for (const e of list) { const k = e[key] || '—'; m[k] = (m[k] || 0) + 1; }
    return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 10);
  };
  const sourceOf = (e) => e.ad === 'facebook' ? 'Facebook реклама'
    : e.ad === 'google' ? 'Google реклама'
    : e.ad === 'tiktok' ? 'TikTok реклама'
    : e.source ? e.source
    : e.ref ? (() => { try { return new URL(e.ref).hostname.replace('www.', ''); } catch { return 'друг сайт'; } })()
    : 'Директно / без източник';

  return Response.json({
    now,
    live: sessions.filter((s) => now - s.ts < 5 * 60 * 1000),
    today: {
      visitors: uniq(today),
      pageviews: count(today, (e) => e.type === 'pageview'),
      viewItem: count(today, (e) => e.type === 'view_item'),
      addToCart: count(today, (e) => e.type === 'add_to_cart'),
      addToCartPeople: uniq(today.filter((e) => e.type === 'add_to_cart')),
      beginCheckout: count(today, (e) => e.type === 'begin_checkout'),
      purchase: count(today, (e) => e.type === 'purchase'),
    },
    week: {
      visitors: uniq(events),
      pageviews: count(events, (e) => e.type === 'pageview'),
      addToCart: count(events, (e) => e.type === 'add_to_cart'),
      beginCheckout: count(events, (e) => e.type === 'begin_checkout'),
      purchase: count(events, (e) => e.type === 'purchase'),
    },
    sources: group(today.filter((e) => e.type === 'pageview').map((e) => ({ s: sourceOf(e) })), 's'),
    campaigns: group(today.filter((e) => e.campaign), 'campaign'),
    countries: group(today.filter((e) => e.type === 'pageview'), 'country'),
    countriesWeek: group(events.filter((e) => e.type === 'pageview'), 'country'),
    hourly: Array.from({length:24},(_,h)=>count(today,e=>e.type==='pageview'&&sofiaHour(e.ts)===h)),
    cities: group(today.filter((e) => e.type === 'pageview' && e.city), 'city'),
    devices: group(today.filter((e) => e.type === 'pageview'), 'device'),
    pages: group(today.filter((e) => e.type === 'pageview'), 'page'),
    // „Последни действия на живо“ — само последните 24 часа назад от сега.
    recent: events
      .filter((e) => e.ts >= now - 24 * 3600 * 1000 && e.ts <= now)
      .sort((a, b) => b.ts - a.ts)
      .slice(0, 40)
      .map((e) => ({ ...e, sourceLabel: sourceOf(e) })),
    // Главният изглед в CRM е само днешните поръчки; историята остава в ordersAll.
    date: todayDate,
    orders: ordersToday.slice(0, 30),
    ordersTodayCount: ordersToday.length,
    ordersAll: orders.slice(0, 30),
  }, { headers: { 'Cache-Control': 'no-store' } });
}
