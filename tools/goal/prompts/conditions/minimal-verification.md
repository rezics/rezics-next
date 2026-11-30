---
defers: [browser, native, root]
---

Verification is minimal. Defer ordinary acceptance and native, browser, root and growth suites to the dev verifier. Deferred checks require no retry.

- Typecheck each changed workspace with `bun run --cwd <workspace> typecheck`. Include payment, payout, order settlement, points or balance tests when changed. Reuse unchanged passing evidence.
- Order producers before consumers. Use `&&` only for real dependencies (`sh -c 'cmd1 && cmd2 && cmd3'`). If a prerequisite fails, mark dependent checks unverified and run independent checks.
- Run independent cases together in their owning runner and collect all failures in one wrapper submission (`{{task.wrapperInvocation}}`). Kernel/Auth may use compiler DB/host. Keep `KERNEL_CHECK_REMOTE` as configured and allow remote placement.
- Group failures by cause and rerun only affected checks after repair. {{task.minimalOwned}}
