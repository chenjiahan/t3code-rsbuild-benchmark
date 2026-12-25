# T3 Code with Rsbuild

Build the [T3 Code web app](https://github.com/pingdotgg/t3code/tree/f304b78764e71abc9ac0f2c4ed0fd8ce02abac6f/apps/web) with Rsbuild, run it against the original Node server, and compare production build times with the upstream Vite+ configuration.

This is an independent benchmark. It downloads a pinned checkout into `upstream/` and leaves the application source and its dependency lockfile intact. It targets the local web client. The desktop shell, mobile apps, hosted services and provider sign-in are outside the benchmark.

## Quick start

On a Unix-like system, use Node.js 26.14.0, pnpm 12.26.0 and Git. Allow several GB for the upstream monorepo and its dependencies. The scripts have been tested on macOS arm64.

```sh
pnpm install --frozen-lockfile
pnpm setup:app
pnpm build
pnpm start
```

Open the one-time pairing link printed by the server. Keep the link private. Choose **Start without an agent**, then **Start without a project** to open the composer. No model credentials are needed.

- `pnpm dev` starts Rsbuild with the same backend. Set `WEB_PORT` to override port 5733.
- `pnpm start` serves the most recent production build from `upstream/apps/web/dist` on a free loopback port. Both bundlers write to this directory.
- Both commands create a temporary home and sandbox for the server and discard them on shutdown. The backend uses a minimal PATH (`/usr/bin:/bin`) to avoid discovering local agent CLIs. Use Ctrl+C to stop. Use this checkout for testing only.

## Browser checks

```sh
pnpm install:browser
pnpm build
pnpm smoke
pnpm smoke:dev
```

The smoke test launches Chromium, pairs with the real server, checks WebSocket traffic, opens a scratch thread and settings, checks the third-party license manifest, and visits the EPUB preview without a document. The production check also loads the audio worklet without recording. It fails on uncaught page errors or local HTTP error responses. It never submits a prompt.

## Benchmark

```sh
pnpm bench
ROUNDS=3 T3CODE_WEB_SOURCEMAP=0 pnpm bench
```

The default run enables source maps, warms up each tool once, then alternates the starting tool across five measured pairs. Each sample uses a fresh Node process. Elapsed time includes CLI startup, configuration, compilation, minification, license generation and writing files. Installation, output inspection, server startup and browser checks are excluded. Filesystem and tool caches can remain warm. Stop other builds and the dev server first.

Read the median, minimum and maximum in milliseconds from the terminal. `results/latest.json` includes machine and tool versions, individual samples, file counts and byte totals. Each run replaces the previous report. Use `pnpm build:vite` for one upstream build or `pnpm build` for Rsbuild.

The two builds use the same checkout, HTML entries, app dependencies, React Compiler, translation compiler and source map switch. They use different integrations for JSX, CSS, workers, route splitting, asset emission and minification. Vite+ also has upstream-specific reporting and output checks. Treat the timings as an end-to-end comparison of these configurations. Do not publish the generated source maps.

## Integration

- [rsbuild.config.ts](rsbuild.config.ts) uses the upstream HTML templates, the Rspack plugins for TanStack Router and General Translation, React Compiler, Tailwind PostCSS and the upstream license generator. Both entries bundle workspace packages and third-party dependencies.
- The dev server uses T3 Code’s middleware to generate `/third-party-licenses.json` on the first request and reuse it until the server restarts. Production builds also inspect bundled modules and emit the manifest as a static file.
- [assets.cjs](assets.cjs) adapts the pinned source's PDF.js asset globs, HEIC decoder import, PCM worklet and font handling during compilation. PDF.js decoders retain their relative filenames. Recheck these adapters before changing the pinned revision.
- [server.mjs](server.mjs) starts the original T3 server. Development proxies HTTP and WebSocket requests through the frontend origin. Production serves the built files directly.

T3 Code belongs to its respective owners. See the upstream [license](https://github.com/pingdotgg/t3code/blob/f304b78764e71abc9ac0f2c4ed0fd8ce02abac6f/LICENSE) and [trademark policy](https://github.com/pingdotgg/t3code/blob/f304b78764e71abc9ac0f2c4ed0fd8ce02abac6f/TRADEMARK.md).
