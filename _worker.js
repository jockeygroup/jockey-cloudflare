// جوكي جروب — نسخة Cloudflare (ملف واحد _worker.js). الداتا كلها من نفس جوجل شيت و Apps Script.
// أدوات مشتركة لنسخة Cloudflare (Pages Functions) — نفس شغل ملفات api/*.js بتاعة Vercel بالظبط
// الداتا كلها لسه على جوجل (نفس الشيت ونفس Apps Script)، والنسخة دي بس طريق تاني للوصول ليها.
const GAS = 'https://script.google.com/macros/s/AKfycbwkLd5qQw5PXegelQRANzgR-SS_O6SYJoofiFrAZXeDw7eclZV5e3UV5hKhV62RZ4tNSg/exec';

const BOTS = /whatsapp|facebookexternalhit|facebot|meta-externalagent|twitterbot|telegrambot|slackbot|discordbot|linkedinbot|skypeuripreview|pinterest|googlebot|bingbot|applebot|embedly|vkshare|viber|snapchat|redditbot|bot|crawler|spider|preview/i;

function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function json(body, status, cache) {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status: status || 200,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cache || 'no-store' }
  });
}

// fetch لجوجل بمهلة
async function gasFetch(url, init, ms) {
  const ctl = new AbortController();
  const timer = setTimeout(function () { ctl.abort(); }, ms || 25000);
  try {
    return await fetch(url, Object.assign({ redirect: 'follow', signal: ctl.signal }, init || {}));
  } finally { clearTimeout(timer); }
}

async function gasPost(payload, ms) {
  const r = await gasFetch(GAS, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload) }, ms);
  return r.text();
}

async function readJson(request, max) {
  try {
    const t = await request.text();
    if (t.length > (max || 6000)) return {};
    return JSON.parse(t || '{}');
  } catch (e) { return {}; }
}

/* كاش على Cloudflare بنفس فكرة s-maxage + stale-while-revalidate بتاعة Vercel:
   - لو النسخة المتخزنة أحدث من ttl ثانية: بترجع على طول.
   - لو أقدم: بترجع على طول برضه، وبتتجدد من ورا (waitUntil) من غير ما الزائر يستنى.
   - لو مفيش نسخة: بنجيب من جوجل ونخزن.
   (الكاش بيشتغل على الدومين الخاص؛ على pages.dev ممكن مايتخزنش، فبيجيب من جوجل كل مرة وده سليم برضه) */
async function cached(context, key, ttl, loader, cacheHeader) {
  const cache = (typeof caches !== 'undefined' && caches.default) ? caches.default : null;
  const ckey = new Request('https://jg-cache.internal/' + encodeURIComponent(key));
  async function refresh() {
    const out = await loader();   // { ok, body, type }
    if (out && out.ok && cache) {
      const resp = new Response(out.body, { headers: {
        'Content-Type': out.type || 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=604800',
        'X-JG-Fetched': String(Date.now())
      } });
      try { await cache.put(ckey, resp); } catch (e) {}
    }
    return out;
  }
  let hit = null;
  if (cache) { try { hit = await cache.match(ckey); } catch (e) { hit = null; } }
  if (hit) {
    const age = (Date.now() - Number(hit.headers.get('X-JG-Fetched') || 0)) / 1000;
    if (age > ttl) {
      try { context.waitUntil(refresh().catch(function () {})); } catch (e) {}
    }
    return new Response(await hit.text(), { status: 200, headers: {
      'Content-Type': hit.headers.get('Content-Type') || 'application/json; charset=utf-8',
      'Cache-Control': cacheHeader || 'public, max-age=0'
    } });
  }
  const out = await refresh();
  if (out && out.ok) return new Response(out.body, { status: 200, headers: { 'Content-Type': out.type || 'application/json; charset=utf-8', 'Cache-Control': cacheHeader || 'public, max-age=0' } });
  return null;
}

// تحميل JSON من جوجل والتأكد إنه سليم
function jsonLoader(url, check, ms) {
  return async function () {
    try {
      const r = await gasFetch(url, null, ms);
      const body = await r.text();
      const j = JSON.parse(body);
      return { ok: !!check(j), body: body };
    } catch (e) { return { ok: false }; }
  };
}

