# Graduated practice

**Level 1:** List every legal target from QUEUED and RUNNING. Predict which status is terminal and why.

**Level 2:** A worker sees QUEUED but its conditional update returns count zero. Explain why the state guard may pass while processing still must not begin.

**Level 3:** A client requests QUEUED to SUCCEEDED. Predict status, error code, and whether any repository write should happen in the pure guard.

**Level 4:** Aggregation throws after a successful claim. Predict the intended state transition and audit action from the service. Identify what the state module can and cannot guarantee.

**Level 5:** Design an explicit retry policy for FAILED jobs. Choose a new transition or a new command, list audit semantics, and add provider-backed tests for duplicate workers and rollup replacement. Do not silently permit FAILED to RUNNING by editing an array without reviewing clients and operators. Write each prediction before using the separate solutions.