# Verification and limits

Executed from the staged `ww47` project:

```text
node --experimental-vm-modules --test tests/runtime-aggregation-state-lab.test.mjs
```

Four cases passed: QUEUED legal targets, RUNNING legal targets with terminal refusal, direct QUEUED-to-SUCCEEDED refusal, and invalid-transition error detail. The actual production state module was loaded through the VM helper. Results are recorded in [evidence/results.json](evidence/results.json) and the TAP log is [evidence/crud-b07-astra-runtime.log](evidence/crud-b07-astra-runtime.log).

No production source was changed because the reviewed state policy and worker claim boundary were already explicit. The lab does not run Prisma, the aggregation worker, rollup replacement, audit persistence, or concurrent claims. A follow-up provider test should verify count-zero claim behavior, failure handling, rollback, and operator retry policy. The evidence supports pure transition cases only, rather than a complete queue correctness claim. The documented command and result count make the boundary between executed policy checks and unexecuted persistence assumptions reviewable.
 This distinction prevents a policy-only run from being mistaken for complete queue verification.

Source inspection also shows separate claim and completion transactions. A process crash after claim can leave RUNNING work; this policy lab adds no recovery mechanism. Terminal refusal is a state-helper contract, not evidence that every service write enforces its current persisted status.

## Astra execution evidence

The captured focused production-source suite executed 4 tests: all passed, zero failed and zero skipped. Read the [captured output](evidence/crud-b07-astra-runtime.log) and [exact command and limits](evidence/results.json). Earlier check records remain preserved in the workspace.
