The controller already started or replayed this registered journey proof under its task-scoped exception to minimal verification. Do not edit, typecheck, commit or land. Only ignored preparation owned by the original check is allowed.

- Captured source: `{{task.proofSourceCommit}}`
- Logical check UUID: `{{task.proofCheckId}}`
- Check evidence: `{{task.proofObservation}}`

Use the supplied evidence. Do not start another invocation, retry, use `--wait`, inspect processes or poll logs. The wrapper owns its infrastructure rerun and retains the permit.

For a running check, return `{"status":"waiting","checks":["{{task.proofCheckId}}"]}` immediately. Goal wakes this same session with the actual terminal result. Return success with `"checks":[]` only for a terminal pass. Missing, unknown, timed out or nonzero results cannot pass. Send failures and log evidence to the original Goal owner for a separate fix.
