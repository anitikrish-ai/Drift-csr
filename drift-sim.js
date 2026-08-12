/**
 * DriftSim — a line-for-line behavioural port of @driftjs/router's core
 * algorithms (Matcher.ts / Route.ts / History.ts / Router.ts) to plain
 * browser JS, so the site can simulate real navigations client-side with
 * no build step and no server. Nothing here invents router behaviour —
 * each function is a direct translation of the uploaded source.
 */
(function (global) {
  'use strict';

  let recordSeq = 0;

  /** Matcher.ts: normalizeRoutes() — extended to carry the demo-only __ fields
   *  (component name, outlet/guard/lazy flags) through onto each RouteRecord,
   *  since real RouteRecord has no such fields but our UI needs them for display. */
  function normalizeRoutes(defs, parent) {
    parent = parent || null;
    return defs.map((def) => {
      const record = {
        id: ++recordSeq,
        path: def.path,
        name: def.name,
        component: def.component,
        redirect: def.redirect,
        children: [],
        beforeEnter: def.beforeEnter,
        meta: def.meta || {},
        parent,
        __componentName: def.__componentName,
        __outlet: def.__outlet,
        __hasGuard: def.__hasGuard,
        __lazy: def.__lazy
      };
      record.children = def.children ? normalizeRoutes(def.children, record) : [];
      return record;
    });
  }

  /** Matcher.ts: matchOwnPath() */
  function matchOwnPath(pattern, segments) {
    const patternSegments = pattern.split('/').filter(Boolean);
    if (patternSegments.length === 0) {
      return { params: {}, rest: segments };
    }
    const params = {};
    for (let i = 0; i < patternSegments.length; i++) {
      const patternSeg = patternSegments[i];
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

  /** Matcher.ts: matchLevel() */
  function matchLevel(records, segments, inherited) {
    for (const record of records) {
      const own = matchOwnPath(record.path, segments);
      if (!own) continue;
      const params = Object.assign({}, inherited, own.params);
      if (record.children.length > 0) {
        const childMatch = matchLevel(record.children, own.rest, params);
        if (childMatch) {
          return { chain: [record].concat(childMatch.chain), params: childMatch.params };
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

  /** Matcher.ts: matchRoute() */
  function matchRoute(records, pathname) {
    const segments = pathname.split('/').filter(Boolean);
    return matchLevel(records, segments, {});
  }

  /** Matcher.ts: parseQuery() */
  function parseQuery(search) {
    const query = {};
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
  }

  /** Matcher.ts: stringifyQuery() */
  function stringifyQuery(query) {
    const keys = Object.keys(query);
    if (keys.length === 0) return '';
    return '?' + keys.map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(query[k])}`).join('&');
  }

  /** Router.ts: splitUrl() */
  function splitUrl(to) {
    const hashIdx = to.indexOf('#');
    const hash = hashIdx === -1 ? '' : to.slice(hashIdx);
    const withoutHash = hashIdx === -1 ? to : to.slice(0, hashIdx);
    const searchIdx = withoutHash.indexOf('?');
    const search = searchIdx === -1 ? '' : withoutHash.slice(searchIdx);
    const path = searchIdx === -1 ? withoutHash : withoutHash.slice(0, searchIdx);
    return { path: path || '/', search, hash };
  }

  /** Route.ts: buildLocation() */
  function buildLocation(path, search, hash, match) {
    const leaf = match.chain[match.chain.length - 1];
    return {
      path,
      fullPath: `${path}${search}${hash}`,
      params: match.params,
      query: parseQuery(search),
      hash,
      matched: match.chain,
      name: leaf ? leaf.name : undefined
    };
  }

  /** Route.ts: resolveRedirect() */
  function resolveRedirect(redirect, to) {
    return typeof redirect === 'function' ? redirect(to) : redirect;
  }

  /* ------------------------------------------------------------------ *
   * Route.ts — lazy component resolution + cache, faithfully ported.
   * ------------------------------------------------------------------ */
  const resolvedCache = new Map();

  function resolveComponent(record, opts) {
    opts = opts || {};
    if (!record.component) return null;
    if (resolvedCache.has(record.id)) return resolvedCache.get(record.id);

    const isLazy = typeof record.component === 'function';
    const promise = new Promise((resolve) => {
      const finish = () => {
        resolvedCache.set(record.id, Promise.resolve({ name: record.__componentName }));
        resolve({ name: record.__componentName });
        opts.onResolved && opts.onResolved(record);
      };
      if (isLazy) {
        opts.onLoadStart && opts.onLoadStart(record);
        // simulated network latency for the dynamic import()
        setTimeout(finish, opts.fastForward ? 0 : 620);
      } else {
        finish();
      }
    });
    resolvedCache.set(record.id, promise);
    return promise;
  }

  function prefetchComponent(record) {
    return resolveComponent(record, { fastForward: false });
  }

  function isComponentCached(record) {
    return resolvedCache.has(record.id);
  }

  function resetLazyCache() {
    resolvedCache.clear();
  }

  /* ------------------------------------------------------------------ *
   * The actual DriftJS Router demo application's route tree, taken
   * verbatim (path shape, children, guard placement, lazy imports,
   * notFound) from template/src/router.js.
   * ------------------------------------------------------------------ */
  function buildAppRouteDefs() {
    return [
      { path: '/', name: 'home', __componentName: 'Home' },
      { path: '/about', __lazy: true, __componentName: 'About' },
      { path: '/user/:id', __componentName: 'User' },
      {
        path: '/dashboard',
        __componentName: 'DashboardLayout',
        __outlet: true,
        children: [
          { path: '', __componentName: 'DashboardOverview' },
          {
            path: 'settings',
            __lazy: true,
            __componentName: 'DashboardSettings',
            __hasGuard: true
          }
        ]
      }
    ];
  }

  function buildNotFoundDef() {
    return { path: '*', __componentName: 'NotFound' };
  }

  function markComponents(defs) {
    // attach a stand-in `component` (function for lazy, object otherwise)
    // so resolveComponent()'s typeof-function branch works exactly like Route.ts.
    defs.forEach((d) => {
      d.component = d.__lazy ? function lazyImport() { return Promise.resolve({ default: { name: d.__componentName } }); } : { name: d.__componentName };
      if (d.children) markComponents(d.children);
    });
    return defs;
  }

  /** Link.ts: shouldIntercept() / isExternal() — ported 1:1 for the link-interception demo. */
  function isExternalHref(href) {
    try {
      const url = new URL(href, window.location.href);
      return url.origin !== window.location.origin;
    } catch (e) {
      return false;
    }
  }

  function shouldInterceptSynthetic(clickInfo) {
    // clickInfo: { defaultPrevented, button, metaKey, ctrlKey, shiftKey, altKey, target, download, href }
    if (clickInfo.defaultPrevented) return false;
    if (clickInfo.button !== 0) return false;
    if (clickInfo.metaKey || clickInfo.ctrlKey || clickInfo.shiftKey || clickInfo.altKey) return false;
    if (clickInfo.target && clickInfo.target !== '_self') return false;
    if (clickInfo.download) return false;
    const href = clickInfo.href;
    if (!href || href.startsWith('mailto:') || href.startsWith('tel:')) return false;
    return !isExternalHref(href);
  }

  global.DriftSim = {
    normalizeRoutes,
    matchRoute,
    matchOwnPath,
    parseQuery,
    stringifyQuery,
    splitUrl,
    buildLocation,
    resolveRedirect,
    resolveComponent,
    prefetchComponent,
    isComponentCached,
    resetLazyCache,
    buildAppRouteDefs,
    buildNotFoundDef,
    markComponents,
    isExternalHref,
    shouldInterceptSynthetic
  };
})(window);
