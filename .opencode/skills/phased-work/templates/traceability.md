# Traceability

Map every behavior contract to the test that proves it and the phase that owns it. Update this file
in the same commit as the test.

| Contract | Test | Phase | Status |
|---|---|---|---|
| <behavior guarantee> | `tests/e2e/<file>.spec.js::<test title>` | 1B | pending |

Status values: `pending`, `red`, `green`, `frozen`.

- `pending` — planned, not written.
- `red` — written and failing for the right reason.
- `green` — implemented and passing.
- `frozen` — passing characterization case from a finished effort.
