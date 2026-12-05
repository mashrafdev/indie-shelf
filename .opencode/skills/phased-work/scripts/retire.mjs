#!/usr/bin/env node
import { constants } from 'node:fs';
import { access, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const argv = process.argv.slice(2);
const dryRun = argv.includes('--dry-run');
const force = argv.includes('--force');

const prdPath = path.join(root, 'PRD.md');
const auditPath = path.join(root, 'audit');
const packagePath = path.join(root, 'package.json');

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

if (!(await exists(prdPath)) && !(await exists(auditPath))) {
  console.log('Nothing to retire: PRD.md and audit/ are already gone.');
  process.exit(0);
}

let rows = [];
if (await exists(prdPath)) {
  const prd = await readFile(prdPath, 'utf8');
  const lines = prd.split('\n');
  const start = lines.findIndex((line) => line.trim() === '## Sub-phase status');
  if (start !== -1) {
    for (const line of lines.slice(start + 1)) {
      if (/^##\s/.test(line)) break;
      const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
      if (cells.length < 3) continue;
      const [id, , status] = cells;
      if (!id || /^-+$/.test(id) || id.toLowerCase() === 'id') continue;
      rows.push({ id, status });
    }
  }
}

const pending = rows.filter((row) => !/^(done|complete)/i.test(row.status));
if (!force && (rows.length === 0 || pending.length > 0)) {
  console.error('Refusing to retire: the ledger is missing or has unfinished rows.');
  if (rows.length === 0) {
    console.error('  No rows found under "## Sub-phase status".');
  } else {
    for (const row of pending) console.error(`  ${row.id}: ${row.status}`);
  }
  console.error('Finish the rows or pass --force.');
  process.exit(1);
}

say(`delete ${path.relative(root, prdPath)}`);
say(`delete ${path.relative(root, auditPath)}/`);
if (!dryRun) {
  await rm(prdPath, { force: true });
  await rm(auditPath, { recursive: true, force: true });
}

if (await exists(packagePath)) {
  const pkg = JSON.parse(await readFile(packagePath, 'utf8'));
  const removed = Object.keys(pkg.scripts ?? {}).filter((name) => name.startsWith('audit:'));
  for (const name of removed) delete pkg.scripts[name];
  if (removed.length) {
    if (!dryRun) await writeFile(packagePath, `${JSON.stringify(pkg, null, 2)}\n`);
    say(`${dryRun ? 'would remove' : 'removed'} package scripts: ${removed.join(', ')}`);
  }
}

console.log(`
${dryRun ? 'Retire preview complete.' : 'Phased work retired.'}

Remaining doc touch-ups:
  - AGENTS.md: point future phased work at .opencode/skills/phased-work/
  - README.md: keep the quick start free of finished-migration detail
  - tests/README.md: keep any frozen @red regression note accurate
`);
