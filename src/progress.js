// Reading progress, kept in this browser only (localStorage).
(() => {
  const base = '/' + (location.pathname.split('/')[1] || '') + '/';
  const KEY = 'ko-progress:' + base;
  const norm = (p) => (p.endsWith('/') ? p : p + '/');
  const here = norm(location.pathname);
  let done = [];
  try {
    done = JSON.parse(localStorage.getItem(KEY)) || [];
  } catch {}

  const paint = () => {
    const reset = document.querySelector('.reset-progress');
    if (reset) reset.hidden = !done.length;
    const seen = new Set(done);
    document.querySelectorAll('.sidebar-content a[href], .home-chapters li a[href]').forEach((a) => {
      if (seen.has(norm(new URL(a.href, location.href).pathname))) a.setAttribute('data-done', '');
      else a.removeAttribute('data-done');
    });
    document.querySelectorAll('.chap[data-section]').forEach((card) => {
      const prefixes = card.dataset.section.split(' ').map((d) => base + d + '/');
      const n = done.filter((p) => prefixes.some((x) => p.startsWith(x))).length;
      const total = Number(card.dataset.total);
      const label = card.querySelector('[data-progress]');
      if (label) label.textContent = n ? ` · ${n}/${total} selesai` : '';
      if (n >= total) card.setAttribute('data-done', '');
      else card.removeAttribute('data-done');
    });
    if (here === base && done.length) {
      const next = [...document.querySelectorAll('.home-chapters li a[href]')].find((a) => !a.hasAttribute('data-done'));
      const button = document.querySelector('.hero .actions a.primary');
      const text = button && [...button.childNodes].find((n) => n.nodeType === 3 && n.nodeValue.trim());
      if (next && text) {
        button.href = next.href;
        text.nodeValue = 'Lanjut: ' + next.textContent.replace(/\s*✓\s*$/, '').trim() + ' ';
      }
    }
    const stats = document.querySelector('.home-stats');
    if (stats) {
      const all = [...document.querySelectorAll('.home-chapters li a[href]')];
      const total = all.length;
      const n = all.filter((a) => a.hasAttribute('data-done')).length;
      let bar = document.querySelector('.overall');
      if (!bar) {
        bar = document.createElement('div');
        bar.className = 'overall';
        bar.innerHTML = '<p class="overall__text"></p><div class="overall__track"><div class="overall__fill"></div></div>';
        stats.after(bar);
      }
      bar.hidden = !n;
      bar.querySelector('.overall__text').textContent = 'Progres kamu: ' + n + ' dari ' + total + ' bab selesai';
      bar.querySelector('.overall__fill').style.width = (total ? Math.round((n / total) * 100) : 0) + '%';
    }
  };

  const markDone = () => {
    if (!done.includes(here)) {
      done.push(here);
      try {
        localStorage.setItem(KEY, JSON.stringify(done));
      } catch {}
      paint();
    }
  };

  document.addEventListener('DOMContentLoaded', () => {
    paint();
    const reset = document.querySelector('.reset-progress');
    if (reset) {
      reset.addEventListener('click', () => {
        if (!confirm('Hapus tanda bab yang sudah selesai di browser ini?')) return;
        try {
          localStorage.removeItem(KEY);
        } catch {}
        location.reload();
      });
    }
    if (here === base || !document.querySelector('.sl-markdown-content')) return;
    const check = () => {
      if (innerHeight + scrollY >= document.documentElement.scrollHeight - 400) {
        markDone();
        removeEventListener('scroll', check);
      }
    };
    addEventListener('scroll', check, { passive: true });
    check();
  });
})();

(function () {
  // Chapter lists open in a modal dialog; a click on the backdrop closes it.
  document.addEventListener('click', function (e) {
    var open = e.target.closest && e.target.closest('[data-chap-open]');
    if (open) {
      var dialog = open.nextElementSibling;
      if (dialog && dialog.showModal) dialog.showModal();
      return;
    }
    if (e.target.matches && e.target.matches('dialog.chap__dialog')) e.target.close();
  });
})();