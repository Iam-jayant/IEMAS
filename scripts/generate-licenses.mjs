#!/usr/bin/env node
/**
 * Builds src/content/licenses.json from the production dependency tree
 * (direct and transitive), for Settings > About > Open-source licenses.
 *
 *   node scripts/generate-licenses.mjs
 *
 * Run after any dependency change (CI checks it is up to date).
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const self = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).name;

let out;
try {
  out = execFileSync('npm', ['ls', '--omit=dev', '--all', '--parseable'], {
    cwd: ROOT,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    maxBuffer: 64 * 1024 * 1024,
  });
} catch (e) {
  // npm ls exits non-zero on peer-dep warnings but still prints the tree.
  // (shell: true on Windows is needed to run npm.cmd; arguments are constants.)
  out = e.stdout ?? '';
}

const seen = new Map();
for (const dir of out.split(/\r?\n/).filter(Boolean)) {
  let pkg;
  try {
    pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  } catch {
    continue;
  }
  if (!pkg.name || pkg.name === self || pkg.private) continue;
  // Platform-specific binaries (os/cpu fields) differ between Windows, macOS and
  // Linux CI; skipping them keeps the list identical on every machine.
  if (pkg.os || pkg.cpu) continue;
  const key = `${pkg.name}@${pkg.version}`;
  if (seen.has(key)) continue;
  const license =
    typeof pkg.license === 'string'
      ? pkg.license
      : Array.isArray(pkg.licenses)
        ? pkg.licenses.map((l) => l.type ?? l).join(' OR ')
        : (pkg.license?.type ?? 'UNKNOWN');
  const repo = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url;
  seen.set(key, {
    name: pkg.name,
    version: pkg.version,
    license,
    url: (pkg.homepage || repo || '').replace(/^git\+/, '').replace(/\.git$/, '') || undefined,
  });
}

const list = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
writeFileSync(join(ROOT, 'src', 'content', 'licenses.json'), JSON.stringify(list, null, 0) + '\n');
const unknown = list.filter((l) => l.license === 'UNKNOWN').map((l) => l.name);
console.log(
  `licenses.json: ${list.length} packages${unknown.length ? `, ${unknown.length} without a license field` : ''}`,
);

// Copyleft licenses that would force the app's source open if bundled.
const DENY = /\b(A?GPL|LGPL|SSPL|EUPL)\b/i;
// A dual license ("BSD-3-Clause OR GPL-2.0") is fine: we take the permissive option.
const denied = list.filter((l) =>
  l.license
    .replace(/[()]/g, '')
    .split(/\s+OR\s+/i)
    .every((alt) => DENY.test(alt)),
);
if (denied.length) {
  console.error(
    `Copyleft licenses in production dependencies:\n${denied.map((d) => `  ${d.name}@${d.version} (${d.license})`).join('\n')}`,
  );
  process.exit(1);
}
