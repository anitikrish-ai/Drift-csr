# DriftJS Router — Interactive Technical Experience

A static, three-page interactive laboratory for `@driftjs/router`, built from
the uploaded implementation as source of truth (`packages/router/*.ts`,
`docs/ROUTER.md`, `template/src/router.js`).

## Run it

No build step. Any static file server works:

```bash
python3 -m http.server 8000
# then open http://localhost:8000/
```

Or just open `index.html` directly in a browser — nothing here calls a
backend, a database, or an API.

## Pages

- `index.html` — Router Overview: hero, live routing pipeline, route
  matching visualizer, query/hash decomposition.
- `architecture.html` — Inside the Router: interactive architecture diagram,
  source-code explorer, nested-outlet + route-chain diff, the
  not-a-virtual-DOM explanation.
- `playground.html` — Router Playground: route tree, live application view,
  navigation event stream, guard playground, lazy loading/prefetch, history
  & scroll restoration, link interception, hash/history mode toggle, 404.

## Structure

```
css/  base.css        design tokens, reset, typography
      layout.css       header/footer/shell
      components.css   panels, pipeline, code viewer, logs, trees…
      animations.css   keyframes, reveal/transition classes
      responsive.css   breakpoint overrides

js/   drift-sim.js         line-for-line port of Matcher.ts/Route.ts's pure functions
      drift-router-app.js  port of DriftRouter.transition() orchestration
      source-data.js       verbatim excerpts of the uploaded router source
      source-viewer.js     tabbed code explorer + line highlighting
      pipeline.js          the URL→Matcher→…→DOM pipeline widget
      utilities.js         small DOM/format helpers
      app.js               shared shell (nav, shortcuts, copy buttons)
      overview.js / architecture.js / playground.js   per-page wiring
```

Every navigation, guard result, lazy import, and history entry shown on
these pages runs through the same ported matching/guard/resolve/diff logic
as the real router — nothing is a static mockup.

## Deploying with real (non-hash) URLs

The playground's simulated "history mode" is illustrative only — it never
touches the real browser URL, so this site itself needs no server
configuration to run. If you later wire a *real* DriftJS app with
`mode: 'history'` to a static host, configure the host to serve
`index.html` for unmatched paths (Netlify `_redirects`, Vercel rewrites,
nginx `try_files`, etc.) — the router package itself has no server
dependency.

## Customizing

All colors, type, spacing, and motion timing live in `css/base.css` as CSS
custom properties — change a value there and it propagates everywhere.
