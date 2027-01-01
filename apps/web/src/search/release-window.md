# Released-edition group visit

Groups follow [continuous Search](results.md#result-traversal-and-native-windows) with addresses
from [releaseSearchHref](release-search.ts). The loader and observer share a query key. A paired
browser return selects the clicked group's cursor before the loader runs. Neighboring batches
that shared the viewport can refresh directly. The browser entry contains no result snapshots.

The public reader and response origin guard dispatch and acceptance. A new checkpoint replaces
the retained groups. A replacement reader or restored document requires fresh results.
Each group owns its [child disclosure](results.md#release-child-windows) independently.
Leaving the retained list cancels child reads. Returning from a child focuses the group's
closed disclosure without reopening it or replaying child requests.

A temporary failure keeps the admitted groups. Retry at the failed cursor. A producer's preparation
cursor advances automatically while the visit is visible and online. Check at most 32 follow-ups
before offering to resume. An unfinished preparation adds no position and can revisit the same token. Stop on a cycle through other preparation tokens. Denial or an expired snapshot
withdraws the groups and their actions.
