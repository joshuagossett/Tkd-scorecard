// Builds the two online versions into server/public, where the live-ring service serves them.
// Cloudflare runs this when it installs the service (server/package.json "postinstall").
import { execSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const run = (command, env = {}) => execSync(command, { cwd: root, stdio: 'inherit', env: { ...process.env, ...env } });

if (!existsSync(join(root, 'node_modules', 'vite'))) run('npm ci --include=dev');
run('node scripts/write-icons.mjs');
rmSync(join(root, 'server', 'public'), { recursive: true, force: true });
for (const edition of ['parents', 'live']) {
  run(`npx vite build --outDir server/public/${edition} --emptyOutDir`, { VITE_EDITION: edition, BASE_PATH: `/${edition}/`, VITE_SYNC_URL: '' });
}
