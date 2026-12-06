# PRD — <effort name>

- Status: **Draft — fill before the 0F review**
- Started: <YYYY-MM-DD>
- Baseline commit: `<short sha>`
- Local only: this file and `audit/` are gitignored and scaffolded by
  `.opencode/skills/phased-work`.

---

## 1. Problem

What is wrong today, with evidence. Include the measured baseline from
`pnpm run audit:measure -- --label baseline` and describe the concrete harm.

## 2. Goals

1. <outcome, stated as shipped behavior>
2. <outcome>
3. TDD: new tests are written and observed failing before implementation.
4. Every phase leaves an evidence trail in `audit/`.

## 3. Non-goals

- <what this effort must not change>
- No unrelated redesign, dependency, or data-model change.

## 4. Success metrics

| Metric | Baseline | Target |
|---|---|---|
| <measured metric> | <baseline> | <target> |

Capture these with the audit tools. Keep the numbers honest; a metric that cannot be measured is
not a success criterion.

## 5. Decisions

| # | Decision | Rationale |
|---|---|---|
| D1 | <decision> | <why> |

## 6. Target architecture

```text
<target file/module structure, only the parts this effort changes>
```

## 7. Phase plan

Phase 0 fixes the plan and the proof. Phase 1 writes the failing tests. Phase 2 implements.
Phase 3 cleans up and closes the gate. Rename or add sub-phases below to fit the effort, then keep
the ledger in the same order.

### Phase 0 — Audit and harness

#### 0A — Snapshot the current product

Record current routes, screens, DOM hooks, and behavior contracts in `audit/`. No code changes.

**Exit:** the current behavior is written down well enough that a failing test can be judged
correct.

#### 0B — Baseline metrics

Run `audit:measure`, `audit:inventory`, `audit:shots`, and `audit:verify` with the `baseline` label.

**Exit:** `audit/metrics/baseline.*`, `audit/screenshots/baseline/`, and `audit/test-inventory.md`
exist and match the real site.

#### 0C — Test inventory and fates

List every existing test and mark it `keep`, `rewrite`, `delete`, or `new` in `audit/fates.json`,
then regenerate the inventory.

**Exit:** every existing case has a fate and no case is silently dropped.

#### 0D — Tooling

Adapt `audit/tools/` to this effort. Extend the scripts instead of writing one-off shell.

**Exit:** each gate command in `audit/README.md` runs.

#### 0E — Update `AGENTS.md`

Record the current structure, commands, contracts, and gotchas before changing behavior.

**Exit:** a fresh session can understand the repository from `AGENTS.md` alone.

#### 0F — Sign-off (human review gate)

The human reviews the PRD, baseline evidence, and test fates. The agent stops here and ticks
nothing.

### Phase 1 — Failing specs (red gate)

#### 1A — Harness and fixtures

Add the support files, fixtures, and unit runner the new tests need.

#### 1B — Core behavior specs

Write one spec file per behavior area. Tag every not-yet-implemented case `@red`.

#### 1C — Integration and navigation specs

Cover the cross-page and cross-module behavior.

#### 1D — Regression, accessibility, and no-JS specs

Cover the behavior that must not regress and the fallbacks without JavaScript.

#### 1E — Red gate and freeze

Run `pnpm run test:e2e:red`, confirm each failure is an assertion or a 404, and save the output to
`audit/phase-1/red-run.txt`. Freeze the tests. From here on, implementation never edits an
assertion.

### Phase 2 — Implementation

#### 2.1 — <first change>

#### 2.N — <last change>

Each row turns a named group of `@red` cases green and does nothing else.

### Phase 3 — Cleanup, docs, final gate

#### 3.1 — Remove dead code, exports, and CSS

#### 3.2 — Update `AGENTS.md`, `README.md`, and `tests/README.md`

#### 3.3 — Final metrics, screenshots, and traceability

Run the audit tools with the `final` label, compare against baseline, and update
`audit/traceability.md`.

#### 3.4 — Full suite green and evidence sign-off

Run `pnpm run test:unit`, `pnpm run test:e2e`, `pnpm run build:cached`, `node --check` on changed
plain JS, and `git diff --check`. Fill the final evidence file.

## Sub-phase status

The loop reads this table. Keep the order linear and do not reorder rows.

| ID | Scope | Status |
|---|---|---|
| 0A | Snapshot current product | pending |
| 0B | Baseline metrics | pending |
| 0C | Test inventory and fates | pending |
| 0D | Tooling | pending |
| 0E | Update `AGENTS.md` | pending |
| 0F | Phase 0 sign-off (human review gate) | pending |
| 1A | Harness and fixtures | pending |
| 1B | Core behavior specs | pending |
| 1C | Integration and navigation specs | pending |
| 1D | Regression, accessibility, no-JS specs | pending |
| 1E | Red gate and freeze | pending |
| 2.1 | <first change> | pending |
| 2.N | <last change> | pending |
| 3.1 | Remove dead code, exports, and CSS | pending |
| 3.2 | Update docs | pending |
| 3.3 | Final metrics, screenshots, and traceability | pending |
| 3.4 | Full suite green and evidence sign-off | pending |

## 8. Progress

| Phase | Scope | Red tests | Green | Evidence | Status |
|---|---|---|---|---|---|
| 0 | Audit and harness | — | — | `audit/phase-0/` | pending |
| 1 | Failing specs | 1A–1D | parity | `audit/phase-1/red-run.txt` | pending |
| 2 | Implementation | named in each row | red → green | `audit/phase-2/` | pending |
| 3 | Cleanup and final gate | — | all | `audit/phase-3/` | pending |

## 9. Test-writing rules

1. Test user-visible behavior, not implementation internals.
2. One behavior per test. Name it as a sentence.
3. No fixed waits for synchronization; wait on a selector, URL, or a poll.
4. Prefer role/label selectors; keep documented `id` hooks where they are the contract.
5. Use committed fixtures. Mock only what is irrelevant to the behavior under test.
6. A `@red` test must fail with an assertion or a 404, not a typo. Review the red run by hand.
7. Characterization tests stay untagged and pass before and after every phase.
8. If a test is wrong, fix it in its own commit with a PRD note. Never bend a test to match code.

## 10. Risks

| # | Risk | Impact | Mitigation |
|---|---|---|---|
| R1 | <risk> | <impact> | <mitigation> |

## 11. Rollback

Describe the smallest reversible unit and how to revert it without leaving migration debt.

## 12. Open questions

| # | Question | Proposed answer |
|---|---|---|
| Q1 | <question> | <answer> |
