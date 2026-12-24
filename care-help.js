// A student who may be in danger: the real numbers as buttons (Dec 23, 2026). The server decides when
// (api/_care.js) and sends care: "self" or "hurt"; this only shows it, under Knox's answer or on its own card.
(() => {
  const P = {
    self: { title: 'You deserve a real person.', words: 'If you’re thinking about hurting yourself, call or text 988. Somebody answers day and night. It’s free and confidential.', go: [['tel:988', 'Call 988'], ['sms:988', 'Text 988'], ['https://988lifeline.org/chat/', 'Chat online']] },
    hurt: { title: 'You deserve to be safe.', words: 'If somebody is hurting you, it isn’t your fault. Childhelp answers day and night at 800-422-4453, or text GO to the same number. It’s free and confidential.', go: [['tel:18004224453', 'Call now'], ['sms:18004224453?&body=GO', 'Text GO'], ['https://childhelphotline.org/', 'Chat online']] },
  };
  const links = kind => '<div class="kcare-go">' + P[kind].go.map(([to, name]) => `<a href="${to}"${/^https/.test(to) ? ' target="_blank" rel="noopener"' : ''}>${name}</a>`).join('') + '</div>';
  const style = () => {
    if (document.getElementById('kcareCss')) return;
    const s = document.createElement('style'); s.id = 'kcareCss';
    s.textContent = `.kcare-go{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}
.kcare-go a{display:inline-flex;align-items:center;justify-content:center;min-height:44px;box-sizing:border-box;padding:0 18px;border:2px solid var(--border);border-radius:14px;background:var(--surface);color:var(--text);font-size:15px;font-weight:900;text-decoration:none;box-shadow:0 3px 0 var(--border)}
.kcare-go a:first-child{border-color:#1D4ED8;background:#2563EB;color:#fff;box-shadow:0 3px 0 #1D4ED8}
.kcare-go a:active{transform:translateY(2px);box-shadow:none}
.kcare-wrap{position:fixed;inset:0;z-index:10050;display:flex;align-items:center;justify-content:center;padding:20px;box-sizing:border-box;background:rgba(16,12,20,.6)}
.kcare-card{width:100%;max-width:440px;max-height:calc(100dvh - 40px);overflow-y:auto;box-sizing:border-box;padding:24px;border:2px solid var(--border);border-radius:22px;background:var(--surface);color:var(--text);box-shadow:0 5px 0 var(--border);text-align:left;font-family:inherit}
.kcare-card h2{margin:0 0 10px;font-size:26px;line-height:1.15;font-weight:900}
.kcare-card p{margin:0 0 10px;font-size:16px;line-height:1.5;font-weight:700}
.kcare-card p a{color:inherit}
.kcare-close{display:block;width:100%;min-height:44px;margin-top:14px;border:0;background:none;color:var(--text-light);font:inherit;font-size:15px;font-weight:800;cursor:pointer}`;
    document.head.appendChild(s);
  };
  window.knoxCare = {
    /** The buttons under Knox's answer. */
    under(row, kind) { const at = P[kind] && row?.querySelector?.('.msg-knox-bubble'); if (!at || at.querySelector('.kcare-go')) return; style(); at.insertAdjacentHTML('beforeend', links(kind)); if (parseFloat(getComputedStyle(at).paddingLeft) < 8) at.lastElementChild.style.margin = '2px 14px 16px'; }, // most bubbles keep their room inside
    /** Its own card, where there is no answer to put them under (flashcards, simulations, a guest who's out of questions). */
    open(kind) {
      if (!P[kind] || document.querySelector('.kcare-wrap')) return; style();
      const was = document.activeElement, w = document.createElement('div'); w.className = 'kcare-wrap';
      w.innerHTML = `<div class="kcare-card" role="dialog" aria-modal="true" aria-labelledby="kcareTitle" tabindex="-1"><h2 id="kcareTitle">${P[kind].title}</h2><p>${P[kind].words}</p><p>In danger right now? Call 911. Outside the US, <a href="https://findahelpline.com" target="_blank" rel="noopener">findahelpline.com</a> has a number for your country.</p>${links(kind)}<button type="button" class="kcare-close">Close</button></div>`;
      const close = () => { document.removeEventListener('keydown', key, true); w.remove(); was?.focus?.(); };
      const key = e => {
        if (e.key === 'Escape') { e.stopPropagation(); close(); }
        if (e.key === 'Tab') { const all = [...w.querySelectorAll('a,button')], i = all.indexOf(document.activeElement); e.preventDefault(); all[(i + (e.shiftKey ? -1 : 1) + all.length) % all.length].focus(); }
      };
      document.addEventListener('keydown', key, true); w.querySelector('.kcare-close').onclick = close;
      document.body.appendChild(w); w.querySelector('.kcare-card').focus();
    },
    /** A guest who can't send anything more: if the words sound like danger, they see this and not only "sign up". */
    async guest(text) { try { const kind = (await import('/trouble.js')).soundsLikeTrouble(text); if (kind) this.open(kind); } catch { /* the sign-up card is there anyway */ } },
  };
})();