/* صفحة المعاينة لواتساب (لينكات الموديل والحجز) — نفس api/m.js */
async function sharePage(context, id, isBook) {
  const request = context.request;
  const site = new URL(request.url).origin;
  id = String(id || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 30);
  const dest = isBook ? '/book/?id=' : '/?model=';
  const ua = request.headers.get('user-agent') || '';
  if (id && ua && !BOTS.test(ua)) {
    return new Response('', { status: 302, headers: { 'Location': dest + encodeURIComponent(id), 'Cache-Control': 'private, no-store' } });
  }
  let title = 'جوكي جروب لليونيفورم | Jockey Group Uniform';
  let desc = isBook ? 'اختار المقاس واحجز في دقيقة، والتأكيد والدفع على الواتساب.' : 'يونيفورم مكانك عندنا. شوف الموديل في صالة العرض واطلب عرض سعر.';
  let img = site + '/images/og-image.jpg';
  let found = false;
  if (id) {
    try {
      const r = await gasFetch(GAS + '?page=share&id=' + encodeURIComponent(id), null, 9000);
      const j = await r.json();
      if (j && j.status === 'success') {
        found = true;
        title = isBook ? '📋 احجز: ' + (j.name || id) + ' | جوكي جروب' : (j.name || id) + ' | جوكي جروب لليونيفورم';
        if (j.desc && !isBook) desc = j.desc;
        if (j.img) img = j.img;
      }
    } catch (e) {}
  }
  const target = id ? dest + encodeURIComponent(id) : (isBook ? '/book/' : '/');
  const pageUrl = site + (isBook ? '/b/' : '/m/') + encodeURIComponent(id);
  const html = '<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>' + esc(title) + '</title>' +
    '<meta name="description" content="' + esc(desc) + '">' +
    '<meta property="og:type" content="product">' +
    '<meta property="og:site_name" content="Jockey Group Uniform">' +
    '<meta property="og:url" content="' + esc(pageUrl) + '">' +
    '<meta property="og:title" content="' + esc(title) + '">' +
    '<meta property="og:description" content="' + esc(desc) + '">' +
    '<meta property="og:image" content="' + esc(img) + '">' +
    '<meta property="og:image:secure_url" content="' + esc(img) + '">' +
    '<meta property="og:image:width" content="1200">' +
    '<meta property="og:image:height" content="630">' +
    '<meta name="twitter:card" content="summary_large_image">' +
    '<meta name="twitter:image" content="' + esc(img) + '">' +
    '<meta name="robots" content="noindex">' +
    '<meta http-equiv="refresh" content="0; url=' + esc(target) + '">' +
    '<script>location.replace(' + JSON.stringify(target) + ');</script>' +
    '</head><body style="background:#0d1724;color:#f5f2eb;font-family:sans-serif;text-align:center;padding-top:40vh;">' +
    '<a href="' + esc(target) + '" style="color:#e6c068;">' + (isBook ? 'افتح صفحة الحجز' : 'افتح الموديل في صالة العرض') + '</a></body></html>';
  return new Response(html, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': found ? 'public, max-age=600' : 'public, max-age=60' } });
}

/* لينك المختارات — نفس api/p.js */
async function picksPage(context, idsRaw, toRaw) {
  const request = context.request;
  const site = new URL(request.url).origin;
  const ids = String(idsRaw || '').split(/[.,\s]+/).map(function (x) { return x.replace(/[^A-Za-z0-9_-]/g, ''); })
    .filter(function (x) { return x.length >= 2 && x.length <= 30; }).slice(0, 30);
  const to = String(toRaw || '').replace(/[<>"]/g, '').trim().slice(0, 60);
  const target = ids.length ? '/?pick=' + ids.join('.') + (to ? '&to=' + encodeURIComponent(to) : '') : '/';
  const ua = request.headers.get('user-agent') || '';
  if (ua && !BOTS.test(ua)) return new Response('', { status: 302, headers: { 'Location': target, 'Cache-Control': 'private, no-store' } });
  const title = (to ? 'مختارات لـ ' + to : 'موديلات مختارة لك') + ' | جوكي جروب لليونيفورم';
  const desc = ids.length + ' موديل اخترناهم لك من صالة عرض جوكي جروب. افتح اللينك وشوفهم على الشماعة.';
  let img = site + '/images/og-image.jpg';
  if (ids.length) {
    try {
      const r = await gasFetch(GAS + '?page=share&id=' + encodeURIComponent(ids[0]), null, 9000);
      const j = await r.json();
      if (j && j.status === 'success' && j.img) img = j.img;
    } catch (e) {}
  }
  const html = '<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>' + esc(title) + '</title>' +
    '<meta name="description" content="' + esc(desc) + '">' +
    '<meta property="og:type" content="website">' +
    '<meta property="og:site_name" content="Jockey Group Uniform">' +
    '<meta property="og:title" content="' + esc(title) + '">' +
    '<meta property="og:description" content="' + esc(desc) + '">' +
    '<meta property="og:image" content="' + esc(img) + '">' +
    '<meta property="og:image:secure_url" content="' + esc(img) + '">' +
    '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">' +
    '<meta name="twitter:card" content="summary_large_image">' +
    '<meta name="robots" content="noindex">' +
    '<meta http-equiv="refresh" content="0; url=' + esc(target) + '">' +
    '<script>location.replace(' + JSON.stringify(target) + ');</script>' +
    '</head><body style="background:#0d1724;color:#f5f2eb;font-family:sans-serif;text-align:center;padding-top:40vh;">' +
    '<a href="' + esc(target) + '" style="color:#e6c068;">افتح المختارات في صالة العرض</a></body></html>';
  return new Response(html, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=600' } });
}

/* الحجوزات: قايمة الأصناف (GET) — نفس listBookings في api/book.js */
async function listBookings(context) {
  const r = await cached(context, 'bookings', 600, jsonLoader(GAS + '?page=bookings', function (j) { return j && j.status === 'success' && Array.isArray(j.items); }));
  return r || json({ status: 'error' }, 502);
}

// تسجيل سؤال واتساب على موديل — نفس api/ask.js
async function api_ask({ request }) {
  const q = new URL(request.url).searchParams;
  const id = String(q.get('id') || '').trim();
  if (/^[A-Za-z0-9_-]{2,30}$/.test(id)) {
    try {
      await gasFetch(GAS + '?page=ask&id=' + encodeURIComponent(id) + '&q=' + encodeURIComponent(String(q.get('q') || '').slice(0, 40)) +
        '&s=' + encodeURIComponent(String(q.get('s') || '').slice(0, 20)), null, 15000);
    } catch (e) {}
  }
  return json('{"status":"success"}');
}

// الحجوزات — نفس api/book.js
//  GET  /api/book (و /api/bookings) ← الأصناف المفتوحة للحجز (متخزنة 10 دقايق)
//  POST /api/book ← حجز جديد بيتسجل في جوجل — مابيتخزنش أبداً
async function api_book(context) {
  const request = context.request;
  if (request.method === 'GET' || request.method === 'HEAD') return listBookings(context);
  if (request.method !== 'POST') return json('{"status":"error"}', 405);
  const b = await readJson(request, 6000);
  // حماية من البرامج الآلية: خانة مخفية، أو فورم اتملى في أقل من 3 ثواني
  if (String(b.hp || '').trim() || (Number(b.t) > 0 && Number(b.t) < 3000)) {
    return json({ status: 'error', message: 'حصلت مشكلة في الحجز. كلّمنا على واتساب ونحجزلك على طول.' });
  }
  const lines = (Array.isArray(b.lines) ? b.lines : []).slice(0, 30).map(function (l) {
    return { size: String((l && l.size) || '').slice(0, 20), qty: Math.max(0, Math.min(50, Math.floor(Number(l && l.qty) || 0))) };
  });
  const payload = {
    action: 'book',
    id: String(b.id || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 30),
    name: String(b.name || '').slice(0, 80),
    phone: String(b.phone || '').slice(0, 25),
    note: String(b.note || '').slice(0, 200),
    lines: lines
  };
  try {
    const j = JSON.parse(await gasPost(payload, 25000));
    return json(j);
  } catch (e) {
    return json({ status: 'error', message: 'تعذر الاتصال، حاول تاني بعد شوية.' });
  }
}

// /api/bookings = قايمة الحجوزات المفتوحة (زي rewrite بتاع vercel.json)
async function api_bookings(context) {
  if (context.request.method !== 'GET' && context.request.method !== 'HEAD') return json('{"status":"error"}', 405);
  return listBookings(context);
}

// كتالوج صالة العرض — متخزن دقيقة (نفس api/catalog.js)
async function api_catalog(context) {
  const r = await cached(context, 'catalog', 60, jsonLoader(GAS + '?page=catalog', function (j) {
    return j && j.status === 'success' && Array.isArray(j.racks) && Array.isArray(j.models);
  }));
  return r || json({ status: 'error' }, 502);
}

// دخول العملاء (الكود + الموبايل) — مابيتخزنش (نفس api/client.js)
async function api_client({ request }) {
  if (request.method !== 'POST') return json('{"status":"error"}', 405);
  const b = await readJson(request, 4000);
  const clientId = String(b.clientId || '').trim().slice(0, 40);
  const phone = String(b.phone || '').trim().slice(0, 30);
  if (!clientId || !phone) return json({ status: 'error', message: 'يرجى كتابة كود العميل ورقم الموبايل.' });
  try {
    return json(JSON.parse(await gasPost({ action: 'clientLogin', clientId: clientId, phone: phone }, 25000)));
  } catch (e) {
    return json({ status: 'error', message: 'تعذر الاتصال، حاول تاني بعد شوية.' });
  }
}

// بيانات الصفحة الرئيسية — متخزنة 5 دقايق (نفس api/home.js)
async function api_home(context) {
  const r = await cached(context, 'home', 300, jsonLoader(GAS + '?page=api', function (j) { return j && j.status === 'success'; }));
  return r || json({ status: 'error' }, 502);
}

// موقع دخول الأدمن من loc.html — نفس api/loc.js
async function api_loc({ request }) {
  if (request.method !== 'POST') return json('{"status":"error"}', 405);
  const b = await readJson(request, 2000);
  const nonce = String(b.nonce || ''), loc = String(b.loc || '');
  if (!/^[a-f0-9]{24,64}$/.test(nonce) || !/^-?\d+(\.\d+)?,-?\d+(\.\d+)?(,\d+)?$/.test(loc)) return json('{"status":"error"}', 400);
  try { return json(await gasPost({ action: 'saveLoc', nonce: nonce, loc: loc }, 20000)); }
  catch (e) { return json('{"status":"error"}'); }
}

// موديل واحد بلينك المشاركة — متخزن دقيقتين (نفس api/model.js)
async function api_model(context) {
  const id = String(new URL(context.request.url).searchParams.get('id') || '').trim();
  if (!/^[A-Za-z0-9_-]{2,30}$/.test(id)) return json('{"status":"error"}', 400);
  const r = await cached(context, 'model_' + id, 120, jsonLoader(GAS + '?page=model&id=' + encodeURIComponent(id), function (j) { return j && j.status === 'success'; }, 20000));
  return r || json('{"status":"error"}', 404);
}

// عدّاد مشاهدات الموديل — نفس api/view.js
async function api_view({ request }) {
  const id = String(new URL(request.url).searchParams.get('id') || '').trim();
  if (/^[A-Za-z0-9_-]{2,30}$/.test(id)) {
    try { await gasFetch(GAS + '?page=view&id=' + encodeURIComponent(id), null, 15000); } catch (e) {}
  }
  return json('{"status":"success"}');
}

// /api/m?id=..&kind=book — نفس api/m.js
async function api_m(context) {
  const q = new URL(context.request.url).searchParams;
  return sharePage(context, q.get('id'), q.get('kind') === 'book');
}

// /api/p?ids=..&to=.. — نفس api/p.js
async function api_p(context) {
  const q = new URL(context.request.url).searchParams;
  return picksPage(context, q.get('ids'), q.get('to'));
}

// /llms.txt — ملخص الشركة لبرامج الذكاء الاصطناعي (نفس api/llms.js)
const FALLBACK = [
  '# جوكي جروب لليونيفورم (Jockey Group Uniform)', '',
  '> شركة مصرية متخصصة في تصميم وتصنيع وتوريد الزي الموحد (اليونيفورم) للمطاعم والمستشفيات والمصانع والشركات والمدارس والفعاليات، وتوريدات المناقصات. المقر في بورسعيد، والتوريد لكل محافظات مصر.', '',
  '- الموقع وصالة العرض: https://jockey-group.vercel.app/',
  '- واتساب: https://wa.me/201276789476',
  '- تليفون: 066 3223333',
  '- العنوان: 73 تقاطع شارع سعد زغلول ومختار سعيد، برج الحرية، بورسعيد، مصر'
].join('\n');
async function llmsTxt(context) {
  const r = await cached(context, 'llms', 3600, async function () {
    try {
      const resp = await gasFetch(GAS + '?page=llms', null, 25000);
      const t = String(resp.ok ? await resp.text() : '').replace(/^\uFEFF/, '').trim();
      return { ok: t.indexOf('# ') === 0, body: t, type: 'text/plain; charset=utf-8' };
    } catch (e) { return { ok: false }; }
  });
  return r || new Response(FALLBACK, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=60' } });
}

// ===== الموجّه: نفس vercel.json =====
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const context = { request, env, params: {}, waitUntil: (p) => ctx.waitUntil(p) };
    try {
      let m;
      if (path === '/llms.txt') return await llmsTxt(context);
      if ((m = path.match(/^\/m\/([^\/]+)$/))) return await sharePage(context, decodeURIComponent(m[1]), false);
      if ((m = path.match(/^\/b\/([^\/]+)$/))) return await sharePage(context, decodeURIComponent(m[1]), true);
      if ((m = path.match(/^\/p\/([^\/]+)$/))) return await picksPage(context, decodeURIComponent(m[1]), url.searchParams.get('to'));
      if ((m = path.match(/^\/api\/([a-z]+)$/)) && API[m[1]]) return await API[m[1]](context);
      if (path.startsWith('/api/')) return json('{"status":"error"}', 404);
    } catch (e) {
      if (path.startsWith('/api/')) return json({ status: 'error', message: 'تعذر الاتصال، حاول تاني بعد شوية.' }, 502);
    }
    return env.ASSETS.fetch(request);
  }
};
const API = { ask: api_ask, book: api_book, bookings: api_bookings, catalog: api_catalog, client: api_client, home: api_home, loc: api_loc, model: api_model, view: api_view, m: api_m, p: api_p };
