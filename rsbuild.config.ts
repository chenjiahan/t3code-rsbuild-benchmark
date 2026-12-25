import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { defineConfig, type RsbuildPluginAPI } from '@rsbuild/core';
import { pluginReact } from '@rsbuild/plugin-react';
import tailwind from '@tailwindcss/postcss';
import {
  generateThirdPartyLicenseManifest,
  thirdPartyLicensesPlugin,
} from './upstream/scripts/lib/third-party-licenses.ts';

const web = resolve(import.meta.dirname, 'upstream/apps/web');
const requireWeb = createRequire(resolve(web, 'package.json'));
const { tanstackRouter } = requireWeb('@tanstack/router-plugin/rspack');
const { rspack: gtCompiler } = requireWeb('@generaltranslation/compiler');
const production = process.env.NODE_ENV === 'production';
const sourceMap = process.env.T3CODE_WEB_SOURCEMAP !== '0';
const pdfVersion = requireWeb('pdfjs-dist/package.json').version;
const loader = resolve(import.meta.dirname, 'assets.cjs');

const licenseOptions = {
  bundleName: 'web',
  configFile: resolve(web, '../../third-party-licenses.config.json'),
  packageManifests: ['web', 'server', 'desktop'].map((bundle) => ({
    bundle,
    path: resolve(web, '..', bundle, 'package.json'),
  })),
};

export default defineConfig({
  plugins: [
    pluginReact({ reactCompiler: true }),
    {
      name: 't3-licenses',
      apply: 'build',
      setup(api: RsbuildPluginAPI) {
        api.processAssets({ stage: 'additional' }, async ({ sources, compilation }) => {
          const manifest = await generateThirdPartyLicenseManifest({
            ...licenseOptions,
            bundledModuleIds: Array.from(compilation.modules, (m) => m.nameForCondition()).filter(
              (id): id is string => !!id,
            ),
          });
          compilation.emitAsset(
            'third-party-licenses.json',
            new sources.RawSource(JSON.stringify(manifest)),
          );
        });
      },
    },
  ],
  // zip.js's CJS entry probes Node's url module. Its ESM sibling targets browsers.
  resolve: { alias: { '@zip.js/zip.js/index-native.cjs$': '@zip.js/zip.js/index-native.js' } },
  dev: { lazyCompilation: false },
  server: {
    setup({ action, server }) {
      if (action !== 'dev') return;
      // The pinned upstream hook only uses the Connect middleware API. It generates
      // the manifest on the first request and shares it across rebuilds.
      const configureServer = thirdPartyLicensesPlugin(licenseOptions).configureServer as (
        devServer: Pick<typeof server, 'middlewares'>,
      ) => void;
      configureServer(server);
    },
    host: '127.0.0.1',
    port: Number(process.env.WEB_PORT || 5733),
    strictPort: true,
    proxy: Object.fromEntries(
      ['/api', '/ws', '/oauth', '/.well-known', '/mcp'].map((prefix) => [
        prefix,
        {
          target: 'http://127.0.0.1:' + (process.env.BACKEND_PORT || 3773),
          changeOrigin: false,
          ws: prefix === '/ws' || prefix === '/api',
        },
      ]),
    ),
  },
  source: {
    entry: { index: './src/bootstrap.ts', 'epub-preview': './src/epubPreviewMain.tsx' },
    define: {
      'import.meta.env.APP_VERSION': JSON.stringify(requireWeb('./package.json').version),
      'import.meta.env.BASE_URL': '"/"',
      'import.meta.env.VITE_RELEASE_CHANNEL': '"stable"',
      'import.meta.env.DEV': JSON.stringify(!production),
      'import.meta.env': '({})',
    },
    include: [/[/\\]@pierre[/\\]diffs[/\\]dist[/\\]worker[/\\]worker\.js$/],
  },
  output: {
    sourceMap: production ? { js: sourceMap ? 'source-map' : false, css: sourceMap } : true,
    overrideBrowserslist: ['Chrome 111', 'Edge 111', 'Firefox 114', 'Safari 16.4', 'iOS 16.4'],
  },
  performance: { printFileSize: false },
  tools: {
    htmlPlugin(options, { entryName }) {
      options.templateContent = readFileSync(resolve(web, entryName + '.html'), 'utf8').replace(
        /<script type="module" src="\/src\/.*?<\/script>/,
        '',
      );
    },
    postcss: { postcssOptions: { plugins: [tailwind({ base: web, optimize: false })] } },
    bundlerChain(chain, { CHAIN_ID }) {
      chain.module.rule(CHAIN_ID.RULE.JS).resourceQuery({ not: [/^\?url\b/, /worker&url/] });
    },
    rspack: {
      // Keep the translation transform ahead of React Compiler in both modes.
      // Without it, opening a draft in development can cause a render loop.
      plugins: [tanstackRouter({ autoCodeSplitting: true }), gtCompiler()],
      module: {
        rules: [
          {
            test: /(?:pdfDocument|heicDecoder)\.ts$|fonts(?:-cjk)?[/\\]dist[/\\]index\.js$/,
            enforce: 'pre',
            loader,
          },
          {
            test: /pcmWorklet\.ts$/,
            resourceQuery: /worker&url/,
            type: 'asset/resource',
            loader,
            generator: { filename: 'assets/pcm-[contenthash:8].js' },
          },
          { resourceQuery: /^\?url\b/, type: 'asset/resource' },
          {
            test: /pdfjs-dist[/\\]wasm[/\\]/,
            resourceQuery: /url/,
            type: 'asset/resource',
            generator: { filename: `assets/pdfjs-${pdfVersion}/[name][ext]` },
          },
        ],
      },
    },
  },
});
