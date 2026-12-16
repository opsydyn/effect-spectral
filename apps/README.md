# Example applications

To try the published 0.1.0 package in your own application, follow the [first endpoint example](../packages/effect-spectral/README.md#install). The demos below use the workspace build.

[Browse the Record Library showcase](https://opsydyn.github.io/effect-spectral/) without running a server. Compare a [new required query parameter](https://opsydyn.github.io/effect-spectral/preview-1.html) with a [removed endpoint](https://opsydyn.github.io/effect-spectral/preview-2.html).

Run `bun moon run dev-app:pages` to generate the read-only examples in `reports/pages/`. Open `index.html` there. The Pages workflow publishes that directory from a fresh checkout of main. Only the public fixtures and selected documentation screenshots feed the examples. Use the development server for search and refresh.

Run `bun moon run dev-app:dev` from the repository root to build the library and serve the [Record Library demo](http://127.0.0.1:43980/docs/quality). The development task opts into diagnostics. The server defaults to production mode when started without NODE_ENV. See the [workspace guide](../README.md) for setup.
