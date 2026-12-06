#!/usr/bin/env node
import { constants } from 'node:fs';
import { access, copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const skillDir = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const root = process.cwd();
const argv = process.argv.slice(2);
const dryRun = argv.includes('--dry-run');
const force = argv.includes('--force');

const AUDIT_SCRIPTS = {
  'audit:measure': 'node audit/tools/measure.mjs',
  'audit:inventory': 'node audit/tools/inventory.mjs',
  'audit:shots': 'node audit/tools/screenshots.mjs',
  'audit:verify': 'node audit/tools/verify-build.mjs',
};

const TEMPLATES = [
  ['PRD.md', 'PRD.md'],
  ['audit-README.md', 'audit/README.md'],
  ['LOOP.md', 'audit/LOOP.md'],
  ['phase-evidence.md', 'audit/templates/phase-evidence.md'],
  ['traceability.md', 'audit/traceability.md'],
  ['fates.json', 'audit/fates.json'],
];

const AUDIT_DIRS = ['audit/metrics', 'audit/screenshots', 'audit/verify', 'audit/phase-0'];

async function exists(target) {
  try {
    await access(target, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

function say(line) {
  console.log(`${dryRun ? '[dry-run] ' : ''}${line}`);
}

const packagePath = path.join(root, 'package.json');
if (!(await exists(packagePath))) {
  console.error(`No package.json in ${root}. Run this from the repository root.`);
  process.exit(1);
}

if (!force && ((await exists(path.join(root, 'PRD.md'))) || (await exists(path.join(root, 'audit'))))) {
  console.error('PRD.md or audit/ already exists. Retire the old effort or pass --force to overwrite files.');
  process.exit(1);
}

const copies = TEMPLATES.map(([from, to]) => [path.join(skillDir, 'templates', from), path.join(root, to)]);

const toolsDir = path.join(skillDir, 'scripts', 'tools');
for (const name of await readdir(toolsDir)) {
  if (name.endsWith('.mjs')) {
    copies.push([path.join(toolsDir, name), path.join(root, 'audit', 'tools', name)]);
  }
}

for (const [, target] of copies) {
  if (!(await exists(target))) continue;
  if (!force) {
    console.error(`${path.relative(root, target)} already exists. Pass --force to overwrite.`);
    process.exit(1);
  }
}

if (!dryRun) {
  for (const directory of AUDIT_DIRS) {
    await mkdir(path.join(root, directory), { recursive: true });
  }

  for (const [from, to] of copies) {
    await mkdir(path.dirname(to), { recursive: true });
    await copyFile(from, to);
    say(`wrote ${path.relative(root, to)}`);
  }
} else {
  for (const [, to] of copies) say(`would write ${path.relative(root, to)}`);
}

const pkg = JSON.parse(await readFile(packagePath, 'utf8'));
pkg.scripts ??= {};
const added = [];
for (const [name, command] of Object.entries(AUDIT_SCRIPTS)) {
  if (pkg.scripts[name] === command) continue;
  pkg.scripts[name] = command;
  added.push(name);
}

if (added.length) {
  if (!dryRun) await writeFile(packagePath, `${JSON.stringify(pkg, null, 2)}\n`);
  say(`${dryRun ? 'would add' : 'added'} package scripts: ${added.join(', ')}`);
}

const gitignorePath = path.join(root, '.gitignore');
const gitignore = (await exists(gitignorePath)) ? await readFile(gitignorePath, 'utf8') : '';
const missingIgnore = ['/PRD.md', '/audit/'].filter((line) => !gitignore.split('\n').includes(line));
if (missingIgnore.length) {
  const addition = `${gitignore.endsWith('\n') || gitignore === '' ? '' : '\n'}\n# Local phased-work plan and evidence\n${missingIgnore.join('\n')}\n`;
  if (!dryRun) await writeFile(gitignorePath, `${gitignore}${addition}`);
  say(`${dryRun ? 'would add' : 'added'} to .gitignore: ${missingIgnore.join(', ')}`);
}

console.log(`
${dryRun ? 'Scaffold preview complete.' : 'Phased work scaffolded.'}

Next:
  1. Fill PRD.md (problem, metrics, phases, ## Sub-phase status ledger).
  2. Capture baseline: pnpm run audit:measure -- --label baseline
  3. Run the loop in a fresh session:
       Follow \`audit/LOOP.md\` exactly. Run one sub-phase, then stop.
`);
