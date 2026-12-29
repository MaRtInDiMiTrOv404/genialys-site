// Anonymous, cookieless analytics events for the Genialys CRM dashboard.
// No IP address and no personal data are stored: only a random per-tab
// session id, page, referrer/UTM source, device type and Cloudflare's
// country/city for the request.
const TYPES = ['pageview', 'view_item', 'add_to_cart', 'begin_checkout', 'purchase', 'heartbeat'];
const clip = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');

export async function onRequestPost({ request, env }) {
  const origin = request.headers.get('Origin') || '';
  if (!/^https:\/\/(www\.)?genialys\.store$/.test(origin)) {
    return new Response('Forbidden', { status: 403 });
  }
  let data;
  try { data = await request.json(); } catch { return new Response('Bad request', { status: 400 }); }
  if (!TYPES.includes(data.type) || !env.ORDERS) return new Response('ok');

  const cf = request.cf || {};
  const ua = request.headers.get('User-Agent') || '';
  const now = Date.now();
  const evt = {
    type: data.type,
    ts: now,
    sid: clip(data.sid, 40),
    page: clip(data.page, 120) || '/',
    ref: clip(data.ref, 200),
    source: clip(data.source, 80),
    medium: clip(data.medium, 80),
    campaign: clip(data.campaign, 120),
    ad: clip(data.ad, 40), // 'facebook' | 'google' | 'tiktok' | ''
    value: typeof data.value === 'number' ? Math.min(data.value, 10000) : null,
    bundle: clip(data.bundle, 60),
    country: cf.country || '',
    city: cf.city || '',
    region: cf.region || '',
    device: /Mobile|Android|iPhone/i.test(ua) ? 'Телефон' : /iPad|Tablet/i.test(ua) ? 'Таблет' : 'Компютър',
  };

  const writes = [];
  if (evt.type !== 'heartbeat') {
    writes.push(env.ORDERS.put(
      `evt:${now}:${Math.random().toString(36).slice(2, 8)}`,
      JSON.stringify(evt),
      { expirationTtl: 60 * 60 * 24 * 30 },
    ));
  }
  if (evt.sid) {
    writes.push(env.ORDERS.put(`sess:${evt.sid}`, JSON.stringify({
      ts: now, page: evt.page, source: evt.source, ad: evt.ad,
      country: evt.country, city: evt.city, device: evt.device,
      last: evt.type === 'heartbeat' ? 'разглежда' : evt.type,
    }), { expirationTtl: 600 }));
  }
  await Promise.all(writes).catch(() => {});
  return new Response('ok', { headers: { 'Cache-Control': 'no-store' } });
}
