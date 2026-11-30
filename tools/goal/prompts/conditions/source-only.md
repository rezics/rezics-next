---
defers: [browser, native, root]
---

Source-only delivery is authorized. Follow `docs/development/delivery.md#direct-source-integration` and its phase handoff. Commit coherent source. Defer typing, builds, captures, worker-check commands and test work, including test authoring for coverage. Preserve existing tests and product contracts.

{{task.sourceOnlyContinuation}}

Preserve original check IDs, commands, results, logs, compiler grants and cleanup obligations. Use delivered results to repair source without new checks or retry-manifest reruns. Return waiting only for an owned running check, using its bare UUID. Do not poll or interrupt it. Report source completion with checks unverified. Only applicable passing evidence counts toward separate acceptance, including money and control-plane work.
