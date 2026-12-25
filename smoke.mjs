import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from './upstream/apps/web/node_modules/playwright/index.mjs';
import { withServer } from './server.mjs';

const dev = process.argv.includes('--dev');
await withServer(dev, async (origin, url) => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ locale: 'en-US' });
    const failures = [];
    let frames = 0;
    page.on('pageerror', (error) => {
      failures.push(error.message);
      console.error(error.message);
    });
    page.on('response', (response) => {
      const { origin: from, pathname } = new URL(response.url());
      if (from === origin && response.status() >= 400)
        failures.push(response.status() + ' ' + pathname);
    });
    page.on('websocket', (socket) => {
      if (new URL(socket.url()).pathname === '/ws') socket.on('framereceived', () => frames++);
    });

    await page.goto(url);
    const button = (name) => page.getByRole('button', { name, exact: true });
    await button('Start without an agent').click();
    await button('Start without a project').click();
    await page.waitForURL('**/draft/**');
    await button('Toggle terminal drawer').waitFor();
    await page.getByText('What should we work on?', { exact: true }).waitFor();
    await button('Settings').click();
    await page.getByRole('dialog', { name: 'Settings' }).waitFor();
    await button('Appearance').click();
    await page.waitForURL('**/settings/appearance');
    assert.ok(frames > 0, 'No T3 WebSocket messages');
    console.log('Paired, received WebSocket data, opened a scratch thread and settings.');

    const response = await page.request.get(origin + '/third-party-licenses.json');
    assert.equal(response.status(), 200);
    const manifest = await response.json();
    assert.equal(manifest.schemaVersion, 1);
    assert.ok(manifest.entries.some((entry) => entry.name === 'react'));
    console.log('Loaded the third-party license manifest.');

    if (!dev) {
      const assets = await readdir(resolve(import.meta.dirname, 'upstream/apps/web/dist/assets'));
      const worklet = assets.find((name) => /^pcm(?:Worklet)?-.*\.js$/.test(name));
      assert.ok(worklet, 'Missing audio worklet');
      await page.evaluate(async (file) => {
        const context = new AudioContext();
        try {
          await context.audioWorklet.addModule('/assets/' + file);
          new AudioWorkletNode(context, 't3-pcm-capture').disconnect();
        } finally {
          await context.close();
        }
      }, worklet);
      console.log('Loaded the audio worklet without accessing a microphone.');
    }
    await page.goto(origin + '/epub-preview.html');
    await page.getByText('The file is unavailable.', { exact: true }).waitFor();
    assert.deepEqual(failures, []);
    console.log('EPUB entry rendered. No uncaught page errors or local HTTP errors.');
  } finally {
    await browser.close();
  }
});
