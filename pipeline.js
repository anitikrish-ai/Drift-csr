(function (global) {
  'use strict';

  const STAGES = [
    { key: 'url', label: 'URL', icon: 'link' },
    { key: 'matcher', label: 'Matcher', icon: 'target' },
    { key: 'route', label: 'Route', icon: 'route' },
    { key: 'router', label: 'Guards', icon: 'shield' },
    { key: 'resolve', label: 'Resolve', icon: 'package' },
    { key: 'mount', label: 'Mount', icon: 'layers' },
    { key: 'runtime', label: 'Runtime', icon: 'cpu' },
    { key: 'dom', label: 'DOM', icon: 'dom' }
  ];

  const ICONS = {
    link: '<path d="M9 15l6-6M8 12l-2.5 2.5a3 3 0 104.24 4.24L12 16.24M16 12l2.5-2.5a3 3 0 10-4.24-4.24L12 7.76" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round"/>',
    target: '<circle cx="12" cy="12" r="7.5" stroke="currentColor" stroke-width="1.6" fill="none"/><circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.6" fill="none"/><circle cx="12" cy="12" r="0.8" fill="currentColor"/>',
    route: '<circle cx="6" cy="6" r="2" stroke="currentColor" stroke-width="1.6" fill="none"/><circle cx="18" cy="18" r="2" stroke="currentColor" stroke-width="1.6" fill="none"/><path d="M6 8v3a5 5 0 005 5h1" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round"/>',
    shield: '<path d="M12 3l7 3v5c0 4.5-3 7.7-7 9-4-1.3-7-4.5-7-9V6l7-3z" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linejoin="round"/><path d="M9 12l2 2 4-4" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    package: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linejoin="round"/><path d="M4.5 7.5L12 12l7.5-4.5M12 12v9" stroke="currentColor" stroke-width="1.6" fill="none"/>',
    layers: '<path d="M12 3l9 5-9 5-9-5 9-5z" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linejoin="round"/><path d="M3 13l9 5 9-5" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    cpu: '<rect x="7" y="7" width="10" height="10" rx="1.5" stroke="currentColor" stroke-width="1.6" fill="none"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M7 3v2M17 3v2M7 19v2M17 19v2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
    dom: '<rect x="3.5" y="4" width="17" height="16" rx="2" stroke="currentColor" stroke-width="1.6" fill="none"/><path d="M3.5 8.5h17" stroke="currentColor" stroke-width="1.6"/><circle cx="6" cy="6.2" r="0.6" fill="currentColor"/>'
  };

  function create(container, opts) {
    opts = opts || {};
    container.innerHTML = '';
    container.classList.add('pipeline');
    container.setAttribute('role', 'img');
    container.setAttribute('aria-label', 'DriftJS Router pipeline: URL to Matcher to Route to Guards to Resolve to Mount to Runtime to DOM');

    const nodeEls = {};
    STAGES.forEach((s, i) => {
      const node = document.createElement('div');
      node.className = 'pipeline-node';
      node.dataset.stage = s.key;
      node.innerHTML = `
        <div class="pipeline-node-icon"><svg viewBox="0 0 24 24">${ICONS[s.icon]}</svg></div>
        <div class="pipeline-node-label">${s.label}</div>
      `;
      container.appendChild(node);
      nodeEls[s.key] = node;

      if (i < STAGES.length - 1) {
        const conn = document.createElement('div');
        conn.className = 'pipeline-connector';
        container.appendChild(conn);
      }
    });

    const connectors = Array.from(container.querySelectorAll('.pipeline-connector'));

    function reset() {
      STAGES.forEach((s) => nodeEls[s.key].classList.remove('is-active', 'is-done', 'is-error'));
      connectors.forEach((c) => c.classList.remove('is-flowing'));
    }

    function activate(stageKey) {
      const idx = STAGES.findIndex((s) => s.key === stageKey);
      if (idx === -1) return;
      STAGES.forEach((s, i) => {
        const n = nodeEls[s.key];
        n.classList.remove('is-active', 'is-error');
        if (i < idx) n.classList.add('is-done');
        else n.classList.remove('is-done');
      });
      nodeEls[stageKey].classList.add('is-active');
      if (idx > 0) {
        const conn = connectors[idx - 1];
        conn.classList.remove('is-flowing');
        void conn.offsetWidth;
        conn.classList.add('is-flowing');
      }
      if (opts.onActivate) opts.onActivate(stageKey, idx);
    }

    function markError(stageKey) {
      const n = nodeEls[stageKey];
      if (n) { n.classList.remove('is-active'); n.classList.add('is-error'); }
    }

    function complete() {
      STAGES.forEach((s) => { nodeEls[s.key].classList.remove('is-active'); nodeEls[s.key].classList.add('is-done'); });
    }

    return { reset, activate, complete, markError, nodes: nodeEls };
  }

  global.DriftPipeline = { create, STAGES };
})(window);
