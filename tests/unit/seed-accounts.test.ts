import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('../../scripts/seed-accounts.ts', import.meta.url));

const fetchedSnapshot = JSON.stringify({
  generatedAt: '2026-12-07T08:00:00.000Z',
  defaultId: 'indieweb',
  accounts: [
    { id: 'indieweb', name: 'An IndieWeb Webring', blogs: [], posts: [] },
    { id: 'arabic', name: 'Arabic', blogs: [], posts: [] },
  ],
});

function runSeed(
  file: string,
  args: string[] = [],
): { stdout: string; stderr: string; status: number | null } {
  const result = spawnSync(process.execPath, [SCRIPT, ...args], {
    encoding: 'utf8',
    env: { ...process.env, INDIE_SHELF_SNAPSHOT_FILE: file },
  });
  return { stdout: result.stdout ?? '', stderr: result.stderr ?? '', status: result.status };
}

test('seed warns when it overwrites a fetched snapshot (#10)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'indie-shelf-seed-'));
  const file = join(dir, 'accounts.json');
  try {
    writeFileSync(file, fetchedSnapshot);
    const result = runSeed(file);
    assert.equal(result.status, 0, result.stderr);
    const output = `${result.stdout}\n${result.stderr}`;
    assert.match(output, /WARNING: overwriting/);
    assert.ok(output.includes('indieweb'), output);
    assert.match(output, /pnpm run fetch/);

    const written = JSON.parse(readFileSync(file, 'utf8')) as { defaultId: string };
    assert.equal(written.defaultId, 'personal', 'seed fixture still written after the warning');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('seed stays quiet over a seed snapshot, a missing file, and --if-missing (#10)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'indie-shelf-seed-'));
  const file = join(dir, 'accounts.json');
  try {
    // Missing file: writes without warning.
    const first = runSeed(file);
    assert.equal(first.status, 0, first.stderr);
    assert.ok(!/WARNING/.test(`${first.stdout}\n${first.stderr}`));
    assert.ok(existsSync(file));

    // Seed over seed (the normal test flow): no warning.
    const second = runSeed(file);
    assert.equal(second.status, 0, second.stderr);
    assert.ok(!/WARNING/.test(`${second.stdout}\n${second.stderr}`));

    // --if-missing leaves a fetched snapshot untouched and unwarned.
    writeFileSync(file, fetchedSnapshot);
    const third = runSeed(file, ['--if-missing']);
    assert.equal(third.status, 0, third.stderr);
    assert.ok(!/WARNING/.test(`${third.stdout}\n${third.stderr}`));
    assert.equal(readFileSync(file, 'utf8'), fetchedSnapshot);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('seed warns when replacing a corrupt snapshot (#10)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'indie-shelf-seed-'));
  const file = join(dir, 'accounts.json');
  try {
    writeFileSync(file, '{not json');
    const result = runSeed(file);
    assert.equal(result.status, 0, result.stderr);
    assert.match(`${result.stdout}\n${result.stderr}`, /WARNING: overwriting/);
    const written = JSON.parse(readFileSync(file, 'utf8')) as { defaultId: string };
    assert.equal(written.defaultId, 'personal');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('isSeedSnapshot recognizes only the demo fixture (#10)', async () => {
  const mod = (await import('../../scripts/seed-accounts.ts')) as Record<string, unknown>;
  assert.equal(typeof mod.isSeedSnapshot, 'function', 'isSeedSnapshot export is missing');
  const isSeedSnapshot = mod.isSeedSnapshot as (value: unknown) => boolean;

  assert.equal(
    isSeedSnapshot({
      generatedAt: '2026-12-05T00:00:00.000Z',
      defaultId: 'personal',
      accounts: [{ id: 'personal' }, { id: 'work' }],
    }),
    true,
  );
  assert.equal(
    isSeedSnapshot({
      generatedAt: '2026-12-07T08:00:00.000Z',
      defaultId: 'personal',
      accounts: [{ id: 'personal' }, { id: 'work' }],
    }),
    false,
    'a fetched snapshot reusing the demo ids is not the fixture',
  );
  assert.equal(isSeedSnapshot(JSON.parse(fetchedSnapshot)), false);
  assert.equal(isSeedSnapshot(null), false);
  assert.equal(isSeedSnapshot('nope'), false);
});
