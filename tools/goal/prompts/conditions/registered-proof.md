This authenticated registered proof has a task-scoped exception to minimal verification. Keep captured source `{{task.proofSourceCommit}}` unchanged. Do not edit, typecheck, commit or land. Only ignored check-owned preparation is allowed.

Run this invocation once from the worktree root: `{{task.proofInvocation}}`. Preserve argv, environment prefixes, inputs and flags. Keep any existing wrapper as-is. Native binding evidence is optional.

For a running check, return `{"status":"waiting","checks":["<bare UUID printed by this invocation>"]}` immediately. Goal wakes this same session with the actual result. Do not use `--wait`, inspect processes, poll or rerun. The wrapper owns infrastructure retries.

Return success with `"checks":[]` only after exit zero on unchanged source. Report missing, unknown or nonzero results to the original owner with the exact assertion or setup error and log reference when available.
