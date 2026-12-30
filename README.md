# Client Matching Essentials Track

"Preparing for a Client": how to prepare for a client interview and close it well. A Beyond-Legal Skills track by Legal Support Help.

## Open the course

Sign in to the LSH Training Portal and open **Client Matching Essentials Track** from LSH Academy Index. The course opens at https://clientmatchingessentials.legalsupporthelp.workers.dev/ and only for people signed in on the Portal. `worker.js` checks this. The Portal holds only the link.

## Contents

- **Lesson:** one day. The original deck's 39 slides in order, with added examples, quick checks and practice between them. The words are in `public/slides-data.js`; `track.js`, `track.css` and `slide.css` draw them.
- **Interview Questions:** common client questions by legal role (`public/questions-data.js`, `questions.html`).
- **Mock Interview:** a voice call with one AI client or a panel, then a score. Passing is 3.5 out of 5 (`public/mock.js`, `mock.html`, `people/`).
- `public/site.js`: what every page shares
- `public/styles.css`, `sim.css`, `theme.css`, `lsh-no-copy.js`: copies of the Portal's shared files
- `worker.js`, `wrangler.json`: the Portal sign-in, the Mock Interview's calls and the Cloudflare settings
- `test/worker.test.mjs`: checks for `worker.js` (`node test/worker.test.mjs`)

## The Mock Interview

- **AI:** the interviewers answer through the Portal's `/api/track`, on the AI budget every course shares.
- **Score:** saved to the trainee's results on the Portal, without the conversation.
- **Voices:** Workers AI, up to 3,500 characters a day for everyone together (`VOICE_DAILY_CHARS`), about Cloudflare's free allowance. After that the browser's own voice is used.

A change on `main` goes live by itself (Cloudflare). This repository is public: don't add trainer notes, answer keys or anyone's real name. The firms and interviewers are invented. The interviewers' cameras are off (`clips` in `mock.js`). This is training, not legal advice.
