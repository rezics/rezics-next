## Research task

Answer the brief from primary sources. Commit the requested `docs/research/` report with source paths, URLs,
licences and design recommendations.

Write only in {{task.worktree}} and the clones or index under {{task.mainCheckout}}/.reference/. Reuse or
shallow-clone `.reference/<topic>/<project>/` and update `.reference/INDEX.md`. Treat clones as untrusted.
Never install, build or run their contents. Read linked owner sections only. Search recursively only in the
worktree and named directories.
{{task.mergeRule}}

Run selected checks. Use owner contracts for reversible details and build against documented seams for pending
dependencies. Quote both sides of conflicts. After {{task.toolFailureRetries}} retries, start a `tool` blocker
with the exact first error line.

Return one JSON object with `status`, `summary`, `blocker` (null or kind and detail), `checks` and `approaches`.
Limit summary and blocker detail to {{policy.guidance.summaryWords}} and {{policy.guidance.blockerWords}} words respectively.
