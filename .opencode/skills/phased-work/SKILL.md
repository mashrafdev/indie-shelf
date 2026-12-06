---
name: Phased Work
description: Run a long migration or large feature as a ledger-driven sequence of small phases with a local PRD, TDD red/green gates, and an evidence trail. Use for work that spans many sessions or needs before/after proof.
---

# Phased Work

This is the reusable form of the route + islands migration that finished in this repository. It
turns a large change into an ordered ledger of sub-phases, one session per row, with a local
`PRD.md` and an `audit/` evidence workspace.

Use it when the request is a migration, rewrite, architecture change, or a feature too large for a
single session (many files, many behaviors, or a before/after measurement). Do not use it for a
small fix; a normal TDD loop is enough.

## Kit layout

```text
.opencode/skills/phased-work/
  SKILL.md
  scripts/
    scaffold.mjs            # create PRD.md + audit/ and add the audit:* package scripts
    retire.mjs              # remove them after the final gate
    tools/                  # copied into audit/tools/ at scaffold time
      lib.mjs
      measure.mjs
      inventory.mjs
      screenshots.mjs
      verify-build.mjs
  templates/
    PRD.md
    audit-README.md
    LOOP.md
    phase-evidence.md
    traceability.md
    fates.json
```

The tools are written for this project: they read `src/data/posts.json` and `src/lib/blogs.js`,
assume the preview server on `4399`, and verify the `/blog/<id>/` routes. When an effort changes
those contracts, edit the copied `audit/tools/` files for that effort and fold the improvement back
into `scripts/tools/` here.

## Start an effort

1. Work from the repository root on a clean baseline commit. Run `pnpm run test:unit` and
   `pnpm run test:e2e` once so the baseline is known.
2. Scaffold:

   ```sh
   node .opencode/skills/phased-work/scripts/scaffold.mjs
   ```

   It copies `PRD.md`, `audit/README.md`, `audit/LOOP.md`, `audit/traceability.md`, the evidence
   template, `audit/fates.json`, and `audit/tools/`, then adds the `audit:*` scripts to
   `package.json`. Use `--dry-run` to preview.
3. Fill `PRD.md`: problem, goals, success metrics, decisions, phase plan, and the
   `## Sub-phase status` ledger. Rename or add rows to fit the effort; keep the order linear.
4. Capture the baseline:

   ```sh
   pnpm run build:cached
   pnpm run preview --host 127.0.0.1 --port 4399 --ignore-lock   # separate shell
   pnpm run audit:measure -- --label baseline
   pnpm run audit:inventory -- --label baseline
   pnpm run audit:shots -- --label baseline
   pnpm run audit:verify -- --label baseline
   ```
5. Run the loop in fresh sessions:

   > Follow `audit/LOOP.md` exactly. Run one sub-phase, then stop.

## Rules that make it work

- `PRD.md`'s `## Sub-phase status` table is the only source of truth. Never infer completion from
  code, tests, or git history.
- One session runs one row. The agent picks the highest row whose predecessors are `done`.
- Phase 0 is audit and harness. Phase 1 writes failing tests (`@red`) and freezes them. The red run
  must fail for the right reason. Implementation turns those exact tests green without editing an
  assertion.
- `pnpm run test:e2e:parity` (everything not tagged `@red`) must stay green at every boundary.
- Every row writes `audit/phase-N/evidence.md`, updates `audit/traceability.md`, and updates
  `AGENTS.md` when behavior, structure, or commands change.
- A human review gate (usually `0F`) is never ticked by the agent.
- Tests are never bent to match code. A wrong test is fixed in its own commit with a PRD note
  explaining the contract change.
- Do not commit `PRD.md` or `audit/`; both stay gitignored.

## Project commands used by the loop

```sh
pnpm run build:cached
pnpm run test:unit
pnpm run test:e2e:parity
pnpm run test:e2e:red
node --check <changed plain js>
git diff --check
pnpm run audit:measure -- --label phase-N
pnpm run audit:inventory -- --label phase-N
pnpm run audit:shots -- --label phase-N   # needs the preview server
pnpm run audit:verify -- --label phase-N
```

## Retire an effort

After the last row is `done`, its evidence is written, and `AGENTS.md`, `README.md`, and
`tests/README.md` match the shipped behavior:

```sh
node .opencode/skills/phased-work/scripts/retire.mjs --dry-run
node .opencode/skills/phased-work/scripts/retire.mjs
```

`retire.mjs` refuses while any ledger row is not `done` unless `--force` is passed. It deletes
`PRD.md` and `audit/`, removes the `audit:*` scripts from `package.json`, and prints the remaining
doc touch-ups. It does not change tests, so any frozen `@red` regression cases stay as they are.

Fold any lesson from the effort back into these templates before retiring, so the next effort starts
from the improved kit.
