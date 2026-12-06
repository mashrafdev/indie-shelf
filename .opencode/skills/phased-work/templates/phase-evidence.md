# Phase N — <name>

- Date:
- Commit:
- Owner:

## Scope

What this phase was allowed to change, and what it explicitly did not touch.

## Artifacts

| Artifact | Path |
|---|---|
| Metrics | `audit/metrics/phase-N.json` |
| Screenshots | `audit/screenshots/phase-N/` |
| Red run | `audit/phase-N/red-run.txt` |
| Green run | `audit/phase-N/green-run.txt` |
| Route verification | `audit/verify/phase-N.md` |

## Commands and results

```sh
pnpm run build:cached            # exit 0
pnpm run test:e2e:parity         # N passed
pnpm run test:e2e:red            # N failed (expected) | N passed
for f in $(git diff --name-only -- 'src/**/*.js'); do node --check "$f"; done
git diff --check
```

Paste the tail of each run here. Do not summarize a failure away.

## Test movement

| Test | Before | After | Note |
|---|---|---|---|
| | | | |

## Metrics delta

| Metric | Before | After | Delta |
|---|---|---|---|
| Browser JS lines | | | |
| JS bundle | | | |
| `dist/` total | | | |
| Build time | | | |

## Deviations from the PRD

Anything discovered that changes the plan. Update `PRD.md` in the same commit.

## Sign-off

- [ ] Parity suite green
- [ ] Red suite at the expected state
- [ ] Screenshots reviewed at desktop and mobile, light and dark
- [ ] `AGENTS.md` still accurate
- [ ] Traceability updated
