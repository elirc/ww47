# Trace lab

| Current | Requested | Guard result | Worker side effect |
|---|---|---|---|
| QUEUED | RUNNING | allowed | conditional claim may run |
| QUEUED | FAILED | allowed | failure record may commit |
| RUNNING | SUCCEEDED | allowed | rollups and completion may commit |
| RUNNING | FAILED | allowed | failure audit may commit |
| SUCCEEDED | RUNNING | rejected 409 | none |
| FAILED | RUNNING | rejected 409 | none |
| QUEUED | SUCCEEDED | rejected 409 | none |

The table separates policy from persistence. An allowed RUNNING claim still requires `updateMany` count one; an allowed completion still requires rollup replacement and job update in a transaction. A rejected edge should never reach those calls. Run [the lab](../tests/runtime-aggregation-state-lab.test.mjs) and compare its assertions with the table. Then add a trace around the worker service in a future provider harness. The current test intentionally has no database, time, event summary, or audit repository. Its trace proves the state guard's contract and error details only.