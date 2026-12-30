// worker.js: the Portal sign-in, the session, and the Mock Interview's three calls. Run: node test/worker.test.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-')); let failed = 0;
const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) failed++; };
fs.writeFileSync(path.join(tmp, 'w.mjs'), fs.readFileSync(new URL('../worker.js', import.meta.url), 'utf8').replace("import { DurableObject } from 'cloudflare:workers';", 'class DurableObject { constructor(ctx) { this.ctx = ctx; } }'));
fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}'); fs.copyFileSync(new URL('../staff.js', import.meta.url), path.join(tmp, 'staff.js'));
const { default: worker, VoiceDay } = await import(pathToFileURL(path.join(tmp, 'w.mjs')).href);
const kv = new Map(), store = new Map(), sent = [], spoken = []; let ticketSays = {}, aiDown = false;
const day = new VoiceDay({ storage: { get: async (k) => store.get(k), put: async (k, v) => { store.set(k, v); } } });
const env = { STAFF_TOPIC: 'STAFF CLIENT INTERVIEW PREP', STAFF_PREFIX: 'clientstaff:', TOOL: 'clienttrack', PREFIX: 'clienttrack:', TITLE: 'T', VOICE_DAILY_CHARS: '100',
    LSH_KV: { get: async (k, t) => kv.has(k) ? (t === 'json' ? JSON.parse(kv.get(k)) : kv.get(k)) : null, put: async (k, v) => { kv.set(k, v); }, delete: async (k) => { kv.delete(k); } },
    ASSETS: { fetch: async () => new Response('page') }, VOICE_DAY: { idFromName: (n) => n, get: () => day },
    AI: { run: async (m, i) => { if (aiDown) throw new Error('down'); spoken.push(i); return new Response('mp3'); } } };
