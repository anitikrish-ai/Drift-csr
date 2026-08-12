(function () {
  'use strict';
  const { qs, qsa, el, escapeHtml, formatTime, jsonPretty, debounce } = window.U;

  // Paraphrased summaries of each real .drift page, for the "live application" viewport.
  const PAGE_CONTENT = {
    Home: { title: 'Home', body: 'Rendered by the DriftJS router — an ordinary compiled .drift module, mounted through the same VM as everything else.', links: [['/about', 'About'], ['/user/42', 'User 42'], ['/dashboard', 'Dashboard'], ['/nowhere', 'Broken link (404)']] },
    About: { title: 'About', body: "Lazily loaded via () => import('./pages/About.drift') — only fetched the first time this route is visited.", links: [['/', '← Home']] },
    User: { title: 'User', body: 'The :id param is read straight off window.__driftRoute.params, set by the router right before this component mounts.', links: [['/', '← Home']], showParam: 'id' },
    DashboardLayout: { title: 'Dashboard', body: 'A layout component with its own [data-drift-outlet] — the child route mounts inside it.', links: [['/dashboard', 'Overview'], ['/dashboard/settings', 'Settings'], ['/', '← Home']], hasOutlet: true },
    DashboardOverview: { title: null, body: "Overview panel. Mounts into the layout's [data-drift-outlet] without remounting the layout itself." },
    DashboardSettings: { title: null, body: 'Settings panel. Its route has a beforeEnter guard — try the Guard Playground below.' },
    NotFound: { title: '404', body: 'No route matched this URL.', links: [['/', '← Home']] }
  };

  let router;
  let logPaused = false;

  document.addEventListener('DOMContentLoaded', () => {
    router = buildRouter();
    setupUrlBar();
    setupRouteTree();
    setupInspectorAndApi();
    setupGuardPlayground();
    setupLazySection();
    setupHistorySection();
    setupScrollSection();
    setupLinkSection();
    setupModeAnd404();
  });

  function buildRouter() {
    const defs = window.DriftSim.buildAppRouteDefs();
    const notFound = window.DriftSim.buildNotFoundDef();
    return new window.DriftRouterSim({
      mode: 'history',
      routes: defs,
      notFound,
      initialPath: '/',
      hooks: {
        onLog(tag, msg, time) { appendLog(qs('#pg-event-log'), tag, msg, time); },
        onMatch() { qs('#pg-app-status').className = 'badge badge-accent'; qs('#pg-app-status').textContent = 'navigating'; },
        onLazyStart(record) { onLazyHook('start', record); },
        onLazyDone(record, wasCached) { onLazyHook('done', record, wasCached); },
        onGuard(state, target) { onGuardHook(state, target); },
        onCommit(to, from, diff) {
          qs('#pg-app-status').className = 'badge badge-success';
          qs('#pg-app-status').textContent = 'mounted';
          renderLiveApp(diff, to);
          highlightActiveTreeRoute(to);
          renderInspector(to);
          qs('#pg-url-input').value = to.fullPath;
        },
        onCancelled(reason) {
          qs('#pg-app-status').className = 'badge badge-error';
          qs('#pg-app-status').textContent = reason === 'guard' ? 'cancelled' : 'no match';
          const vp = qs('#pg-app-viewport');
          vp.classList.remove('shake'); void vp.offsetWidth; vp.classList.add('shake');
        },
        onHistory(stack, index, action) { renderHistoryStack(stack, index); },
        onScroll(kind, val) { return handleScrollHook(kind, val); },
        onRedirect() {}
      }
    });
  }

  function appendLog(logEl, tag, msg, time) {
    if (logPaused) return;
    if (logEl.querySelector('.event-log-empty')) logEl.innerHTML = '';
    const line = el('div', { class: `log-line tag-${tag} log-line-enter` }, []);
    line.innerHTML = `<span class="log-time">${formatTime(time)}</span><span class="log-tag">${tag.toUpperCase()}</span><span class="log-msg">${escapeHtml(msg)}</span>`;
    logEl.appendChild(line);
    logEl.scrollTop = logEl.scrollHeight;
    while (logEl.children.length > 80) logEl.removeChild(logEl.firstChild);
  }

  /* ------------------------------------------------------------ URL bar */
  function setupUrlBar() {
    qs('#pg-url-form').addEventListener('submit', (e) => {
      e.preventDefault();
      router.push(qs('#pg-url-input').value.trim() || '/');
    });
    qs('#pg-log-clear').addEventListener('click', () => {
      qs('#pg-event-log').innerHTML = '<div class="event-log-empty">Cleared.</div>';
    });
    qs('#pg-log-pause').addEventListener('click', (e) => {
      logPaused = !logPaused;
      e.target.textContent = logPaused ? 'Resume' : 'Pause';
    });
  }

  /* ------------------------------------------------------------ Route tree */
  function setupRouteTree() {
    const box = qs('#pg-route-tree');
    box.innerHTML = `
      <div class="tree-node is-clickable" data-path="/"><span class="tree-node-tag">/</span></div>
      <div class="tree-children">
        <div class="tree-node is-clickable" data-path="/about"><span class="tree-node-tag">/about</span></div>
        <div class="tree-node is-clickable" data-path="/user/42"><span class="tree-node-tag">/user/:id</span></div>
        <div class="tree-node is-clickable" data-path="/dashboard"><span class="tree-node-tag">/dashboard</span></div>
        <div class="tree-children">
          <div class="tree-node is-clickable" data-path="/dashboard"><span class="tree-node-tag">/ (index)</span></div>
          <div class="tree-node is-clickable" data-path="/dashboard/settings"><span class="tree-node-tag">/settings</span></div>
        </div>
        <div class="tree-node is-clickable" data-path="/totally-unmatched-path"><span class="tree-node-tag" style="color:var(--state-error);">* (404)</span></div>
      </div>`;
    box.addEventListener('click', (e) => {
      const node = e.target.closest('.tree-node[data-path]');
      if (!node) return;
      router.push(node.dataset.path);
    });
  }

  function highlightActiveTreeRoute(to) {
    const box = qs('#pg-route-tree');
    qsa('.tree-node[data-path]', box).forEach((n) => {
      n.classList.remove('is-active');
      const params = n.querySelector('.tree-node-params');
      if (params) params.remove();
    });
    const matchByExact = qsa('.tree-node[data-path]', box).find((n) => n.dataset.path === to.path);
    let target = matchByExact;
    if (!target && to.path.startsWith('/user/')) target = qsa('.tree-node[data-path]', box).find((n) => n.dataset.path.startsWith('/user/'));
    if (!target && to.path === '/dashboard') target = qsa('.tree-node[data-path]', box)[3];
    if (target) {
      target.classList.add('is-active');
      if (Object.keys(to.params).length) {
        const badge = el('span', { class: 'tree-node-params' }, [Object.entries(to.params).map(([k, v]) => `${k}=${v}`).join(', ')]);
        target.appendChild(badge);
      }
    }
  }

  /* ------------------------------------------------------------ Live application viewport */
  function renderLiveApp(diff, to) {
    const chain = diff.preserved.concat(diff.mounted).map((s) => s.record);
    const vp = qs('#pg-app-viewport');
    vp.innerHTML = '';
    renderSegment(vp, chain, 0, to);
  }

  function renderSegment(container, chain, idx, to) {
    if (idx >= chain.length) return;
    const record = chain[idx];
    const content = PAGE_CONTENT[record.__componentName] || { body: '' };
    const wrap = el('div', { class: 'ring-flash', style: idx > 0 ? 'margin-top:14px; padding-top:14px; border-top:1px dashed var(--border);' : '' }, []);
    let html = '';
    if (content.title) html += `<h3 class="heading-2" style="font-family:var(--font-body); font-weight:700;">${escapeHtml(content.title)}${content.showParam && to.params[content.showParam] ? ' ' + escapeHtml(to.params[content.showParam]) : ''}</h3>`;
    html += `<p class="body" style="margin-top:8px;">${escapeHtml(content.body)}</p>`;
    if (content.links) {
      html += `<div style="display:flex; gap:10px; flex-wrap:wrap; margin-top:12px;">${content.links.map(([href, label]) => `<a href="${href}" data-drift-link class="link-demo-anchor" style="font-size:.85rem;">${escapeHtml(label)}</a>`).join('')}</div>`;
    }
    if (content.hasOutlet) html += `<div class="small" style="margin-top:14px; opacity:.7;">[data-drift-outlet] ↓</div>`;
    wrap.innerHTML = html;
    container.appendChild(wrap);

    // real anchors — wire client-side nav through the same shouldIntercept logic as Link.ts
    Array.from(wrap.querySelectorAll('a[data-drift-link]')).forEach((a) => {
      a.addEventListener('click', (e) => {
        const info = { defaultPrevented: e.defaultPrevented, button: e.button, metaKey: e.metaKey, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey, target: a.target, download: a.hasAttribute('download'), href: a.getAttribute('href') };
        if (window.DriftSim.shouldInterceptSynthetic(info)) {
          e.preventDefault();
          router.push(a.getAttribute('href'));
        }
      });
    });

    if (idx < chain.length - 1) renderSegment(container, chain, idx + 1, to);
  }

  /* ------------------------------------------------------------ Inspector + API */
  function renderInspector(to) {
    const kv = qs('#pg-inspector-kv');
    kv.innerHTML = `
      <div class="kv-row"><span class="kv-key">pathname</span><span class="kv-val accent">${escapeHtml(to.path)}</span></div>
      <div class="kv-row"><span class="kv-key">fullPath</span><span class="kv-val">${escapeHtml(to.fullPath)}</span></div>
      <div class="kv-row"><span class="kv-key">hash</span><span class="kv-val">${to.hash ? escapeHtml(to.hash) : '""'}</span></div>
      <div class="kv-row"><span class="kv-key">name</span><span class="kv-val">${to.name ? escapeHtml(to.name) : '—'}</span></div>
    `;
    qs('#pg-inspector-query').innerHTML = Object.keys(to.query).length ? jsonPretty(to.query) : '{}';
    qs('#pg-inspector-params').innerHTML = Object.keys(to.params).length ? jsonPretty(to.params) : '{}';
  }

  function setupInspectorAndApi() {
    const API = [
      { name: 'createRouter(options)', desc: 'Creates and boots a DriftRouter, performing the initial navigation for the current URL.', shape: '(options: RouterOptions) => DriftRouter' },
      { name: 'router.push(to)', desc: 'Navigates to `to`, pushing a new history entry unless `replace` is set.', shape: '(to: string, opts?) => Promise<void>' },
      { name: 'router.replace(to)', desc: 'Navigates to `to`, replacing the current history entry in place.', shape: '(to: string) => Promise<void>' },
      { name: 'router.back()', desc: 'Equivalent to window.history.back().', shape: '() => void' },
      { name: 'router.forward()', desc: 'Equivalent to window.history.forward().', shape: '() => void' },
      { name: 'router.resolve(to)', desc: 'Resolves `to` against the route tree without navigating.', shape: '(to: string) => RouteLocation | null' },
      { name: 'router.prefetch(to)', desc: "Warms the lazy-loader cache for `to` without mounting anything.", shape: '(to: string) => void' },
      { name: 'router.beforeEach(guard)', desc: 'Registers a global guard run before every navigation, root guards first.', shape: '(guard: RouteGuard) => () => void' },
      { name: 'router.afterEach(hook)', desc: 'Registers a hook run after a navigation has committed.', shape: '(hook) => () => void' }
    ];
    const list = qs('#pg-api-list');
    API.forEach((item, i) => {
      const [fn] = item.name.split('(');
      const row = el('div', { class: 'api-item' + (i === 0 ? ' is-active' : ''), role: 'button', tabindex: '0' }, []);
      row.innerHTML = `<span class="api-item-name"><span class="fn">${escapeHtml(fn)}</span>(${escapeHtml(item.name.split('(')[1] || '')}</span>`;
      row.addEventListener('click', () => select(i));
      row.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(i); } });
      list.appendChild(row);
    });
    function select(i) {
      qsa('.api-item', list).forEach((n, idx) => n.classList.toggle('is-active', idx === i));
      qs('#pg-api-desc').textContent = API[i].desc;
      qs('#pg-api-shape').textContent = API[i].shape;
    }
    select(0);
  }

  /* ------------------------------------------------------------ Guard playground */
  function setupGuardPlayground() {
    const opts = [
      { key: 'allow', label: 'Allow' },
      { key: 'cancel', label: 'Cancel' },
      { key: 'redirect', label: 'Redirect' }
    ];
    const box = qs('#guard-radio');
    opts.forEach((o, i) => {
      const row = el('label', { class: 'radio-opt' + (i === 0 ? ' is-checked' : '') }, []);
      row.innerHTML = `<input type="radio" name="guard-mode" value="${o.key}" ${i === 0 ? 'checked' : ''}><span class="radio-dot"></span><span class="radio-label">${o.label}</span>`;
      row.addEventListener('click', () => {
        qsa('.radio-opt', box).forEach((n) => n.classList.remove('is-checked'));
        row.classList.add('is-checked');
        router.guardMode = o.key;
        qs('#guard-redirect-row').style.display = o.key === 'redirect' ? 'block' : 'none';
      });
      box.appendChild(row);
    });
    qs('#guard-redirect-input').addEventListener('input', (e) => {
      router.guardRedirectTo = '/' + e.target.value.replace(/^\//, '');
    });
    router.guardRedirectTo = '/' + qs('#guard-redirect-input').value.replace(/^\//, '');
    qs('#guard-try-btn').addEventListener('click', () => {
      resetGuardFlow();
      router.push('/dashboard/settings');
    });
  }

  function resetGuardFlow() {
    const r = qs('#guard-flow-result');
    r.className = 'badge badge-idle';
    r.textContent = 'running…';
  }

  function onGuardHook(state, target) {
    const r = qs('#guard-flow-result');
    if (!r) return;
    if (state === 'allowed') { r.className = 'badge badge-success'; r.textContent = 'ALLOWED'; }
    if (state === 'cancelled') { r.className = 'badge badge-error'; r.textContent = 'CANCELLED — URL & DOM unchanged'; }
    if (state === 'redirect') { r.className = 'badge badge-redirect'; r.textContent = `REDIRECT → ${target}`; }
  }

  /* ------------------------------------------------------------ Lazy loading + prefetch */
  function onLazyHook(phase, record, wasCached) {
    if (record.__componentName !== 'About') return;
    const statusEl = qs('#lazy-status');
    const logEl = qs('#lazy-log');
    if (phase === 'start') {
      statusEl.className = 'badge badge-accent';
      statusEl.innerHTML = '<span class="spinner"></span> LOADING';
      lazyLog(logEl, 'importing About.drift…');
    } else if (phase === 'done') {
      statusEl.className = 'badge badge-success';
      statusEl.textContent = wasCached ? 'CACHE HIT' : 'CACHED';
      lazyLog(logEl, wasCached ? 'resolved from cache — no import cost' : 'module resolved and cached');
    }
  }
  function lazyLog(logEl, msg) {
    if (logEl.querySelector('.event-log-empty')) logEl.innerHTML = '';
    const line = el('div', { class: 'log-line log-line-enter' }, []);
    line.innerHTML = `<span class="log-time">${formatTime(new Date())}</span><span class="log-msg">${escapeHtml(msg)}</span>`;
    logEl.appendChild(line);
    logEl.scrollTop = logEl.scrollHeight;
  }

  function setupLazySection() {
    qs('#lazy-nav-btn').addEventListener('click', () => router.push('/about'));
    qs('#lazy-prefetch-btn').addEventListener('click', () => {
      const statusEl = qs('#lazy-status');
      const logEl = qs('#lazy-log');
      const aboutRecord = router.records.find((r) => r.path === '/about');
      if (window.DriftSim.isComponentCached(aboutRecord)) {
        lazyLog(logEl, 'already cached — prefetch is a no-op');
        return;
      }
      statusEl.className = 'badge badge-accent';
      statusEl.innerHTML = '<span class="spinner"></span> PREFETCHING';
      lazyLog(logEl, 'prefetch() warming the lazy-import cache…');
      router.prefetch('/about').then(() => {
        statusEl.className = 'badge badge-success';
        statusEl.textContent = 'CACHED (prefetched)';
        lazyLog(logEl, 'cache warmed — next navigation will be a CACHE HIT');
      });
    });
    qs('#lazy-reset-btn').addEventListener('click', () => {
      window.DriftSim.resetLazyCache();
      qs('#lazy-status').className = 'badge badge-idle';
      qs('#lazy-status').textContent = 'NOT LOADED';
      qs('#lazy-log').innerHTML = '<div class="event-log-empty">Cache cleared.</div>';
    });
  }

  /* ------------------------------------------------------------ History stack */
  function renderHistoryStack(stack, index) {
    const box = qs('#hist-stack');
    box.innerHTML = '';
    stack.forEach((entry, i) => {
      const row = el('div', { class: 'history-entry' + (i === index ? ' is-current' : '') }, []);
      row.innerHTML = `<span class="idx">[${i + 1}]</span><span class="mono">${escapeHtml(entry.fullPath)}</span><span class="cursor">← current</span>`;
      box.appendChild(row);
    });
  }

  function setupHistorySection() {
    qs('#hist-back').addEventListener('click', () => router.back());
    qs('#hist-forward').addEventListener('click', () => router.forward());
    qs('#hist-replace').addEventListener('click', () => {
      if (router.location) router.replace(router.location.fullPath);
    });
  }

  /* ------------------------------------------------------------ Scroll restoration */
  let scrollBehaviorMode = 'auto';
  function setupScrollSection() {
    const mock = qs('#scroll-mock');
    qs('#scroll-to-600').addEventListener('click', () => { mock.scrollTop = 600; });
    qs('#scroll-navigate').addEventListener('click', () => {
      qs('#scroll-saved').textContent = mock.scrollTop + 'px';
      router.scrollBehavior = scrollBehaviorMode;
      router.push('/about');
    });
    qs('#scroll-back').addEventListener('click', () => router.back());
    qs('#scroll-mode').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-mode]');
      if (!btn) return;
      scrollBehaviorMode = btn.dataset.mode;
      qsa('#scroll-mode button').forEach((b) => b.classList.toggle('is-active', b === btn));
    });
  }

  function handleScrollHook(kind, val) {
    const mock = qs('#scroll-mock');
    if (!mock) return 0;
    if (kind === 'save') return mock.scrollTop;
    if (kind === 'restore') {
      if (scrollBehaviorMode === 'manual') return;
      mock.scrollTop = val;
      qs('#scroll-restored').textContent = val + 'px';
    }
    if (kind === 'top' && scrollBehaviorMode !== 'manual') {
      mock.scrollTop = 0;
    }
    return 0;
  }

  /* ------------------------------------------------------------ Link interception demo */
  function setupLinkSection() {
    const scenarios = [
      { label: 'Normal click', info: { button: 0, href: '/dashboard' } },
      { label: 'Ctrl / Cmd click', info: { button: 0, href: '/dashboard', ctrlKey: true } },
      { label: 'Middle click', info: { button: 1, href: '/dashboard' } },
      { label: 'target="_blank"', info: { button: 0, href: '/dashboard', target: '_blank' } },
      { label: 'download attribute', info: { button: 0, href: '/dashboard', download: true } },
      { label: 'Cross-origin URL', info: { button: 0, href: 'https://example.com/page' } }
    ];
    const box = qs('#link-demo-rows');
    scenarios.forEach((s) => {
      const row = el('div', { class: 'link-demo-row' }, []);
      const intercepted = window.DriftSim.shouldInterceptSynthetic(s.info);
      row.innerHTML = `
        <span class="link-demo-label">${escapeHtml(s.label)}</span>
        <a href="${escapeHtml(s.info.href)}" class="link-demo-anchor" data-drift-link ${s.info.target ? `target="${s.info.target}"` : ''} ${s.info.download ? 'download' : ''}>${escapeHtml(s.info.href)}</a>
        <span class="link-demo-result ${intercepted ? 'intercepted' : 'native'}">${intercepted ? 'INTERCEPTED' : 'BROWSER DEFAULT'}</span>
      `;
      const a = row.querySelector('a');
      a.addEventListener('click', (e) => {
        const clickInfo = Object.assign({}, s.info, { defaultPrevented: e.defaultPrevented, metaKey: e.metaKey || s.info.metaKey, ctrlKey: e.ctrlKey || s.info.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey, button: s.info.button });
        const doIntercept = window.DriftSim.shouldInterceptSynthetic(clickInfo);
        if (doIntercept) {
          e.preventDefault();
          router.push(s.info.href);
        } else if (!s.info.href.startsWith('http')) {
          e.preventDefault(); // keep the demo on-page even for "native" same-app scenarios
        }
      });
      box.appendChild(row);
    });
  }

  /* ------------------------------------------------------------ Mode toggle + 404 */
  function setupModeAnd404() {
    qs('#mode-toggle').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-mode]');
      if (!btn) return;
      qsa('#mode-toggle button').forEach((b) => b.classList.toggle('is-active', b === btn));
      const isHash = btn.dataset.mode === 'hash';
      qs('#mode-example').textContent = isHash ? '/app#/dashboard/settings' : '/app/dashboard/settings';
      qs('#mode-explain').innerHTML = isHash
        ? 'Hash mode reads/writes <code>location.hash</code> and listens for <code>hashchange</code> — works on any static host with zero server configuration, at the cost of the <code>#</code>.'
        : 'History mode uses <code>pushState</code>/<code>popstate</code> — real paths, no <code>#</code>. Requires a static-hosting fallback that serves <code>index.html</code> for unknown paths.';
      qs('#pg-scheme').textContent = isHash ? 'drift.local/#' : 'drift.local';
      router.mode = btn.dataset.mode;
    });

    qs('#notfound-trigger').addEventListener('click', () => router.push('/does-not-exist'));
    qs('#notfound-home').addEventListener('click', () => router.push('/'));
  }
})();
