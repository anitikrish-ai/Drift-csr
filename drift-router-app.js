/**
 * DriftRouterSim — mirrors DriftRouter.transition() (Router.ts) step for
 * step: match -> beforeEach + beforeEnter guards -> redirect check ->
 * resolve components (parallel, lazy-cached) -> diff active chain against
 * the new one (shared-prefix preserved) -> commit history -> scroll.
 */
(function (global) {
  'use strict';
  const Sim = global.DriftSim;

  function DriftRouterSim(options) {
    this.mode = options.mode || 'history';
    this.base = options.base || '';
    this.defs = Sim.markComponents(options.routes);
    this.records = Sim.normalizeRoutes(this.defs);
    this.notFoundRecord = options.notFound ? Sim.normalizeRoutes([Sim.markComponents([options.notFound])[0]])[0] : null;

    this.beforeEachGuards = [];
    this.active = []; // [{record, params}]
    this.location = null;
    this.navId = 0;
    this.scrollBehavior = options.scrollBehavior || 'auto';
    this.savedScroll = new Map();
    this.historyStack = []; // [{fullPath}]
    this.historyIndex = -1;

    this.hooks = Object.assign({
      onStage: () => {}, onLog: () => {}, onGuard: () => {}, onLazyStart: () => {},
      onLazyDone: () => {}, onMount: () => {}, onUnmount: () => {}, onCommit: () => {},
      onScroll: () => {}, onCancelled: () => {}, onRedirect: () => {}, onHistory: () => {},
      onMatch: () => {}
    }, options.hooks || {});

    // configurable simulated guard: 'allow' | 'cancel' | 'redirect'
    this.guardMode = 'allow';
    this.guardRedirectTo = '/';

    if (options.autoStart !== false) {
      this.transition(options.initialPath || '/', '', '', { initial: true, fastForward: true });
    }
  }

  DriftRouterSim.prototype.log = function (tag, msg) {
    this.hooks.onLog(tag, msg, new Date());
  };

  DriftRouterSim.prototype.matchNotFound = function () {
    return this.notFoundRecord ? { chain: [this.notFoundRecord], params: {} } : null;
  };

  DriftRouterSim.prototype.resolve = function (to) {
    const { path, search, hash } = Sim.splitUrl(to);
    const match = Sim.matchRoute(this.records, path) || this.matchNotFound();
    return match ? Sim.buildLocation(path, search, hash, match) : null;
  };

  DriftRouterSim.prototype.prefetch = function (to) {
    const { path } = Sim.splitUrl(to);
    const match = Sim.matchRoute(this.records, path) || this.matchNotFound();
    if (!match) return Promise.resolve();
    return Promise.all(match.chain.map((r) => Sim.prefetchComponent(r)));
  };

  DriftRouterSim.prototype.push = function (to, opts) {
    opts = opts || {};
    const { path, search, hash } = Sim.splitUrl(to);
    return this.transition(path, search, hash, { replace: !!opts.replace });
  };

  DriftRouterSim.prototype.replace = function (to) {
    return this.push(to, { replace: true });
  };

  DriftRouterSim.prototype.back = function () {
    if (this.historyIndex <= 0) return;
    this.historyIndex--;
    const entry = this.historyStack[this.historyIndex];
    const { path, search, hash } = Sim.splitUrl(entry.fullPath);
    this.transition(path, search, hash, { fromPop: true });
  };

  DriftRouterSim.prototype.forward = function () {
    if (this.historyIndex >= this.historyStack.length - 1) return;
    this.historyIndex++;
    const entry = this.historyStack[this.historyIndex];
    const { path, search, hash } = Sim.splitUrl(entry.fullPath);
    this.transition(path, search, hash, { fromPop: true });
  };

  DriftRouterSim.prototype.beforeEach = function (guard) {
    this.beforeEachGuards.push(guard);
    return () => {
      const i = this.beforeEachGuards.indexOf(guard);
      if (i !== -1) this.beforeEachGuards.splice(i, 1);
    };
  };

  DriftRouterSim.prototype._syntheticGuard = function (to, from) {
    // Stands in for `/dashboard/settings`'s real beforeEnter — the UI's
    // guard playground controls what it returns, exactly like swapping in
    // real auth logic per docs/ROUTER.md.
    this.log('guard', `beforeEnter ${to.fullPath}`);
    if (this.guardMode === 'cancel') return false;
    if (this.guardMode === 'redirect') return this.guardRedirectTo;
    return true;
  };

  DriftRouterSim.prototype.transition = async function (path, search, hash, opts) {
    opts = opts || {};
    const myNav = ++this.navId;
    this.hooks.onStage('url', { path, search, hash });
    this.log('start', `NAVIGATION START`);
    this.log('start', `URL ${path}${search}${hash}`);

    await tick(opts.fastForward);
    this.hooks.onStage('matcher');
    const match = Sim.matchRoute(this.records, path) || this.matchNotFound();
    if (!match) {
      this.log('error', `NO MATCH — navigation abandoned (no notFound configured)`);
      this.hooks.onCancelled('no-match');
      return;
    }
    match.chain.forEach((r) => this.log('match', `MATCH ${r.path === '' ? '(index)' : r.path}`));

    const to = Sim.buildLocation(path, search, hash, match);
    const from = this.location;
    this.hooks.onMatch(match, to);

    await tick(opts.fastForward);
    this.hooks.onStage('route');

    // ---- guards: beforeEach (global) first, then beforeEnter root->leaf ----
    await tick(opts.fastForward);
    this.hooks.onStage('router');
    const guardedRecord = match.chain.find((r) => r.__hasGuard);
    const guards = this.beforeEachGuards.slice();
    if (guardedRecord) guards.push((t, f) => this._syntheticGuard(t, f));

    for (const guard of guards) {
      this.hooks.onGuard('running');
      const result = await guard(to, from);
      if (myNav !== this.navId) return;
      if (result === false) {
        this.log('guard', 'GUARD CANCELLED — URL and DOM unchanged');
        this.hooks.onGuard('cancelled');
        this.hooks.onCancelled('guard');
        return;
      }
      if (typeof result === 'string') {
        this.log('redirect', `REDIRECT -> ${result}`);
        this.hooks.onGuard('redirect', result);
        this.hooks.onRedirect(result);
        return void this.push(result, { replace: true });
      }
      this.hooks.onGuard('allowed');
    }
    this.log('guard', guards.length ? 'GUARD ALLOWED' : 'GUARD (none registered)');

    // ---- redirect route ----
    const redirecting = match.chain.find((r) => r.redirect);
    if (redirecting) {
      const target = Sim.resolveRedirect(redirecting.redirect, to);
      this.log('redirect', `REDIRECT -> ${target}`);
      this.hooks.onRedirect(target);
      return void this.push(target, { replace: true });
    }

    // ---- resolve components (parallel, lazy-cached) ----
    await tick(opts.fastForward);
    this.hooks.onStage('resolve');
    const components = await Promise.all(match.chain.map((record) => {
      const wasCached = Sim.isComponentCached(record);
      if (typeof record.component === 'function' && !wasCached) this.hooks.onLazyStart(record);
      const p = Sim.resolveComponent(record, { fastForward: opts.fastForward });
      return p ? p.then((c) => {
        this.log('resolve', `RESOLVE ${record.__componentName}${wasCached ? ' (cache hit)' : (typeof record.component === 'function' ? ' (import resolved)' : '')}`);
        this.hooks.onLazyDone(record, wasCached);
        return c;
      }) : Promise.resolve(null);
    }));
    if (myNav !== this.navId) return;

    // ---- commit: history + scroll bookkeeping ----
    if (!opts.initial && !opts.fromPop) {
      this.saveScroll();
      this.commitHistory(to.fullPath, !!opts.replace);
    } else if (opts.initial) {
      this.commitHistory(to.fullPath, false);
    }

    // ---- mount: diff active chain vs new chain, preserve shared prefix ----
    await tick(opts.fastForward);
    this.hooks.onStage('mount');
    const diff = this.render(match.chain);

    this.location = to;
    this.hooks.onCommit(to, from, diff);

    await tick(opts.fastForward);
    this.hooks.onStage('runtime');
    diff.mounted.forEach((seg) => this.log('mount', `MOUNT ${seg.record.__componentName}`));
    if (diff.outletFound) this.log('mount', 'OUTLET FOUND');

    await tick(opts.fastForward);
    this.hooks.onStage('dom');
    this.log('done', 'NAVIGATION COMPLETE');

    this.applyScroll(to, from, !!opts.fromPop);
  };

  DriftRouterSim.prototype.render = function (chain) {
    let divergeAt = 0;
    while (
      divergeAt < this.active.length &&
      divergeAt < chain.length &&
      this.active[divergeAt].record === chain[divergeAt]
    ) {
      divergeAt++;
    }
    const removed = this.active.slice(divergeAt);
    removed.forEach((seg) => this.hooks.onUnmount(seg));
    this.active.length = divergeAt;

    const mounted = [];
    let outletFound = false;
    for (let i = divergeAt; i < chain.length; i++) {
      const record = chain[i];
      const seg = { record, isOutletChild: i > 0 };
      this.active.push(seg);
      mounted.push(seg);
      this.hooks.onMount(seg, i);
      if (record.__outlet) outletFound = true;
    }
    return {
      preserved: this.active.slice(0, divergeAt),
      removed,
      mounted,
      divergeAt,
      outletFound
    };
  };

  DriftRouterSim.prototype.commitHistory = function (fullPath, replace) {
    if (replace && this.historyIndex >= 0) {
      this.historyStack[this.historyIndex] = { fullPath };
    } else {
      this.historyStack = this.historyStack.slice(0, this.historyIndex + 1);
      this.historyStack.push({ fullPath });
      this.historyIndex = this.historyStack.length - 1;
    }
    this.hooks.onHistory(this.historyStack, this.historyIndex, replace ? 'replace' : 'push');
  };

  DriftRouterSim.prototype.saveScroll = function () {
    if (this.historyIndex >= 0) {
      this.savedScroll.set(this.historyIndex, this.hooks.onScroll('save') || 0);
    }
  };

  DriftRouterSim.prototype.applyScroll = function (to, from, isPop) {
    if (this.scrollBehavior === 'manual') return;
    if (isPop) {
      const saved = this.savedScroll.get(this.historyIndex);
      if (saved !== undefined) {
        this.hooks.onScroll('restore', saved);
        return;
      }
    }
    this.hooks.onScroll('top');
  };

  function tick(fast) {
    return new Promise((r) => setTimeout(r, fast ? 0 : 260));
  }

  global.DriftRouterSim = DriftRouterSim;
})(window);
