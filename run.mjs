import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { resolve } from 'node:path';

const root = import.meta.dirname;
const cwd = resolve(root, 'upstream/apps/web');
const dist = resolve(cwd, 'dist');
const command = process.argv[2];
const sourceMap = process.env.T3CODE_WEB_SOURCEMAP !== '0';
const tools = {
  rsbuild: [
    resolve(root, 'node_modules/@rsbuild/core/bin/rsbuild.js'),
    'build',
    '--config',
    resolve(root, 'rsbuild.config.ts'),
    '--config-loader',
    'native',
  ],
  vite: ['node_modules/vite-plus/bin/vp', 'build'],
};

function build(tool, log) {
  const start = performance.now();
  try {
    execFileSync(process.execPath, tools[tool], {
      cwd,
      stdio: log ? 'pipe' : 'inherit',
      maxBuffer: 16 * 1024 * 1024,
      env: { ...process.env, NODE_ENV: 'production', T3CODE_WEB_SOURCEMAP: sourceMap ? '1' : '0' },
    });
  } catch (err) {
    if (log) process.stderr.write(String(err.stdout) + String(err.stderr));
    throw err;
  }
  const ms = Math.round(performance.now() - start);
  for (const name of ['index.html', 'epub-preview.html', 'third-party-licenses.json']) {
    if (!statSync(resolve(dist, name)).size) throw new Error('Empty output: ' + name);
  }
  const files = readdirSync(dist, { recursive: true, withFileTypes: true }).filter((f) =>
    f.isFile(),
  );
  const bytes = (pattern) =>
    files
      .filter((f) => pattern.test(f.name))
      .reduce((sum, f) => sum + statSync(resolve(f.parentPath, f.name)).size, 0);
  const jsBytes = bytes(/\.m?js$/);
  const cssBytes = bytes(/\.css$/);
  const mapBytes = bytes(/\.map$/);
  if (!jsBytes || !cssBytes || (sourceMap && !mapBytes)) throw new Error('Missing build output');
  return { tool, ms, files: files.length, jsBytes, cssBytes, mapBytes };
}

if (command === 'bench') {
  const rounds = Number(process.env.ROUNDS || 5);
  if (!Number.isSafeInteger(rounds) || rounds < 1)
    throw new Error('ROUNDS must be a positive integer');
  const samples = [];
  const version = (path) => JSON.parse(readFileSync(resolve(root, path, 'package.json'))).version;
  const metadata = {
    revision: execFileSync('git', ['rev-parse', 'HEAD'], { cwd, encoding: 'utf8' }).trim(),
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    cpu: cpus()[0]?.model,
    rsbuild: version('node_modules/@rsbuild/core'),
    vitePlus: version('upstream/apps/web/node_modules/vite-plus'),
    sourceMap,
    rounds,
  };
  console.log(metadata);
  for (let round = 0; round <= rounds; round++) {
    const order = round % 2 ? ['vite', 'rsbuild'] : ['rsbuild', 'vite'];
    for (const tool of order) {
      const sample = build(tool, true);
      console.log(round || 'warmup', tool, sample.ms, 'ms');
      if (round) samples.push({ round, ...sample });
    }
  }
  const summary = Object.keys(tools).map((tool) => {
    const times = samples
      .filter((s) => s.tool === tool)
      .map((s) => s.ms)
      .sort((a, b) => a - b);
    const median = (times[Math.floor((rounds - 1) / 2)] + times[Math.floor(rounds / 2)]) / 2;
    return { tool, median, min: times[0], max: times.at(-1) };
  });
  console.table(summary);
  mkdirSync('results', { recursive: true });
  writeFileSync(
    'results/latest.json',
    JSON.stringify({ metadata, summary, samples }, null, 2) + '\n',
  );
} else {
  console.log(build(command === 'vite' ? 'vite' : 'rsbuild', false));
}
