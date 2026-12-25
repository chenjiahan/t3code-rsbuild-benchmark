import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const revision = 'f304b78764e71abc9ac0f2c4ed0fd8ce02abac6f';
const upstream = 'https://github.com/pingdotgg/t3code.git';
const git = (...args) => execFileSync('git', ['-C', 'upstream', ...args], { stdio: 'inherit' });

if (!existsSync('upstream')) {
  execFileSync('git', ['init', 'upstream'], { stdio: 'inherit' });
  git('remote', 'add', 'origin', upstream);
  git('fetch', '--depth=1', 'origin', revision);
  git('checkout', '--detach', revision);
}
const head = execFileSync('git', ['-C', 'upstream', 'rev-parse', 'HEAD'], {
  encoding: 'utf8',
}).trim();
if (head !== revision)
  throw new Error('Expected upstream at ' + revision + '. Move your local checkout aside first.');
execFileSync('pnpm', ['install', '--frozen-lockfile'], { cwd: 'upstream', stdio: 'inherit' });
