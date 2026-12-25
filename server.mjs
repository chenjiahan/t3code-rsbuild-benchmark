import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { access, mkdtemp, rm, mkdir } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = import.meta.dirname;
const web = resolve(root, 'upstream/apps/web');
const host = '127.0.0.1';

async function freePort() {
  const listener = createServer().listen(0, host);
  await once(listener, 'listening');
  const { port } = listener.address();
  await new Promise((resolve) => listener.close(resolve));
  return port;
}

function pairingToken(child) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error('T3 did not announce a pairing link')),
      45000,
    );
    child.once('exit', (code) => {
      clearTimeout(timeout);
      reject(new Error('T3 stopped before pairing, exit code ' + code));
    });
    let output = '';
    child.stdout.on('data', (buffer) => {
      output = (output + buffer).slice(-16384);
      const match = output.match(/\/pair#token=([\w.%~-]+)/);
      if (match) {
        clearTimeout(timeout);
        resolve(match[1]);
      }
    });
  });
}

export async function withServer(dev, run) {
  if (!dev) await access(resolve(web, 'dist/index.html'));
  const port = await freePort();
  const base = await mkdtemp(join(tmpdir(), 't3-rsbuild-'));
  const project = join(base, 'sandbox');
  await mkdir(project);
  const home = join(base, 'data');
  const server = spawn(
    process.execPath,
    [
      resolve(root, 'upstream/apps/server/src/bin.ts'),
      'serve',
      '--base-dir',
      home,
      '--host',
      host,
      '--port',
      String(port),
    ],
    {
      cwd: project,
      stdio: ['ignore', 'pipe', 'inherit'],
      env: {
        PATH: '/usr/bin:/bin',
        HOME: base,
        T3CODE_HOME: home,
        NO_COLOR: '1',
        DO_NOT_TRACK: '1',
      },
    },
  );
  const exit = once(server, 'exit');
  let frontend;
  const stop = () => server.kill('SIGTERM');
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  try {
    const token = await pairingToken(server);
    if (dev) {
      process.env.NODE_ENV = 'development';
      process.env.BACKEND_PORT = String(port);
      process.chdir(web);
      const { createRsbuild } = await import('@rsbuild/core');
      const { default: config } = await import('./rsbuild.config.ts');
      const rsbuild = await createRsbuild({ cwd: web, config });
      frontend = await rsbuild.startDevServer();
    }
    const origin = 'http://' + host + ':' + (frontend?.port ?? port);
    await run(origin, origin + '/pair#token=' + token, exit);
  } finally {
    process.off('SIGINT', stop);
    process.off('SIGTERM', stop);
    stop();
    const timer = setTimeout(() => server.kill('SIGKILL'), 5000);
    await exit;
    clearTimeout(timer);
    await frontend?.server.close();
    await rm(base, { recursive: true, force: true, maxRetries: 6 });
  }
}

if (import.meta.main) {
  await withServer(process.argv.includes('--dev'), async (_, url, exit) => {
    console.log('Open this temporary pairing link in your browser. Keep it private.\n' + url);
    console.log('Press Ctrl+C to stop and discard this session.');
    await exit;
  });
}
