// Mand Restoration Photograph Database — Cloudflare Worker backend.
// Serves the app with live data from D1, photos from R2, and an
// owner-key-protected upload/delete API.
import { buildStatusDoc, Packer } from './report.js';

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const p = url.pathname;
    try {
      if (req.method === 'GET' && (p === '/' || p === '/index.html')) return page(env, url.searchParams.get('job'), req);
      if (req.method === 'GET' && p.startsWith('/img/')) return img(env, decodeURIComponent(p.slice(5)), req);
      if (req.method === 'POST' && p === '/api/unlock') return unlock(req, env);
      if (req.method === 'GET' && p === '/export') return exportDoc(req, env, url);
      if (req.method === 'GET' && p === '/owner') return gatePage({ id: '', name: 'Owner sign-in' }, false, true);
      if (req.method === 'POST' && p === '/api/photos') return upload(req, env);
      if (req.method === 'POST' && p === '/api/day') return upsertDay(req, env);
      if (req.method === 'POST' && p === '/api/day-notes') return dayNotes(req, env);
      if (req.method === 'POST' && p === '/api/photo-notes') return photoNotes(req, env);
      if (req.method === 'DELETE' && p.startsWith('/api/photos/')) return remove(req, env, decodeURIComponent(p.split('/').pop()));
      if (p === '/api/health') return json({ ok: true });
      return new Response('Not found', { status: 404 });
    } catch (e) {
      return json({ error: String(e && e.message || e) }, 500);
    }
  },
};

const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json' } });

