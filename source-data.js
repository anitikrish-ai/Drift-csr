(function (global) {
  'use strict';

  // Excerpts are taken verbatim (trimmed for length) from the uploaded
  // packages/router/*.ts files. `hi` ranges (1-indexed, inclusive) are the
  // lines highlighted when a given architecture/pipeline node is selected.

  const FILES = {
    'Router.ts': {
      path: 'packages/router/Router.ts',
      groups: { router: [1, 200], guards: [46, 58], mount: [93, 108] },
      code:
`export class DriftRouter {
  private readonly records: RouteRecord[];
  private readonly notFoundRecord: RouteRecord | null;
  private readonly history: DriftHistory;
  private readonly root: HTMLElement;
  private readonly beforeEachGuards: RouteGuard[] = [];
  private active: ActiveSegment[] = [];
  private location: RouteLocation | null = null;
  private navId = 0;

  constructor(private readonly options: RouterOptions) {
    this.records = normalizeRoutes(options.routes);
    this.notFoundRecord = options.notFound
      ? normalizeRoutes([options.notFound])[0]!
      : null;
    this.history = new DriftHistory(options.mode ?? 'history', options.base ?? '');
    this.root = resolveRoot(options.root);

    this.unlistenHistory = this.history.listen((loc, action) => {
      if (action === 'pop') {
        void this.transition(loc.path, loc.search, loc.hash, { fromPop: true });
      }
    });

    this.uninstallLinks = options.linkInterception !== false
      ? installLinkInterception(this)
      : null;

    const initial = this.history.current();
    void this.transition(initial.path, initial.search, initial.hash, { initial: true });
  }

  public push(to: string, opts: NavigationOptions = {}): Promise<void> {
    const { path, search, hash } = splitUrl(to);
    return this.transition(path, search, hash, { replace: opts.replace ?? false });
  }

  private async transition(path: string, search: string, hash: string, opts: TransitionOptions = {}) {
    const myNav = ++this.navId;
    const match = matchRoute(this.records, path) ?? this.matchNotFound();
    if (!match) return; // No route and no 404 configured: leave the current view as-is.

    const to = buildLocation(path, search, hash, match);
    const from = this.location;

    const guards: RouteGuard[] = [
      ...this.beforeEachGuards,
      ...match.chain
        .filter((r): r is RouteRecord & { beforeEnter: RouteGuard } => !!r.beforeEnter)
        .map((r) => r.beforeEnter)
    ];
    for (const guard of guards) {
      const result = await guard(to, from);
      if (myNav !== this.navId) return; // A newer navigation started while we awaited.
      if (result === false) return;
      if (typeof result === 'string') return void this.push(result, { replace: true });
      if (result && typeof result === 'object') {
        return void this.push(result.path, { replace: result.replace ?? true });
      }
    }

    const redirecting = match.chain.find((r) => r.redirect);
    if (redirecting) {
      return void this.push(resolveRedirect(redirecting.redirect!, to), { replace: true });
    }

    const components = await Promise.all(
      match.chain.map((record) => resolveComponent(record) ?? Promise.resolve(null))
    );
    if (myNav !== this.navId) return;

    if (!opts.initial && !opts.fromPop) {
      this.saveScroll();
      if (opts.replace) this.history.replace(path, search, hash);
      else this.history.push(path, search, hash);
    }

    this.render(match.chain, components);
    this.location = to;
    for (const hook of this.afterEachHooks) hook(to, from);
    this.applyScroll(to, from, opts.fromPop ?? false);
  }

  private render(chain: RouteRecord[], components: Array<DriftJSComponent | null>): void {
    let divergeAt = 0;
    while (
      divergeAt < this.active.length &&
      divergeAt < chain.length &&
      this.active[divergeAt]!.record === chain[divergeAt]
    ) {
      divergeAt++;
    }
    this.unmountFrom(divergeAt);

    let parentElement = divergeAt === 0
      ? this.root
      : (this.active[divergeAt - 1]!.outletElement ?? this.active[divergeAt - 1]!.element);

    for (let i = divergeAt; i < chain.length; i++) {
      const record = chain[i]!;
      const component = components[i];
      if (!component) continue;

      const vm = mount(component, parentElement);
      const outletElement = parentElement.querySelector<HTMLElement>('[data-drift-outlet]');
      this.active.push({ record, vm, element: parentElement, outletElement });
      parentElement = outletElement ?? parentElement;
    }
  }
}`
    },

    'Matcher.ts': {
      path: 'packages/router/Matcher.ts',
      groups: { matcher: [1, 90] },
      code:
`function matchOwnPath(pattern: string, segments: string[]) {
  const patternSegments = pattern.split('/').filter(Boolean);

  if (patternSegments.length === 0) {
    // Index route ("" or "/"): matches without consuming any segments.
    return { params: {}, rest: segments };
  }

  const params: RouteParams = {};
  for (let i = 0; i < patternSegments.length; i++) {
    const patternSeg = patternSegments[i]!;

    if (patternSeg === '*') {
      params['*'] = segments.slice(i).join('/');
      return { params, rest: [] };
    }

    const seg = segments[i];
    if (seg === undefined) return null;

    if (patternSeg.startsWith(':')) {
      params[patternSeg.slice(1)] = decodeURIComponent(seg);
    } else if (patternSeg !== seg) {
      return null;
    }
  }

  return { params, rest: segments.slice(patternSegments.length) };
}

function matchLevel(records: RouteRecord[], segments: string[], inherited: RouteParams) {
  for (const record of records) {
    const own = matchOwnPath(record.path, segments);
    if (!own) continue;

    const params = { ...inherited, ...own.params };

    if (record.children.length > 0) {
      const childMatch = matchLevel(record.children, own.rest, params);
      if (childMatch) {
        return { chain: [record, ...childMatch.chain], params: childMatch.params };
      }
      if (own.rest.length === 0 && record.component) {
        return { chain: [record], params };
      }
      continue;
    }

    if (own.rest.length === 0) {
      return { chain: [record], params };
    }
  }
  return null;
}

export function matchRoute(records: RouteRecord[], pathname: string): MatchResult | null {
  const segments = pathname.split('/').filter(Boolean);
  return matchLevel(records, segments, {});
}

export function parseQuery(search: string): Record<string, string> {
  const query: Record<string, string> = {};
  const normalized = search.startsWith('?') ? search.slice(1) : search;
  if (!normalized) return query;
  for (const pair of normalized.split('&')) {
    if (!pair) continue;
    const eq = pair.indexOf('=');
    const key = decodeURIComponent(eq === -1 ? pair : pair.slice(0, eq));
    const value = eq === -1 ? '' : decodeURIComponent(pair.slice(eq + 1));
    query[key] = value;
  }
  return query;
}`
    },

    'Route.ts': {
      path: 'packages/router/Route.ts',
      groups: { resolve: [1, 60] },
      code:
`const resolvedCache = new WeakMap<RouteRecord, Promise<DriftJSComponent>>();

/**
 * Resolves a route record's \`component\` into a \`DriftJSComponent\`, transparently
 * awaiting lazy \`() => import('./Page.drift')\` loaders exactly once per record
 * (the resulting promise is cached so repeated visits/prefetches are free).
 */
export function resolveComponent(record: RouteRecord): Promise<DriftJSComponent> | null {
  if (!record.component) return null;

  const cached = resolvedCache.get(record);
  if (cached) return cached;

  const promise = (async (): Promise<DriftJSComponent> => {
    const comp = record.component!;
    const loaded = typeof comp === 'function' ? await comp() : comp;
    return 'default' in loaded ? loaded.default : loaded;
  })();

  resolvedCache.set(record, promise);
  return promise;
}

/** Eagerly kicks off (and caches) a lazy component's import without mounting it. */
export function prefetchComponent(record: RouteRecord): void {
  void resolveComponent(record);
}

export function buildLocation(
  path: string, search: string, hash: string, match: MatchResult
): RouteLocation {
  const leaf = match.chain[match.chain.length - 1];
  return {
    path,
    fullPath: \`\${path}\${search}\${hash}\`,
    params: match.params,
    query: Object.fromEntries(new URLSearchParams(search)),
    hash,
    matched: match.chain,
    name: leaf?.name
  };
}`
    },

    'History.ts': {
      path: 'packages/router/History.ts',
      groups: { history: [1, 90] },
      code:
`export class DriftHistory {
  private readonly scrollPositions = new Map<number, ScrollPosition>();
  private listeners = new Set<HistoryListener>();
  private currentKey: number;

  constructor(private readonly mode: RoutingMode = 'history', private readonly base = '') {
    this.currentKey = this.readKey() ?? this.nextKey();
    window.addEventListener(this.mode === 'hash' ? 'hashchange' : 'popstate', this.popHandler);
  }

  public current(): HistoryLocation {
    if (this.mode === 'hash') {
      const raw = window.location.hash.slice(1) || '/';
      const searchIdx = raw.indexOf('?');
      const path = searchIdx === -1 ? raw : raw.slice(0, searchIdx);
      const search = searchIdx === -1 ? '' : raw.slice(searchIdx);
      return { path: this.stripBase(path || '/'), search, hash: '' };
    }
    return {
      path: this.stripBase(window.location.pathname),
      search: window.location.search,
      hash: window.location.hash
    };
  }

  /** Pushes a new history entry, updating the URL without a page reload. */
  public push(path: string, search = '', hash = ''): void {
    const key = this.nextKey();
    const url = this.buildUrl(path, search, hash);
    if (this.mode === 'hash') {
      window.location.hash = url.slice(1);
    } else {
      window.history.pushState({ __driftKey: key }, '', url);
    }
    this.currentKey = key;
    this.emit(this.current(), 'push');
  }

  /** Replaces the current history entry in place. */
  public replace(path: string, search = '', hash = ''): void {
    const url = this.buildUrl(path, search, hash);
    window.history.replaceState({ __driftKey: this.currentKey }, '', url);
    this.emit(this.current(), 'replace');
  }

  public back(): void { window.history.back(); }
  public forward(): void { window.history.forward(); }
  public go(delta: number): void { window.history.go(delta); }

  public saveScroll(position: ScrollPosition): void {
    this.scrollPositions.set(this.currentKey, position);
  }

  public getSavedScroll(): ScrollPosition | null {
    return this.scrollPositions.get(this.currentKey) ?? null;
  }

  private handlePop(): void {
    this.currentKey = this.readKey() ?? this.nextKey();
    this.emit(this.current(), 'pop');
  }
}`
    },

    'Link.ts': {
      path: 'packages/router/Link.ts',
      groups: { link: [1, 60] },
      code:
`/**
 * Decides whether a click on an anchor should be intercepted for client-side
 * navigation. Mirrors the standard rules browsers/users expect: modifier
 * clicks, middle-click, target="_blank", download, and cross-origin links
 * all fall through to native browser handling.
 */
export function shouldIntercept(event: MouseEvent, anchor: HTMLAnchorElement): boolean {
  if (event.defaultPrevented) return false;
  if (event.button !== 0) return false; // Only left-click.
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
  if (anchor.target && anchor.target !== '_self') return false;
  if (anchor.hasAttribute('download')) return false;

  const href = anchor.getAttribute('href');
  if (!href || href.startsWith('mailto:') || href.startsWith('tel:')) return false;

  return !isExternal(anchor);
}

export function isExternal(anchor: HTMLAnchorElement): boolean {
  return anchor.origin !== window.location.origin;
}

export function installLinkInterception(
  router: DriftRouter,
  root: Document | HTMLElement = document
): () => void {
  const handler = (event: MouseEvent): void => {
    const target = event.target as HTMLElement | null;
    const anchor = target?.closest<HTMLAnchorElement>('a[data-drift-link]') ?? null;
    if (!anchor || !shouldIntercept(event, anchor)) return;

    const href = anchor.getAttribute('href');
    if (!href) return;

    event.preventDefault();
    const to = href.startsWith(window.location.origin)
      ? href.slice(window.location.origin.length)
      : href;

    if (anchor.hasAttribute('data-drift-replace')) void router.replace(to);
    else void router.push(to);
  };

  root.addEventListener('click', handler as EventListener);
  return () => root.removeEventListener('click', handler as EventListener);
}`
    },

    'types.ts': {
      path: 'packages/router/types.ts',
      groups: { route: [1, 60] },
      code:
`export interface RouteDefinition {
  path: string;
  name?: string | undefined;
  component?: RouteComponent | undefined;
  redirect?: string | ((to: RouteLocation) => string) | undefined;
  children?: RouteDefinition[];
  beforeEnter?: RouteGuard | undefined;
  meta?: Record<string, unknown>;
}

export interface RouteRecord {
  id: number;
  path: string;
  children: RouteRecord[];
  beforeEnter?: RouteGuard | undefined;
  meta: Record<string, unknown>;
  parent: RouteRecord | null;
}

export interface RouteLocation {
  path: string;
  fullPath: string;
  params: RouteParams;
  query: RouteQuery;
  hash: string;
  matched: RouteRecord[];
  name?: string | undefined;
}

export type GuardResult = boolean | string | RouteLocationInput | void;

export interface RouterOptions {
  routes: RouteDefinition[];
  root?: HTMLElement | string;
  mode?: RoutingMode;               // 'history' | 'hash'
  base?: string;
  notFound?: RouteDefinition;
  scrollBehavior?: 'auto' | 'manual' | ScrollBehaviorHandler;
  linkInterception?: boolean;
}`
    }
  };

  global.SourceData = FILES;
})(window);
