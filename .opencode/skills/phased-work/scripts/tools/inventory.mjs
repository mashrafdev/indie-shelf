import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { ROOT, listFiles, parseArgs, readJson, table, writeText } from './lib.mjs';

const args = parseArgs(process.argv.slice(2));
const label = typeof args.label === 'string' ? args.label : 'baseline';

let fates = { files: {}, cases: {} };
try {
  fates = await readJson('audit/fates.json');
} catch {
  // The fate map is optional; the column stays empty until Phase 0C fills it.
}

const fateFor = (row) =>
  fates.cases?.[`${row.file}::${row.title}`] ?? fates.files?.[row.file] ?? '';

const specs = await listFiles(path.join(ROOT, 'tests/e2e'), '.spec.js');
const rows = [];
let unparsed = 0;

for (const file of specs.sort()) {
  const relative = path.relative(ROOT, file);
  const lines = (await readFile(file, 'utf8')).split('\n');

  lines.forEach((line, index) => {
    const match = line.match(/^(\s*)(test\.describe|test)\(\s*(['"`])(.*?)\3/);
    if (!match) return;

    const [, indent, kind, , title] = match;
    if (!title.trim()) {
      unparsed += 1;
      return;
    }

    rows.push({
      file: relative,
      line: index + 1,
      depth: indent.length > 2 ? 'nested' : 'top',
      kind: kind === 'test.describe' ? 'describe' : 'test',
      title: title.trim(),
    });
  });
}

const cases = rows.filter((row) => row.kind === 'test');
const files = [...new Set(cases.map((row) => row.file))];

const markdown = [
  `# Test inventory — ${label}`,
  '',
  `Generated ${new Date().toISOString()}. ${cases.length} cases across ${files.length} spec files.`,
  unparsed ? `\n> ${unparsed} dynamic or template-literal titles were not parsed and need manual review.` : '',
  '',
  table(
    files.map((file) => {
      const fileCases = cases.filter((row) => row.file === file);
      return [file, fileCases.length, fileCases[0]?.line ?? ''];
    }),
    ['Spec file', 'Cases', 'First line']
  ),
  '',
  '## Cases',
  '',
  '| # | Spec | Line | Title | Fate |',
  '|---|---|---|---|---|',
  ...cases.map(
    (row, index) =>
      `| ${index + 1} | ${row.file.replace('tests/e2e/', '')} | ${row.line} | ${row.title.replace(/\|/g, '\\|')} | ${fateFor(row)} |`
  ),
  '',
  'Fate values: `keep`, `rewrite`, `delete`, `new`. File-level fates come from `audit/fates.json`;',
  'case overrides win. Freeze this table at Phase 1H.',
  '',
].join('\n');

const target = await writeText(`test-inventory.md`, markdown);
console.log(`Indexed ${cases.length} cases across ${files.length} files.`);
console.log(`Wrote ${path.relative(ROOT, target)}`);
if (unparsed) console.warn(`${unparsed} titles could not be parsed; check the spec files.`);
