/* Serves this course to people signed in on the LSH Training Portal, and to nobody else, and answers the Mock Interview's calls.
   The Portal's card opens /api/launch?tool=<TOOL>, which sends the person here with a ticket good for 5 minutes. The Portal checks the
   ticket (/api/verify-ticket), so no secret is kept here. Each ticket works once; the session it starts lasts 8 hours (LSH_KV, under PREFIX).
   With its answer the Portal gives a pass: this person's own key to the Portal's /api/track (the interviewers' AI, the saved score) for the
   same 8 hours. It stays in the session here and is never sent to the browser. */
import { DurableObject } from 'cloudflare:workers';
const PORTAL = 'https://cm-training-activity.pages.dev';
const HOURS = 8, COOKIE = 'lsh_track';
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const HEAD = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex', 'Content-Security-Policy': "frame-ancestors 'none'" };
const page = (env, title, msg) => new Response(`<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${esc(env.TITLE)}</title></head>
<body style="font-family:Arial,sans-serif;background:#1a2238;color:#fff;text-align:center;padding:60px 20px"><h1 style="font-size:22px">${esc(title)}</h1><p>${esc(msg)}</p><p><a href="${PORTAL}/programs.html" style="color:#e8b84a;font-weight:700">Back to LSH Academy Index</a></p></body></html>`,
    { status: 401, headers: { ...HEAD, 'Content-Type': 'text/html; charset=UTF-8' } });
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha = async (t) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));

async function signIn(env, ticket) {
    let who = null;
    try {
        const r = await fetch(PORTAL + '/api/verify-ticket', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ticket }) });
        who = await r.json();
        if (!r.ok) who.ok = false;
    } catch (e) { return page(env, 'Couldn\'t reach the Portal', 'Your sign-in couldn\'t be checked. Please open the course from the Portal again.'); }
    // only a ticket the Portal made for this course (p), for a person
    if (!who || who.ok !== true || who.p !== env.TOOL || who.system) return page(env, 'This link has expired', 'Please open the course from the Portal again.');
    const used = env.PREFIX + 'used:' + await sha(ticket);
    if (await env.LSH_KV.get(used)) return page(env, 'This link was already used', 'Please open the course from the Portal again.');
    await env.LSH_KV.put(used, '1', { expirationTtl: 900 });
    const id = hex(crypto.getRandomValues(new Uint8Array(32)));
    const me = { pass: String(who.pass || ''), role: who.admin ? 'trainer' : 'trainee', name: who.admin ? who.name || '' : who.full || `${who.first} ${who.last}` };
    await env.LSH_KV.put(env.PREFIX + 'sess:' + await sha(id), JSON.stringify(me), { expirationTtl: HOURS * 3600 });
    return new Response(null, { status: 302, headers: { ...HEAD, Location: '/?in=1', 'Set-Cookie': `${COOKIE}=${id}; Path=/; Max-Age=${HOURS * 3600}; HttpOnly; Secure; SameSite=Lax` } });
}

const answer = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...HEAD, 'Content-Type': 'application/json' } });

/* The interviewers' natural voices: Deepgram Aura 2 on Workers AI ($0.03 per 1,000 characters past Cloudflare's free daily allowance), so
   what everyone together may use in a day is capped (VOICE_DAILY_CHARS: about the free allowance, one to two interviews). Past the cap or
   on any error the page uses the browser's own voice. */
