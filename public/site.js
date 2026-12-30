/* What every page of the site shares: the link back to the Portal, who is signed in (/api/me, for the no-copy guard and the mock interview's
   tile), and the two calls the Mock Interview makes. worker.js answers them all. */
const Site = {
    PORTAL: 'https://cm-training-activity.pages.dev',
    me: {},
    esc: (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    async post(path, body) {
        const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        const d = await r.json().catch(() => ({}));
        if (r.status === 401) throw new Error('Your sign-in has ended. Open the course from LSH Academy Index again.');
        if (!r.ok || !d.success) throw new Error(d.error || 'Something went wrong. Please try again.');
        return d;
    },
    async ai({ system, messages, json, maxTokens }) {
        const d = await Site.post('/api/ai', { system, messages, json: !!json, maxTokens });
        if (!json) return d.text;
        let t = String(d.text).trim().replace(/^```(json)?\s*/i, '').replace(/```\s*$/, '');
        const s = t.search(/[\[{]/); if (s > 0) t = t.slice(s);
        return JSON.parse(t);
    },
    // (the top bar is drawn once the page is read, which can be before or after the sign-in answers: both call this)
    staffLink() { const a = document.querySelector('#cm-nav a'); if (a && Site.me && Site.me.staff) { a.href = Site.PORTAL + '/programs.html?index=staff'; a.textContent = '← Staff CLE Index'; } },
    // 🧑‍💼 the staff edition: which slides were opened, kept on their record (a trainee's is not kept). onRecord: the page redraws from it
    onRecord: null, opened: new Set(), timer: 0,
    learner: () => !!Site.me.staff && Site.me.role === 'trainee',
    done: () => { const r = Site.me.record; return !!r && r.seen.length >= Site.me.slides && (r.best ?? -1) >= Site.me.pass; },
    seen(n) {
        if (!Site.learner() || Site.me.record.seen.includes(n)) return;
        Site.opened.add(n); Site.me.record.seen.push(n); clearTimeout(Site.timer); Site.timer = setTimeout(Site.keep, 2500);
    },
    async keep(last) {
        clearTimeout(Site.timer); if (!Site.opened.size) return; const seen = [...Site.opened]; Site.opened.clear();
        try {
            const r = await fetch('/api/progress', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ seen }), keepalive: last === true });
            if (!r.ok) throw 0; const now = Site.me.record.seen; Site.me.record = (await r.json()).record; Site.me.record.seen = [...new Set([...Site.me.record.seen, ...now])];
        } catch (e) { seen.forEach((n) => Site.opened.add(n)); Site.timer = setTimeout(Site.keep, 10000); }
        if (Site.onRecord) Site.onRecord();
    },
    // (once more after a moment: a score is the one thing here that can't be asked for again)
    saveResult(r) { return Site.sendResult(r).then((d) => { if (d.record) { Site.me.record = d.record; } return d; }); },
    sendResult(r) { return Site.post('/api/result', r).catch(() => new Promise((ok) => setTimeout(ok, 3000)).then(() => Site.post('/api/result', r))); }
};
Site.ready = fetch('/api/me').then((r) => r.ok ? r.json() : null).then((me) => {
    if (!me) return location.reload();   // (the session ended: the Portal signs them in again)
    Site.me = me; if (window.lshNoCopy) lshNoCopy.setUser(me);
    if (me.staff) { document.body.classList.add('staff'); document.title += ' · Staff CLE'; const t = document.querySelector('.sim-title'); if (t) t.textContent += ' · Staff CLE'; Site.staffLink(); }
}).catch(() => { });
document.addEventListener('DOMContentLoaded', () => { document.getElementById('cm-nav').innerHTML = `<a class="tk-link" href="${Site.PORTAL}/programs.html">← LSH Academy Index</a>`; Site.staffLink(); });
addEventListener('pagehide', () => Site.keep(true));
document.addEventListener('visibilitychange', () => { if (document.hidden) Site.keep(true); });
