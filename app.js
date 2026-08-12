(function () {
  'use strict';
  const { qs, qsa, copyToClipboard } = window.U;

  document.addEventListener('DOMContentLoaded', () => {
    markActiveNav();
    wireMobileNav();
    wireCopyButtons();
    wireGlobalShortcut();
    playEntranceTransition();
  });

  function markActiveNav() {
    const path = location.pathname.replace(/\/index\.html$/, '/');
    qsa('.main-nav a, .mobile-nav a').forEach((a) => {
      const href = a.getAttribute('href');
      const isHome = (href === 'index.html' || href === '/' || href === './') && (path.endsWith('/') || path.endsWith('index.html') || path === '');
      const matches = isHome || (href && path.endsWith(href));
      a.classList.toggle('active', !!matches);
      if (matches) a.setAttribute('aria-current', 'page');
    });
  }

  function wireMobileNav() {
    const toggle = qs('.nav-toggle');
    const nav = qs('.main-nav');
    if (!toggle || !nav) return;
    toggle.addEventListener('click', () => {
      const open = nav.classList.toggle('is-open-mobile');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      nav.style.cssText = open
        ? 'display:flex;position:absolute;top:64px;left:16px;right:16px;flex-direction:column;background:#0a0d18;padding:8px;z-index:50;'
        : '';
    });
  }

  function wireCopyButtons() {
    document.addEventListener('click', (e) => {
      const btn = e.target.closest('.copy-btn');
      if (!btn) return;
      const text = btn.getAttribute('data-copy-text') || (qs(btn.getAttribute('data-copy-target')) || {}).innerText || '';
      copyToClipboard(text).then(() => {
        const original = btn.textContent;
        btn.classList.add('is-copied');
        btn.textContent = 'Copied';
        setTimeout(() => { btn.classList.remove('is-copied'); btn.textContent = original; }, 1400);
      }).catch(() => {});
    });
  }

  function wireGlobalShortcut() {
    const hint = qs('[data-shortcut-hint]');
    document.addEventListener('keydown', (e) => {
      const tag = (e.target.tagName || '').toLowerCase();
      const typing = tag === 'input' || tag === 'textarea' || e.target.isContentEditable;
      if (e.key === '/' && !typing) {
        const target = qs('[data-command-input]');
        if (target) {
          e.preventDefault();
          target.focus();
          target.select();
        }
      }
      if (e.key === 'Escape' && typing) {
        e.target.blur();
      }
    });
    if (hint) hint.textContent = 'Press / to navigate';
  }

  function playEntranceTransition() {
    const main = qs('.site-main');
    if (main) main.classList.add('page-transition');
  }
})();
