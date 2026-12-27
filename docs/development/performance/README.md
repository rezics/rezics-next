# Measuring product performance

A reader searches for an edition while an author publishes another Book. Did the reader get the
right result in time? Can the author retry safely? Can a new visitor find the Book? A low response
time answers none of these on its own.

**Single-host acceptance remains open.** Keep the HTTP service and publisher on shared CPUs with
independent admission limits. The [serving decision](product-serving.md) explains the creation
shortfall, how to reproduce it and what would justify another capacity comparison.

| Question | Start here |
| --- | --- |
| Which action failed under load? | [Journey checks](journey-status.md) connect each outcome to its workload and first failure. |
| What did the person see and when? | [Production Web visits](web-visits.md) cover startup, reading, editing and returning on two devices. |
| Can another request reuse the work safely? | [Search under change](search-service.md) covers shared openings, withdrawal, recovery and retirement. |
| Which operation grows beyond its budget? | [Cost checks](launch-costs.md) derive bounds for reverse credits, repeated renames, Context changes, erasure and sitemap publication. |

The [Performance area](../../areas/performance.md) owns the release thresholds. Use the
[workload runner](../../../scripts/performance/README.md) to collect observations and the
[Kernel contract](../../../services/kernel/performance-contract.md) to count native work.
Keep raw logs, identities and returned check directories private. A useful comparison identifies
its revision, population, deployment, workload, first missed condition and remaining uncertainty.
