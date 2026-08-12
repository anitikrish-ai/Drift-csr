(function () {
  'use strict';
  const { qs, qsa, el, escapeHtml, jsonPretty } = window.U;

  const NODES = [
    { key: 'url', label: 'Browser URL', file: '—', group: null,
      desc: 'Where every navigation starts: an address-bar edit, back/forward, or a click on an <a data-drift-link> anchor.',
      input: 'user interaction', output: 'raw URL string' },
    { key: 'history', label: 'History', file: 'History.ts', group: 'history',
      desc: 'Wraps pushState/replaceState/popstate (or location.hash/hashchange in hash mode) behind a mode-agnostic surface, and owns scroll-position bookkeeping per history entry.',
      input: 'push(path, search, hash)', output: '{ path, search, hash }' },
    { key: 'matcher', label: 'Matcher', file: 'Matcher.ts', group: 'matcher',
      desc: 'Matches segment-by-segment against the route tree — no giant regex. A parent consumes its own segments, then delegates the remainder to its children.',
      input: 'pathname string', output: '{ chain: RouteRecord[], params }' },
    { key: 'route', label: 'Route', file: 'Route.ts', group: 'resolve',
      desc: 'Resolves each matched record\'s component — synchronously, or by awaiting a lazy import() exactly once (cached on the record after that).',
      input: 'RouteRecord', output: 'Promise<DriftJSComponent>' },
    { key: 'router', label: 'Router', file: 'Router.ts', group: 'guards',
      desc: 'Runs beforeEach then per-route beforeEnter guards root-to-leaf, checks for a redirect, then diffs the new chain against what\'s currently mounted.',
      input: 'RouteLocation (to, from)', output: 'allow · cancel(false) · redirect(path)' },
    { key: 'runtime', label: 'DriftJS Runtime', file: 'Router.ts → mount()', group: 'mount',
      desc: 'For every segment past the shared prefix, calls the existing mount() from @driftjs/runtime against the parent\'s [data-drift-outlet] (or the router root).',
      input: 'component + target element', output: 'a VM instance with .unmount()' },
    { key: 'vm', label: 'Register VM', file: '@driftjs/runtime (not in this package)', group: null,
      desc: 'DriftJSClientVM interprets the component\'s compiled bytecode — creating nodes, binding events, and running the update block. Documented in AGENTS.md; its source isn\'t part of @driftjs/router.',
      input: 'Uint32Array bytecode', output: 'DOM nodes + delegated event bindings' },
    { key: 'dom', label: 'DOM', file: '—', group: null,
      desc: 'The real, already-mounted DOM. Nested routes find their outlet with a plain querySelector against this — no virtual node in between.',
      input: 'VM-produced elements', output: 'visible UI' }
  ];

  document.addEventListener('DOMContentLoaded', () => {
    const explorer = window.SourceViewer.init(qs('#source-explorer-mount'), { defaultFile: 'Router.ts' });
    setupDiagram(explorer);
    setupOutletDemo();
  });

  function setupDiagram(explorer) {
    const container = qs('#arch-diagram');
    container.innerHTML = '';
    NODES.forEach((n, i) => {
      const node = el('button', { type: 'button', class: 'arch-node', role: 'listitem', 'aria-pressed': 'false' }, []);
      node.innerHTML = `<span class="arch-node-badge">${String(i + 1).padStart(2, '0')}</span><span class="arch-node-label">${escapeHtml(n.label)}</span>`;
      node.addEventListener('click', () => select(n, node));
      container.appendChild(node);
      if (i < NODES.length - 1) {
        const arrow = el('div', { class: 'arch-arrow' }, []);
        arrow.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M4 12h14M13 6l6 6-6 6" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
        container.appendChild(arrow);
      }
    });

    function select(n, node) {
      qsa('.arch-node', container).forEach((b) => { b.classList.remove('is-selected'); b.setAttribute('aria-pressed', 'false'); });
      node.classList.add('is-selected');
      node.setAttribute('aria-pressed', 'true');

      qs('#arch-detail-title').textContent = n.label;
      qs('#arch-detail-desc').textContent = n.desc;
      qs('#arch-detail-file').textContent = n.file;
      qs('#arch-detail-input').textContent = n.input;
      qs('#arch-detail-output').textContent = n.output;
      qs('#arch-detail-code').innerHTML = `<span class="k">input</span>  → ${escapeHtml(n.input)}\n<span class="k">output</span> → ${escapeHtml(n.output)}`;

      if (n.group) explorer.highlightGroup(n.group);
    }

    // Select the first meaningful node (Matcher) by default.
    select(NODES[2], container.children[4]);
  }

  /* ------------------------------------------------------------------ */
  function setupOutletDemo() {
    const layout = { name: 'DashboardLayout', outlet: true };
    const overview = { name: 'DashboardOverview' };
    const settings = { name: 'DashboardSettings' };
    let currentChild = 'overview';

    const treeEl = qs('#outlet-tree');
    const badgesEl = qs('#outlet-badges');
    const diffEl = qs('#outlet-diff');

    function render(switching) {
      const child = currentChild === 'overview' ? overview : settings;
      treeEl.innerHTML = `
        <div class="tree-node"><span class="tree-node-tag">#app</span></div>
        <div class="tree-children">
          <div class="tree-node"><span class="tree-node-name">${layout.name}</span></div>
          <div class="tree-children">
            <div class="tree-node"><span class="tree-node-tag">[data-drift-outlet]</span></div>
            <div class="tree-children">
              <div class="tree-node ${switching ? 'tree-mount-in' : ''}"><span class="tree-node-name">${child.name}</span></div>
            </div>
          </div>
        </div>`;

      badgesEl.innerHTML = `
        <span class="badge outlet-badge-preserved">LAYOUT PRESERVED</span>
        <span class="badge outlet-badge-preserved">VM INSTANCE PRESERVED</span>
        <span class="badge outlet-badge-preserved">DOM PRESERVED</span>
        <span class="badge outlet-badge-replaced">CHILD REPLACED</span>
      `;

      const removedName = currentChild === 'overview' ? settings.name : overview.name;
      diffEl.innerHTML = `
        <div class="diff-row preserved"><span class="diff-name">${layout.name}</span><div class="diff-bar"><span></span></div><span class="badge badge-success" style="margin-left:8px;">PRESERVED</span></div>
        <div class="diff-row removed"><span class="diff-name">${removedName}</span><div class="diff-bar"><span id="diff-bar-removed"></span></div><span class="badge badge-error" style="margin-left:8px;">REMOVED</span></div>
        <div class="diff-row mounted"><span class="diff-name">${child.name}</span><div class="diff-bar"><span id="diff-bar-mounted"></span></div><span class="badge badge-accent" style="margin-left:8px;">MOUNTED</span></div>
      `;

      if (switching) {
        // animate: removed shrinks from full, mounted grows from empty —
        // set the pre-state first, force a reflow, then flip to the CSS-driven target.
        const removedBar = qs('#diff-bar-removed');
        const mountedBar = qs('#diff-bar-mounted');
        removedBar.style.width = '100%';
        mountedBar.style.width = '0%';
        void diffEl.offsetWidth;
        requestAnimationFrame(() => {
          removedBar.style.width = '';
          mountedBar.style.width = '';
        });
      }
    }

    qs('#outlet-switch').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-target]');
      if (!btn) return;
      currentChild = btn.dataset.target;
      qsa('#outlet-switch button').forEach((b) => b.classList.toggle('is-active', b === btn));
      render(true);
    });

    render(false);
  }
})();
