// Opened from the iPhone app with ?handoff=<one-time code> (api/_handoff.js):
// sign in as the same account, so nobody has to sign in on the website (Google
// sign-in can fail in iPhone Safari). The code leaves the address bar right
// away and works only once.
//
// Returns null when there's no code, otherwise a promise that settles (true =
// signed in) once it's done, so the page keeps its loading screen up instead
// of showing "signed out" first — people used to tap Sign in before the
// sign-in landed. The first request after a quiet spell can be slow or fail
// while the server wakes up, so it tries twice.
export function appHandoff(auth, signInWithCustomToken, { fetchImpl = fetch, wait = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  const params = new URLSearchParams(location.search);
  const code = params.get('handoff');
  if (!code) return null;
  params.delete('handoff');
  try { history.replaceState(history.state, '', location.pathname + (params.toString() ? '?' + params : '') + location.hash); } catch (e) {}

  return (async () => {
    let got = null;
    for (let attempt = 0; attempt < 2 && !got; attempt++) {
      try {
        const r = await fetchImpl('/api/me?route=handoff-redeem', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }),
          signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(12000) : undefined,
        });
        const d = await r.json().catch(() => ({}));
        if (r.ok && d.customToken && d.uid) got = d;
        else if (r.status < 500) return false;          // used already or expired: nothing to retry
      } catch (e) { /* offline or timed out: try again */ }
      if (!got && attempt === 0) await wait(800);
    }
    if (!got) { console.warn('Knox: the app sign-in link could not be used.'); return false; }
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await auth.authStateReady();
        if (auth.currentUser?.uid !== got.uid) await signInWithCustomToken(auth, got.customToken);
        return true;
      } catch (e) {
        if (attempt) { console.warn('Knox: the app sign-in link could not be used.', e?.code || e); return false; }
        await wait(800);
      }
    }
    return false;
  })();
}