globalThis.fetch = async (url, init) => { sent.push({ url: String(url), auth: init.headers.Authorization, body: JSON.parse(init.body) }); return new Response(JSON.stringify(/verify-ticket/.test(url) ? ticketSays : { success: true, text: 'hi' }), { status: ticketSays.ok === false ? 401 : 200 }); };
const S = 'https://cm.example', go = (p, o = {}) => worker.fetch(new Request(S + p, o), env);
let r = await go('/'); check(r.status === 302 && r.headers.get('Location').endsWith('/api/launch?tool=clienttrack'), 'a visitor is sent to the Portal');
check((await go('/mock')).status === 302 && (await go('/slides-data.js')).status === 401 && (await go('/people/karen-talk.mp4')).status === 401, 'no page or file without a session');
ticketSays = { ok: true, p: 'aitrack', first: 'Ann', last: 'Lee' }; check((await go('/?ticket=a')).status === 401, 'another course’s ticket is refused');
ticketSays = { ok: false }; check((await go('/?ticket=b')).status === 401, 'a bad ticket is refused');
ticketSays = { ok: true, p: 'clienttrack', first: 'Ann', last: 'Lee', full: 'Ann Lee', pass: 'PASS1' };
r = await go('/?ticket=c'); const cookie = (r.headers.get('Set-Cookie') || '').split(';')[0];
check(r.status === 302 && /HttpOnly; Secure/.test(r.headers.get('Set-Cookie')), 'a good ticket signs in'); check((await go('/?ticket=c')).status === 401, 'a ticket works once');
check((await go('/slides-data.js', { headers: { cookie } })).status === 200, 'signed in: the files');
const me = await (await go('/api/me', { headers: { cookie } })).text(); check(/Ann Lee/.test(me) && !/PASS1/.test(me), 'the browser never gets the pass');
const post = (p, b, h = {}) => go(p, { method: 'POST', headers: { cookie, Origin: S, ...h }, body: typeof b === 'string' ? b : JSON.stringify(b) });
sent.length = 0;
check((await post('/api/ai', { messages: [] }, { cookie: '' })).status === 401 && (await post('/api/ai', { messages: [] }, { Origin: 'https://evil.example' })).status === 403 && (await post('/api/ai', 'x')).status === 400 && !sent.length, 'signed out, another site or a broken body: nothing is asked');
r = await post('/api/ai', { system: 's', messages: [{ role: 'user', text: 'x' }], action: 'result' });
check(r.status === 200 && sent[0].url.endsWith('/api/track') && sent[0].auth === 'Bearer PASS1' && sent[0].body.action === 'ai', 'the AI is asked through the Portal with this person’s pass');
await post('/api/result', { score: 80, username: 'someone' }); check(sent[1].body.action === 'result' && sent[1].body.score === 80 && !('username' in sent[1].body), 'a score is sent without any name the page gives');
r = await post('/api/voice', { who: 'victor', text: 'x'.repeat(60) }); check(r.status === 200 && r.headers.get('Content-Type') === 'audio/mpeg' && spoken[0].speaker === 'saturn', 'a line comes back as speech');
check((await post('/api/voice', { who: 'karen', text: 'x'.repeat(60) })).status === 429 && spoken.length === 1, 'past the daily cap no speech is made');
check((await post('/api/voice', { who: 'constructor', text: 'x' })).status === 400 && (await post('/api/voice', { who: 'karen', text: 'x'.repeat(901) })).status === 400, 'only the four interviewers and a short line');
store.set('day', { day: '2000-01-01', used: 100 }); check((await post('/api/voice', { who: 'karen', text: 'x' })).status === 200, 'a new day starts from zero');
aiDown = true; check((await post('/api/voice', { who: 'karen', text: 'x' })).status === 502, 'a failing voice service is an error, not a crash');
check((await go('/', { method: 'DELETE', headers: { cookie } })).status === 405, 'nothing else is taken');
// 🧑‍💼 the staff edition: its own record; done = every slide opened and one interview passed
ticketSays = { ok: true, p: 'STAFF CLIENT INTERVIEW PREP', first: 'Bo', last: 'Tan', full: 'Bo Tan', batch: 'B010126', u: '9', pass: 'PASS2' };
r = await go('/?ticket=s1'); const sc = r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; '), staff = () => JSON.parse(kv.get('clientstaff:trainee:bo-tan--b010126')).dayProgress[1] || {}, sp = (p, b) => post(p, b, { cookie: sc });
check(r.status === 302 && /"staff":true/.test(await (await go('/api/me', { headers: { cookie: sc } })).text()), 'a staff ticket signs in to the staff edition');
await sp('/api/progress', { seen: Array.from({ length: 58 }, (x, i) => i + 1).concat(77, 'x') }); check(staff().slides === 58 && !staff().done, 'every slide opened: not done yet');
await sp('/api/result', { score: 65 }); check(!staff().done && staff().score === 65, 'below 70 it isn’t passed'); await sp('/api/result', { score: 71 }); await sp('/api/result', { score: 40 });
check(staff().done && staff().score === 71 && !!staff().doneAt && sent.at(-1).auth === 'Bearer PASS2' && sent.at(-1).body.action === 'result', 'one passed interview finishes it, the best counts, and the Portal still gets the score');
check((await sp('/api/result', { score: '90' })).status === 400 && (await post('/api/progress', { seen: [1] })).status === 404, 'a trainee keeps no progress here; a score is a number');
check((await go('/', { headers: { cookie: 'lsh_edition=staff' } })).headers.get('Location').includes('program=STAFF%20CLIENT'), 'an ended session signs in to the same edition again');
kv.set('clientstaff:access:blocked', JSON.stringify({ ids: { 'bo-tan--b010126': {} } })); check((await sp('/api/ai', { messages: [] })).status === 403 && (await go('/?ticket=s2')).status === 401, 'access closed on the Portal is refused');
const win = {}; new Function('window', fs.readFileSync(new URL('../public/slides-data.js', import.meta.url), 'utf8'))(win);
check(win.LSH_CLIENT_MATCHING.slides.length === +/SLIDES = (\d+)/.exec(fs.readFileSync(new URL('../worker.js', import.meta.url), 'utf8'))[1], 'the staff record counts as many slides as the lesson has');
fs.rmSync(tmp, { recursive: true, force: true }); process.exit(failed ? 1 : 0);