const SPEAKERS = { daniel: 'orpheus', karen: 'athena', victor: 'saturn', marisol: 'minerva' };
export class VoiceDay extends DurableObject {   // (one object counts for everyone, so requests at the same moment can't pass the cap together)
    async take(chars, cap) {
        const day = new Date().toISOString().slice(0, 10), was = await this.ctx.storage.get('day');
        const used = was && was.day === day ? was.used : 0;
        if (used + chars > cap) return false;
        await this.ctx.storage.put('day', { day, used: used + chars });
        return true;
    }
}
async function voice(env, body) {
    const speaker = Object.hasOwn(SPEAKERS, String(body.who)) ? SPEAKERS[body.who] : '';
    const text = String(body.text || '').replace(/\s+/g, ' ').trim();
    if (!speaker || !text || text.length > 900) return answer({ success: false, error: 'who and a short text are required.' }, 400);
    try {
        // counted before the speech is made: uncounted speech could cost without limit
        if (!await env.VOICE_DAY.get(env.VOICE_DAY.idFromName('all')).take(text.length, Number(env.VOICE_DAILY_CHARS) || 3500)) return answer({ success: false, error: 'Today’s voice allowance is used up.' }, 429);
        const r = await env.AI.run('@cf/deepgram/aura-2-en', { text, speaker, encoding: 'mp3' }, { returnRawResponse: true });
        if (!r.ok) throw new Error('voice error ' + r.status);
        return new Response(r.body, { headers: { ...HEAD, 'Content-Type': 'audio/mpeg' } });
    } catch (e) {
        console.error('voice:', e && e.message || e);
        return answer({ success: false, error: 'The voice service is unavailable.' }, 502);
    }
}
// The interviewers' AI and the saved score are the Portal's: one budget and one record of results for every course
async function portal(me, action, body) {
    try {
        const r = await fetch(PORTAL + '/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + me.pass }, body: JSON.stringify({ ...body, action }) });
        return answer(await r.json(), r.status);
    } catch (e) {
        console.error('portal:', action, e && e.message || e);
        return answer({ success: false, error: 'The Portal couldn’t be reached. Please try again.' }, 502);
    }
}
async function api(request, env, me, path) {
    // (from this site's own pages only)
    if (request.headers.get('Origin') !== new URL(request.url).origin) return answer({ success: false, error: 'Not allowed.' }, 403);
    let body = null;
    try { body = JSON.parse(await request.text()); } catch (e) { /* refused below */ }
    if (!body || typeof body !== 'object') return answer({ success: false, error: 'Invalid request body.' }, 400);
    if (path === '/api/voice') return voice(env, body);
    if (path === '/api/ai') return portal(me, 'ai', { system: body.system, messages: body.messages, json: !!body.json, maxTokens: body.maxTokens });
    if (path === '/api/result') return portal(me, 'result', { scenario: body.scenario, score: body.score, summary: body.summary, details: body.details });
    return answer({ success: false, error: 'Not found.' }, 404);
}

export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        const post = request.method === 'POST' && url.pathname.startsWith('/api/');
        if (!post && request.method !== 'GET' && request.method !== 'HEAD') return new Response('Not allowed', { status: 405, headers: HEAD });
        const ticket = url.searchParams.get('ticket');
        if (ticket) return signIn(env, ticket.slice(0, 4000));
        const id = ((request.headers.get('Cookie') || '').match(/(?:^|;\s*)lsh_track=([0-9a-f]{64})(?:;|$)/) || [])[1];
        const me = id ? await env.LSH_KV.get(env.PREFIX + 'sess:' + await sha(id), 'json') : null;
        if (!me) {
            if (post) return answer({ success: false, error: 'Please sign in again.' }, 401);
            if (!/^\/(index\.html|(questions|mock)(\.html)?)?$/.test(url.pathname)) return new Response('Please open this course from the LSH Training Portal.', { status: 401, headers: HEAD });
            // (?in=1: just signed in, but the browser kept no cookie: say so instead of going round in circles)
            if (url.searchParams.get('in')) return page(env, 'Please allow cookies', 'This course needs cookies to keep you signed in. Allow them for this site, then open the course from the Portal again.');
            return new Response(null, { status: 302, headers: { ...HEAD, Location: `${PORTAL}/api/launch?tool=${env.TOOL}` } });
        }
        if (url.pathname === '/api/me') return answer({ role: me.role, name: me.name });   // (never the pass)
        if (post) return api(request, env, me, url.pathname);
        const res = await env.ASSETS.fetch(request), out = new Response(res.body, res);
        for (const k in HEAD) out.headers.set(k, HEAD[k]);
        out.headers.set('Cache-Control', 'private, no-cache');
        return out;
    }
};
