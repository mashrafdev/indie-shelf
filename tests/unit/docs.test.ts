import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import test from 'node:test';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const read = (relative: string): string => readFileSync(join(root, relative), 'utf8');

const readme = read('README.md');
const agents = read('AGENTS.md');
const deployWorkflow = read('.github/workflows/deploy.yml');
const miseToml = read('mise.toml');
const packageJson = JSON.parse(read('package.json')) as {
  scripts?: Record<string, string>;
};

const pinnedVersion = (tool: string): string => {
  const match = miseToml.match(new RegExp(`^${tool}\\s*=\\s*"([^"]+)"`, 'm'));
  assert.ok(match?.[1], `mise.toml must pin ${tool}`);
  return match[1];
};

test('every pnpm run script mentioned in README exists in package.json', () => {
  const scripts = packageJson.scripts ?? {};
  const mentioned = [...readme.matchAll(/pnpm run ([a-z0-9][a-z0-9:_-]*)/g)].map(
    (match) => match[1],
  );
  assert.ok(mentioned.length > 0, 'README should mention pnpm run scripts');
  for (const name of new Set(mentioned)) {
    assert.ok(name in scripts, `README mentions pnpm run ${name}, which is not a package script`);
  }
});

test('README quick start documents toolchain installation and a manual alternative', () => {
  // Installing mise itself, not just running `mise install`.
  assert.match(readme, /brew install mise|mise\.run|winget install jdx\.mise/);
  assert.match(readme, /mise activate|shims/);
  assert.match(readme, /mise install/);

  // Manual alternative without mise, pinned to the mise.toml versions.
  assert.match(readme, /[Ww]ithout mise/);
  assert.ok(
    readme.includes(pinnedVersion('node')),
    'README must name the pinned Node version from mise.toml',
  );
  assert.ok(
    readme.includes(pinnedVersion('pnpm')),
    'README must name the pinned pnpm version from mise.toml',
  );
  assert.match(readme, /corepack/);
  assert.match(readme, /pnpm install --frozen-lockfile/);
});

test('README documents Miniflux API-key creation and per-account tokens', () => {
  assert.match(readme, /API Keys/);
  assert.match(readme, /Settings/);
  assert.match(readme, /per-account|one key per|each account/i);
  assert.match(readme, /MINIFLUX_ACCOUNTS/);
  assert.match(readme, /MINIFLUX_TOKEN/);
  // Feeds must already exist in Miniflux, and an empty account is a failure.
  assert.match(readme, /already exist|must.*exist/i);
  assert.match(readme, /no feeds|zero feeds|no entries/i);
});

test('every workflow secret is documented in README or AGENTS', () => {
  const secrets = [...deployWorkflow.matchAll(/secrets\.([A-Z][A-Z0-9_]*)/g)].map(
    (match) => match[1],
  );
  assert.ok(secrets.length > 0, 'deploy workflow should reference secrets');
  const documented = `${readme}\n${agents}`;
  for (const name of new Set(secrets)) {
    assert.ok(
      documented.includes(name),
      `secret ${name} is used by the workflow but documented in neither README nor AGENTS`,
    );
  }
});

test('AGENTS toolchain, src/lib, and CI claims match reality', () => {
  assert.ok(!agents.includes('enforced by `engines`'), 'engines only warns; it does not enforce');
  assert.match(agents, /warns on a mismatch/);

  assert.ok(!agents.includes('pure build-time logic'), 'src/lib is not build-time only');
  assert.match(agents, /shared by build and browser/);

  assert.ok(
    !agents.includes('Verification order matches CI'),
    'CI does not run the test suites, so the orders do not match',
  );
  assert.match(agents, /CI currently runs/);
});
