(function (global) {
  'use strict';
  const { escapeHtml } = global.U;

  const KEYWORDS = /\b(export|class|function|const|let|var|if|else|return|for|while|new|typeof|void|await|async|interface|extends|private|public|readonly|static|import|from|type|this|null|undefined|instanceof|in|of|throw|try|catch)\b/g;

  function highlightLine(raw) {
    let line = escapeHtml(raw);
    // comments (// ...) — capture first to avoid re-processing inside
    const commentMatch = line.match(/(\/\/.*$)/);
    let comment = '';
    if (commentMatch) {
      comment = commentMatch[1];
      line = line.slice(0, commentMatch.index);
    }
    // strings
    line = line.replace(/(&#39;[^&]*?&#39;|&quot;[^&]*?&quot;)/g, '<span class="tok-str">$1</span>');
    // keywords
    line = line.replace(KEYWORDS, '<span class="tok-kw">$1</span>');
    if (comment) line += `<span class="tok-com">${comment}</span>`;
    return line || ' ';
  }

  function init(container, opts) {
    opts = opts || {};
    const files = global.SourceData;
    const order = ['Router.ts', 'Matcher.ts', 'Route.ts', 'History.ts', 'Link.ts', 'types.ts'];

    const tabs = document.createElement('div');
    tabs.className = 'code-tabs';
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', 'Router source files');

    const viewer = document.createElement('div');
    viewer.className = 'code-viewer';

    container.appendChild(tabs);
    container.appendChild(viewer);

    let current = opts.defaultFile || order[0];
    let pendingHighlight = null;

    order.forEach((name) => {
      const tab = document.createElement('button');
      tab.className = 'code-tab';
      tab.textContent = name;
      tab.setAttribute('role', 'tab');
      tab.addEventListener('click', () => selectFile(name));
      tabs.appendChild(tab);
    });

    function renderFile(name) {
      const file = files[name];
      viewer.innerHTML = '';
      const pre = document.createElement('pre');
      const lines = file.code.split('\n');
      lines.forEach((line, i) => {
        const lineEl = document.createElement('span');
        lineEl.className = 'code-line';
        lineEl.dataset.line = i + 1;
        lineEl.innerHTML = highlightLine(line);
        pre.appendChild(lineEl);
      });
      viewer.appendChild(pre);
    }

    function updateTabs() {
      Array.from(tabs.children).forEach((t) => t.classList.toggle('is-active', t.textContent === current));
    }

    function selectFile(name, highlightRange) {
      current = name;
      updateTabs();
      renderFile(name);
      if (highlightRange) applyHighlight(highlightRange);
      else if (pendingHighlight && pendingHighlight.file === name) applyHighlight(pendingHighlight.range);
    }

    function applyHighlight(range) {
      const [start, end] = range;
      Array.from(viewer.querySelectorAll('.code-line')).forEach((l) => {
        const n = Number(l.dataset.line);
        l.classList.toggle('is-highlighted', n >= start && n <= end);
      });
      const first = viewer.querySelector('.code-line.is-highlighted');
      if (first) first.scrollIntoView({ block: 'center', behavior: global.U.reducedMotion() ? 'auto' : 'smooth' });
    }

    /** Highlights the file/lines associated with a pipeline stage key (e.g. 'matcher', 'guards'). */
    function highlightGroup(groupKey) {
      for (const name of order) {
        const groups = files[name].groups || {};
        if (groups[groupKey]) {
          pendingHighlight = { file: name, range: groups[groupKey] };
          selectFile(name, groups[groupKey]);
          return true;
        }
      }
      return false;
    }

    selectFile(current);

    return { selectFile, highlightGroup, files };
  }

  global.SourceViewer = { init };
})(window);
