(function () {
  'use strict';
  const { qs, qsa, el, escapeHtml, formatTime, jsonPretty, reducedMotion } = window.U;

  document.addEventListener('DOMContentLoaded', () => {
    setupHeroPipeline();
    setupMatcherSandbox();
    setupQueryHash();
  });

  /* ------------------------------------------------------------------ */
  function setupHeroPipeline() {
    const pipelineEl = qs('#hero-pipeline');
    const pipeline = window.DriftPipeline.create(pipelineEl);

    const chipsEl = qs('#hero-url-chips');
    const examples = ['/', '/about', '/user/42', '/user/999', '/dashboard', '/dashboard/settings', '/nowhere'];
    examples.forEach((p) => {
      const chip = el('button', { type: 'button', class: 'url-chip' }, [p]);
      chip.addEventListener('click', () => { qs('#hero-url-input').value = p; navigate(p); });
      chipsEl.appendChild(chip);
    });

    const logEl = qs('#hero-event-log');
    qs('#hero-log-clear').addEventListener('click', () => { logEl.innerHTML = '<div class="event-log-empty">Cleared. Navigate above to see a new trace.</div>'; });

    const badges = { matcher: qs('#badge-matcher'), route: qs('#badge-route'), runtime: qs('#badge-runtime') };
    function setBadge(key, text, cls) {
      const b = badges[key];
      b.textContent = text;
      b.className = 'badge ' + (cls || 'badge-idle');
    }

    const defs = window.DriftSim.buildAppRouteDefs();
    const notFound = window.DriftSim.buildNotFoundDef();

    const router = new window.DriftRouterSim({
      mode: 'history',
      routes: defs,
      notFound,
      initialPath: '/dashboard/settings',
      hooks: {
        onStage(stage) {
          pipeline.activate(stage);
          if (stage === 'matcher') setBadge('matcher', 'matching', 'badge-accent');
          if (stage === 'resolve') setBadge('route', 'resolving', 'badge-accent');
          if (stage === 'runtime') setBadge('runtime', 'mounting', 'badge-accent');
        },
        onMatch(match, to) {
          setBadge('matcher', 'matched', 'badge-success');
          renderMatcherOutput(match, to);
          renderRouteOutput(match);
        },
        onLog(tag, msg, time) {
          appendLog(logEl, tag, msg, time);
        },
        onLazyStart() { setBadge('route', 'importing…', 'badge-warning'); },
        onCommit(to, from, diff) {
          setBadge('route', 'resolved', 'badge-success');
          setBadge('runtime', 'mounted', 'badge-success');
          renderDomTree(diff, to.params);
          setTimeout(() => pipeline.reset(), 1600);
        },
        onCancelled() {
          setBadge('matcher', 'no match', 'badge-error');
        }
      }
    });

    const form = qs('#hero-url-form');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      navigate(qs('#hero-url-input').value.trim() || '/');
    });

    function navigate(path) {
      pipeline.reset();
      router.push(path);
    }
  }

  function appendLog(logEl, tag, msg, time) {
    if (logEl.querySelector('.event-log-empty')) logEl.innerHTML = '';
    const line = el('div', { class: `log-line tag-${tag} log-line-enter` }, []);
    line.innerHTML = `<span class="log-time">${formatTime(time)}</span><span class="log-tag">${tag.toUpperCase()}</span><span class="log-msg">${escapeHtml(msg)}</span>`;
    logEl.appendChild(line);
    logEl.scrollTop = logEl.scrollHeight;
    // keep the log from growing unbounded
    while (logEl.children.length > 60) logEl.removeChild(logEl.firstChild);
  }

  function renderMatcherOutput(match, to) {
    const box = qs('#matcher-output');
    const chainStr = match.chain.map((r) => r.path === '' ? '(index)' : r.path).join(' → ');
    const params = Object.keys(to.params).length ? jsonPretty(to.params) : '{}';
    box.innerHTML = `
      <div class="kv-row"><span class="kv-key">pathname</span><span class="kv-val accent">${escapeHtml(to.path)}</span></div>
      <div class="kv-row"><span class="kv-key">chain</span><span class="kv-val">${escapeHtml(chainStr)}</span></div>
      <div class="kv-row"><span class="kv-key">params</span><span class="kv-val">&nbsp;</span></div>
    `;
    const jsonRow = el('div', { class: 'json-block', style: 'margin-top:8px;' });
    jsonRow.innerHTML = params;
    box.appendChild(jsonRow);
  }

  function renderRouteOutput(match) {
    const box = qs('#route-output');
    const leaf = match.chain[match.chain.length - 1];
    const isLazy = typeof leaf.component === 'function';
    box.innerHTML = `
      <div class="kv-row"><span class="kv-key">component</span><span class="kv-val">${escapeHtml(leaf.__componentName)}</span></div>
      <div class="kv-row"><span class="kv-key">kind</span><span class="kv-val">${isLazy ? 'lazy import()' : 'sync module'}</span></div>
      <div class="kv-row"><span class="kv-key">guard</span><span class="kv-val">${leaf.__hasGuard ? 'beforeEnter' : 'none'}</span></div>
    `;
  }

  function renderDomTree(diff, params) {
    const box = qs('#dom-tree-view');
    const chain = diff.preserved.concat(diff.mounted).map((s) => s.record);
    function renderChain(idx) {
      if (idx >= chain.length) return '';
      const r = chain[idx];
      const isLast = idx === chain.length - 1;
      let node = `<div class="tree-node tree-mount-in"><span class="tree-node-name">${escapeHtml(r.__componentName)}</span>`;
      if (isLast && Object.keys(params).length) {
        node += `<span class="tree-node-params">${escapeHtml(Object.entries(params).map(([k, v]) => `${k}=${v}`).join(', '))}</span>`;
      }
      node += `</div>`;
      if (!isLast) {
        node += `<div class="tree-children"><div class="tree-node"><span class="tree-node-tag">[data-drift-outlet]</span></div><div class="tree-children">${renderChain(idx + 1)}</div></div>`;
      }
      return node;
    }
    box.innerHTML = `<div class="tree-node"><span class="tree-node-tag">#app</span></div><div class="tree-children">${renderChain(0)}</div>`;
  }

  /* ------------------------------------------------------------------ */
  function setupMatcherSandbox() {
    const examples = [
      { label: 'Dynamic param', pattern: '/user/:id', url: '/user/42' },
      { label: 'Two params', pattern: '/post/:id/comment/:commentId', url: '/post/7/comment/9' },
      { label: 'Wildcard / splat', pattern: '/files/*', url: '/files/a/b/c.png' },
      { label: 'Index route', pattern: '/dashboard  (child path: "")', url: '/dashboard' }
    ];
    const list = qs('#matcher-examples');
    let active = 0;

    examples.forEach((ex, i) => {
      const item = el('button', { type: 'button', class: 'radio-opt' + (i === 0 ? ' is-checked' : ''), 'data-idx': i }, []);
      item.innerHTML = `<span class="radio-dot"></span><span><span class="radio-label">${escapeHtml(ex.label)}</span><br><span class="small mono">${escapeHtml(ex.pattern)}</span></span>`;
      item.addEventListener('click', () => { active = i; render(); qsa('.radio-opt', list).forEach((n, idx) => n.classList.toggle('is-checked', idx === i)); });
      list.appendChild(item);
    });

    function render() {
      const ex = examples[active];
      const patternPart = ex.pattern.split('  ')[0];
      const patternSegs = patternPart.split('/').filter(Boolean);
      const urlSegs = ex.url.split('/').filter(Boolean);
      const result = window.DriftSim.matchOwnPath(patternPart, urlSegs);

      const visual = qs('#matcher-visual');
      const patternRow = patternSegs.length
        ? patternSegs.map((s) => `<span class="badge" style="margin-right:6px;">${escapeHtml(s)}</span>`).join('')
        : `<span class="small">(empty — index route)</span>`;
      const urlRow = urlSegs.length
        ? urlSegs.map((s) => `<span class="badge badge-accent" style="margin-right:6px;">${escapeHtml(s)}</span>`).join('')
        : `<span class="small">(root)</span>`;

      visual.innerHTML = `
        <div><span class="small" style="text-transform:uppercase;letter-spacing:.06em;">pattern</span><br>${patternRow}</div>
        <div style="margin-top:10px;"><span class="small" style="text-transform:uppercase;letter-spacing:.06em;">url</span><br>${urlRow}</div>
        <div style="margin-top:10px;"><span class="small" style="text-transform:uppercase;letter-spacing:.06em;">result</span><br>
          ${result ? '<span class="badge badge-success">MATCH</span>' : '<span class="badge badge-error">NO MATCH</span>'}
        </div>
      `;
      qs('#matcher-params').innerHTML = result && Object.keys(result.params).length ? jsonPretty(result.params) : '{}';
    }
    render();
  }

  /* ------------------------------------------------------------------ */
  function setupQueryHash() {
    const input = qs('#qh-input');
    function render() {
      const { path, search, hash } = window.DriftSim.splitUrl(input.value.trim() || '/');
      qs('#qh-path').textContent = path;
      qs('#qh-hash').textContent = hash || '(none)';
      const query = window.DriftSim.parseQuery(search);
      qs('#qh-query').innerHTML = Object.keys(query).length ? jsonPretty(query) : '{}';
    }
    input.addEventListener('input', window.U.debounce(render, 120));
    render();
  }
})();