// ---- per-job view passcodes ----
async function sha(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const cookieVal = (req, name) => {
  const m = (req.headers.get('cookie') || '').match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'));
  return m ? m[1] : null;
};
async function viewAllowed(req, job) {
  if (!job || !job.view_key) return true;
  return cookieVal(req, 'vk_' + job.id) === await sha(job.id + ':' + job.view_key);
}
// owner: master password (the UPLOAD_KEY) entered once -> vko cookie -> every job, full data
async function isOwnerReq(req, env) {
  if (!env.UPLOAD_KEY) return false;
  return cookieVal(req, 'vko') === await sha('owner:' + env.UPLOAD_KEY);
}
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
function gatePage(job, err, ownerMode) {
  return new Response(`<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Mand Restoration — Private Job</title><style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;
  background:#F3F1EC;color:#211F1B;font:15px/1.5 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif}
.card{background:#fff;border:1px solid #DDD9D0;border-radius:12px;padding:32px 28px;max-width:380px;width:calc(100% - 48px);
  border-top:4px solid #D96B1F}
h1{font-size:18px;margin:0 0 4px} h1 span{color:#A44F12}
p{margin:8px 0 16px;color:#6B675E;font-size:13.5px}
input{width:100%;box-sizing:border-box;padding:10px 12px;font:600 16px ui-monospace,Menlo,monospace;
  border:1px solid #CBC7BD;border-radius:8px;margin-bottom:10px}
button{width:100%;padding:10px;background:#D96B1F;color:#fff;border:0;border-radius:8px;
  font:700 14px -apple-system,sans-serif;cursor:pointer}
.err{color:#B3423A;font-size:13px;margin:0 0 10px}
a{color:#A44F12;font-size:12.5px}</style></head><body>
<div class="card">
<h1>MAND <span>RESTORATION</span></h1>
${ownerMode
  ? `<p><b>Owner sign-in</b> — enter the owner master password for full access to every job, including costs and change orders.</p>`
  : `<p><b>${esc(job.name)}</b> — this job’s photo log is private. Enter the passcode from Mand Restoration to view it.</p>`}
${err ? '<p class="err">That passcode wasn’t right — please try again.</p>' : ''}
<form method="POST" action="/api/unlock"
  onsubmit="try{sessionStorage.setItem('mand_pending_key',this.code.value)}catch(e){}">
<input type="hidden" name="job" value="${esc(job.id)}">
<input name="code" type="password" placeholder="${ownerMode ? 'Owner password' : 'Passcode'}" autofocus autocomplete="off">
<button type="submit">${ownerMode ? 'Sign in as owner' : 'View job'}</button>
</form>
<p style="margin-top:14px">${ownerMode ? '<a href="/">Back to the site</a>' : '<a href="/?job=herron">See a sample project instead</a> · <a href="/owner">Owner sign-in</a>'}</p>
</div></body></html>`, { status: err ? 401 : 200, headers: { 'content-type': 'text/html;charset=utf-8', 'cache-control': 'no-store' } });
}
async function unlock(req, env) {
  const form = await req.formData();
  const jobId = String(form.get('job') || ''), code = String(form.get('code') || '').trim();
  // the owner master password opens any job with full data
  if (env.UPLOAD_KEY && code === env.UPLOAD_KEY) {
    const tok = await sha('owner:' + env.UPLOAD_KEY);
    return new Response(null, { status: 302, headers: {
      location: jobId ? '/?job=' + encodeURIComponent(jobId) : '/',
      'set-cookie': `vko=${tok}; Path=/; Max-Age=7776000; HttpOnly; Secure; SameSite=Lax`,
    } });
  }
  if (!jobId) return gatePage({ id: '', name: 'Owner sign-in' }, true, true);
  const job = await env.DB.prepare('SELECT id,name,view_key FROM jobs WHERE id=?').bind(jobId).first();
  if (!job) return json({ error: 'unknown job' }, 404);
  if (!job.view_key || code !== job.view_key) return gatePage(job, true);
  const tok = await sha(job.id + ':' + job.view_key);
  return new Response(null, { status: 302, headers: {
    location: '/?job=' + encodeURIComponent(job.id),
    'set-cookie': `vk_${job.id}=${tok}; Path=/; Max-Age=7776000; HttpOnly; Secure; SameSite=Lax`,
  } });
}
const authed = (req, env) => env.UPLOAD_KEY && (req.headers.get('authorization') || '') === 'Bearer ' + env.UPLOAD_KEY;
const safeTags = (s) => { try { const t = JSON.parse(s); return Array.isArray(t) ? JSON.stringify(t.slice(0, 10).map(x => String(x).slice(0, 30))) : '[]'; } catch { return '[]'; } };
const parseArr = (s) => { try { const a = JSON.parse(s); return Array.isArray(a) ? a : []; } catch { return []; } };
const sanitizeMats = (m) => JSON.stringify(
  (Array.isArray(m) ? m : []).slice(0, 20)
    .map(x => ({ n: String(x && x.n || '').slice(0, 80), q: String(x && x.q || '').slice(0, 40) }))
    .filter(x => x.n));
const sanitizeCustomTags = (t) => JSON.stringify(
  (Array.isArray(t) ? t : []).slice(0, 10).map(x => String(x).toLowerCase().slice(0, 30)).filter(Boolean));

async function page(env, jobParam, req) {
  const jobs = (await env.DB.prepare('SELECT id,name,address,view_key FROM jobs ORDER BY sort').all()).results;
  const owner = await isOwnerReq(req, env);
  const jobId = jobs.some(j => j.id === jobParam) ? jobParam : jobs[0].id;
  const jobRow = jobs.find(j => j.id === jobId);
  if (!owner && !(await viewAllowed(req, jobRow))) return gatePage(jobRow, false);
  // job selector: owner sees every job; a client sees only jobs they can view
  const visJobs = [];
  for (const j of jobs) {
    if (owner || await viewAllowed(req, j)) visJobs.push({ id: j.id, name: j.name, address: j.address });
  }
  const tplRes = await env.ASSETS.fetch('https://assets.local/template.html');
  let tpl = await tplRes.text();
  const days = (await env.DB.prepare('SELECT * FROM days WHERE job=? ORDER BY d').bind(jobId).all()).results;
  const photos = (await env.DB.prepare('SELECT id,day,caption,tags,uploaded_by,description FROM photos WHERE job=? ORDER BY day, id').bind(jobId).all()).results;
  const byDay = {};
  for (const ph of photos) (byDay[ph.day] ||= []).push(ph);
  const DAYS = days.map(x => ({
    d: x.d, n: x.n, phase: x.phase,
    w: [x.weather_cond, x.weather_hi, x.weather_lo],
    // owner-only data never leaves the server for clients: costs, change orders, opportunities
    h: x.hours, c: owner ? x.cost : 0, crew: JSON.parse(x.crew), notes: x.notes, p: x.pct, ns: x.next_steps || '',
    mat: parseArr(x.materials), ct: parseArr(x.custom_tags), cu: x.custom || '',
    iss: x.issues || '', co: owner ? (x.change_order || '') : '', suc: x.successes || '',
    fal: x.failures || '', rsk: x.risks || '', opp: owner ? (x.opportunities || '') : '',
    ph: (byDay[x.d] || []).map(ph => {
      let tags; try { tags = JSON.parse(ph.tags); } catch { tags = []; }
      return [ph.id, ph.caption, tags, ph.uploaded_by === 'seed' ? 0 : 1, ph.description || ''];
    }),
  }));
  const PHOTOS = {};
  for (const ph of photos) PHOTOS[ph.id] = { src: '/img/' + ph.id };
  tpl = tpl.replace('__PHOTO_DATA__', () => JSON.stringify(PHOTOS))
           .replace('__DAYS_DATA__', () => JSON.stringify(DAYS))
           .replace('__JOBS_DATA__', () => JSON.stringify(visJobs))
           .replace('__CURRENT_JOB__', () => jobId)
           .replace('__ROLE__', () => owner ? 'owner' : 'client');
  return new Response(tpl, { headers: { 'content-type': 'text/html;charset=utf-8', 'cache-control': 'no-store' } });
}

async function img(env, id, req) {
  const row = await env.DB.prepare(
    'SELECT p.r2_key, p.content_type, j.id AS jid, j.view_key FROM photos p LEFT JOIN jobs j ON j.id = p.job WHERE p.id=?'
  ).bind(id).first();
  if (!row) return new Response('Not found', { status: 404 });
  if (row.view_key && !(await viewAllowed(req, { id: row.jid, view_key: row.view_key })) && !(await isOwnerReq(req, env)))
    return new Response('This photo belongs to a private job', { status: 403 });
  const obj = await env.PHOTOS_BUCKET.get(row.r2_key);
  if (!obj) return new Response('Photo file missing from storage', { status: 404 });
  return new Response(obj.body, { headers: { 'content-type': row.content_type || 'image/jpeg',
    'cache-control': (row.view_key ? 'private' : 'public') + ', max-age=31536000, immutable' } });
}

async function upload(req, env) {
  if (!authed(req, env)) return json({ error: 'bad key' }, 401);
  const form = await req.formData();
  const file = form.get('file');
  if (!(file instanceof File)) return json({ error: 'no file' }, 400);
  if (file.size > 8 * 1024 * 1024) return json({ error: 'file too large (8 MB max)' }, 400);
  const day = String(form.get('day') || '');
  const job = String(form.get('job') || 'herron');
  const dayRow = await env.DB.prepare('SELECT d FROM days WHERE job=? AND d=?').bind(job, day).first();
  if (!dayRow) return json({ error: 'unknown work day: ' + job + '/' + day }, 400);
  const caption = String(form.get('caption') || 'Site photo').slice(0, 200);
  const tags = safeTags(String(form.get('tags') || '[]'));
  const description = String(form.get('description') || '').slice(0, 2000);
  const id = 'u_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
  const key = 'up/' + id + '.jpg';
  await env.PHOTOS_BUCKET.put(key, file.stream(), { httpMetadata: { contentType: file.type || 'image/jpeg' } });
  await env.DB.prepare('INSERT INTO photos (id,job,day,caption,tags,content_type,uploaded_by,r2_key,description) VALUES (?,?,?,?,?,?,?,?,?)')
    .bind(id, job, day, caption, tags, file.type || 'image/jpeg', 'owner', key, description).run();
  return json({ id, day });
}

async function upsertDay(req, env) {
  if (!authed(req, env)) return json({ error: 'bad key' }, 401);
  const b = await req.json();
  const job = String(b.job || ''), d = String(b.d || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return json({ error: 'bad date' }, 400);
  const jobRow = await env.DB.prepare('SELECT id FROM jobs WHERE id=?').bind(job).first();
  if (!jobRow) return json({ error: 'unknown job' }, 400);
  const crew = JSON.stringify(
    (Array.isArray(b.crew) ? b.crew : String(b.crew || '').split(','))
      .map(s => String(s).trim()).filter(Boolean).slice(0, 12));
  const conds = ['sunny', 'partly', 'cloudy', 'rain', 'storm'];
  const cond = conds.includes(b.weather_cond) ? b.weather_cond : 'sunny';
  const hi = Math.round(+b.weather_hi) || 0, lo = Math.round(+b.weather_lo) || 0;
  const hours = Math.max(0, Math.min(24, +b.hours || 0));
  const pct = Math.max(0, Math.min(100, Math.round(+b.pct || 0)));
  const notes = String(b.notes || '').slice(0, 1000);
  const ns = String(b.next_steps || '').slice(0, 1000);
  const phase = String(b.phase || 'Site work').slice(0, 60);
  const first = await env.DB.prepare('SELECT MIN(d) AS f FROM days WHERE job=?').bind(job).first();
  const n = first && first.f && first.f < d
    ? Math.round((Date.parse(d) - Date.parse(first.f)) / 86400000) + 1 : 1;
  const mats = sanitizeMats(b.materials);
  const cost = Math.max(0, Math.round(+b.cost || 0));
  const fr = ['issues', 'change_order', 'successes', 'failures', 'risks', 'opportunities']
    .map(k => String(b[k] || '').slice(0, 1000));
  await env.DB.prepare(
    `INSERT INTO days (job,d,n,phase,weather_cond,weather_hi,weather_lo,hours,cost,crew,notes,pct,next_steps,materials,
       issues,change_order,successes,failures,risks,opportunities)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(job,d) DO UPDATE SET
       weather_cond=excluded.weather_cond, weather_hi=excluded.weather_hi, weather_lo=excluded.weather_lo,
       hours=excluded.hours, cost=excluded.cost, crew=excluded.crew, notes=excluded.notes,
       pct=excluded.pct, next_steps=excluded.next_steps, materials=excluded.materials,
       issues=excluded.issues, change_order=excluded.change_order, successes=excluded.successes,
       failures=excluded.failures, risks=excluded.risks, opportunities=excluded.opportunities`
  ).bind(job, d, n, phase, cond, hi, lo, hours, cost, crew, notes, pct, ns, mats, ...fr).run();
  return json({ ok: true, d, n });
}

async function dayNotes(req, env) {
  if (!authed(req, env)) return json({ error: 'bad key' }, 401);
  const b = await req.json();
  const job = String(b.job || ''), d = String(b.d || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return json({ error: 'bad date' }, 400);
  const custom = String(b.custom || '').slice(0, 2000);
  const tags = sanitizeCustomTags(b.custom_tags);
  const existing = await env.DB.prepare('SELECT d FROM days WHERE job=? AND d=?').bind(job, d).first();
  if (!existing) return json({ error: 'no day log exists for ' + d + ' — upload a photo or create the day first' }, 400);
  await env.DB.prepare('UPDATE days SET custom=?, custom_tags=? WHERE job=? AND d=?')
    .bind(custom, tags, job, d).run();
  return json({ ok: true });
}

async function exportDoc(req, env, url) {
  const jobId = url.searchParams.get('job') || '';
  const d = url.searchParams.get('d') || '';
  const job = await env.DB.prepare('SELECT * FROM jobs WHERE id=?').bind(jobId).first();
  if (!job) return new Response('Unknown job', { status: 404 });
  const owner = (await isOwnerReq(req, env)) || authed(req, env);
  if (!owner && !(await viewAllowed(req, job)))
    return new Response('This job is private — unlock it in the app first', { status: 403 });
  const day = await env.DB.prepare('SELECT * FROM days WHERE job=? AND d=?').bind(jobId, d).first();
  if (!day) return new Response('No day log for ' + d, { status: 404 });
  if (!owner) { // client export: no costs, no change orders, no opportunities
    day.cost = 0; day.change_order = ''; day.opportunities = '';
  }
  const cum = await env.DB.prepare('SELECT SUM(cost) c, SUM(hours) h, COUNT(*) n FROM days WHERE job=? AND d<=?')
    .bind(jobId, d).first();
  const total = await env.DB.prepare('SELECT MAX(n) t FROM days WHERE job=?').bind(jobId).first();
  let rows = (await env.DB.prepare('SELECT caption,description,r2_key,day FROM photos WHERE job=? AND day=? ORDER BY id LIMIT 4')
    .bind(jobId, d).all()).results.map(p => ({ ...p, label: 'TODAY · ' + day.phase.toUpperCase() }));
  if (rows.length < 4) {
    const extra = (await env.DB.prepare('SELECT caption,description,r2_key,day FROM photos WHERE job=? AND day<? ORDER BY day, id LIMIT ?')
      .bind(jobId, d, 4 - rows.length).all()).results;
    rows = rows.concat(extra.map(p => ({ ...p, label: 'EARLIER · ' + p.day })));
  }
  const photos = [];
  for (const p of rows) {
    const obj = await env.PHOTOS_BUCKET.get(p.r2_key);
    if (obj) photos.push({ ...p, bytes: new Uint8Array(await obj.arrayBuffer()) });
  }
  const doc = buildStatusDoc({ job, day, cum: { c: owner ? (cum.c || 0) : 0, h: cum.h || 0, n: cum.n || 0 },
    totalDays: (total && total.t) || day.n, photos, preparedBy: 'Jeremy Mand, Mand Restoration' });
  const b64 = await Packer.toBase64String(doc);
  const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  return new Response(bytes, { headers: {
    'content-type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'content-disposition': 'attachment; filename="Mand-Restoration-Status-' + d + '.docx"',
    'cache-control': 'no-store',
  } });
}

async function photoNotes(req, env) {
  if (!authed(req, env)) return json({ error: 'bad key' }, 401);
  const b = await req.json();
  const id = String(b.id || '');
  const description = String(b.description || '').slice(0, 2000);
  const row = await env.DB.prepare('SELECT id FROM photos WHERE id=?').bind(id).first();
  if (!row) return json({ error: 'not found' }, 404);
  await env.DB.prepare('UPDATE photos SET description=? WHERE id=?').bind(description, id).run();
  return json({ ok: true });
}

async function remove(req, env, id) {
  if (!authed(req, env)) return json({ error: 'bad key' }, 401);
  const row = await env.DB.prepare('SELECT r2_key, uploaded_by FROM photos WHERE id=?').bind(id).first();
  if (!row) return json({ error: 'not found' }, 404);
  if (row.uploaded_by === 'seed') return json({ error: 'sample photos cannot be deleted' }, 403);
  await env.PHOTOS_BUCKET.delete(row.r2_key);
  await env.DB.prepare('DELETE FROM photos WHERE id=?').bind(id).run();
  return json({ ok: true });
}
