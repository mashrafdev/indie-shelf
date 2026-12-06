# LOOP — one sub-phase per session

Operating loop for the phased effort described in `PRD.md`. Give a fresh session this instruction:

> Follow `audit/LOOP.md` exactly. Run one sub-phase, then stop.

This file is the prompt. Do not summarize it, do not skip the ledger, and do not run more than one
row per session.

## Preconditions

- Working directory is the repository root.
- `PRD.md` and `audit/` exist. They are gitignored but must be present on disk.
- If either is missing, stop and say so. Do not reconstruct the plan.

## Ledger

`PRD.md`'s `## Sub-phase status` table is the only source of truth. It is ordered top to bottom.

- If the table is missing, stop and ask for it. Do not invent rows.
- The loop never infers completion from code, tests, or git history.

## Pick

1. Read the ledger.
2. A row is eligible only if every row above it is `done`.
3. Always run the highest eligible row. Never skip, never reorder, never choose by size, risk,
   preference, or convenience.
4. If two rows look equally eligible, or any status is unclear, stop and ask. Do not guess.
5. Print `Running <id>: <scope>` before doing any work.
6. Run exactly one row. Do not continue into the next row, even if it looks trivial.

## Execute

- A human review gate (usually `0F`) is a stop: tell the user what to review and tick nothing.
- Read the row's section in `PRD.md` plus `audit/traceability.md`.
- Read the phase's test plan or bug register when the PRD names one.
- Do only that row's scope. No opportunistic refactors, no drive-by cleanups.
- TDD rows write tests first, tag new behavior `@red`, run them, show the failing output, and stop.
  Do not implement.
- Implementation rows change only what turns the named red cases green. Never edit an assertion.
- The last row of a phase runs the gate and updates the docs; it does not change behavior.
- `pnpm run test:e2e:parity` must stay green after every row. The `@red` suite may still fail until
  its owning row lands.
- Run the gate after every row: `pnpm run build:cached`, `node --check` on changed plain JS, and
  `git diff --check`.
- Do not commit or push unless the user asks.

## Close the row

1. Append a section to `audit/phase-<n>/evidence.md` with commands, results, and any deviation.
2. Mark the ledger row `done` only if its exit criteria are met and evidence is written.
3. Update the phase row in `## 8. Progress` when the last sub-phase of that phase is done.
4. Update `audit/traceability.md` for every behavior contract the row touched.
5. Print `Next: <id>`.
6. Stop.

## Stop conditions

Stop immediately, without ticking anything, if:

- a required decision is not in `PRD.md`;
- a test must change to make code pass;
- the parity suite fails for a reason unrelated to the row;
- the row's scope is ambiguous;
- `PRD.md` or `audit/` is missing.

Report what blocked the row and what decision you need.

## Retire

When the final row is done and signed off, follow the retire section in the `phased-work` skill
(`.opencode/skills/phased-work/SKILL.md`). Do not keep a finished PRD or audit workspace around.
