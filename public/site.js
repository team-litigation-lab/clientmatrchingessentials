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
    // (once more after a moment: a score is the one thing here that can't be asked for again)
    saveResult(r) { return Site.post('/api/result', r).catch(() => new Promise((ok) => setTimeout(ok, 3000)).then(() => Site.post('/api/result', r))); }
};
Site.ready = fetch('/api/me').then((r) => r.ok ? r.json() : null).then((me) => {
    if (!me) return location.reload();   // (the session ended: the Portal signs them in again)
    Site.me = me; if (window.lshNoCopy) lshNoCopy.setUser(me);
}).catch(() => { });
document.addEventListener('DOMContentLoaded', () => { document.getElementById('cm-nav').innerHTML = `<a class="tk-link" href="${Site.PORTAL}/programs.html">← LSH Academy Index</a>`; });
