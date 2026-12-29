# Can I try another release without losing yesterday’s decision?

[Current contract](../../capabilities/benchmarks.md#decision-sheet)

A timetable editor has compared two releases for extraction, station name translation
and latency. A third release appears under the same display name as the second.
The editor needs to hold the first release and the requirements fixed, then revisit
both comparisons after a publisher corrects a table. I would keep a named sheet
for each ordered pair. A [dated text record](modelrecord.md) remains useful for what
the editor saw yesterday. Opening its links does not restore an editable comparison.

## What a saved comparison should remember

The [Aim bookmarks guide](https://aimstack.readthedocs.io/en/latest/ui/pages/bookmarks.html)
describes saving an explorer view with a title and description after adjusting search
and aggregation. The reader can identify a view by query and metrics, reopen it and
confirm deletion. I read the [bookmarks page](https://github.com/aimhubio/aim/blob/v3.29.1/aim/web/ui/src/pages/Bookmarks/Bookmarks.tsx)
and [card](https://github.com/aimhubio/aim/blob/v3.29.1/aim/web/ui/src/pages/Bookmarks/components/BookmarkCard/BookmarkCard.tsx)
in Aim 3.29.1 ([Apache 2.0](https://github.com/aimhubio/aim/blob/v3.29.1/LICENSE)).
The list keys entries by bookmark ID. The card links by explorer type and app ID,
shows the advanced query or the regular search and selected metrics, and asks for
confirmation before removal. A name helps find the work. The underlying identity
still matters when names coincide.

The [LangSmith comparison guide](https://docs.langchain.com/langsmith/compare-experiment-results)
uses the first selected experiment as the initial reference. The reader can change
the reference, add or remove experiments, filter for regressions or improvements
and inspect individual examples. The transferable idea is to keep one side fixed
and make the change easy to inspect. These were documentation and source visits.
I did not connect a project or run an evaluation.

REZICS has published observations, sometimes from different sets of examples.
It cannot attribute a difference to a particular example or rerun a saved query
to recover the same releases. I would reserve experiment-level regression review
for a system that holds the inputs and outputs. Here the durable selection is the
ordered IDs and the exact public report scopes, with a fingerprint for each row.
A label search or a fresh directory page could substitute a different release.

## Try the other Kestrel

In the Web fixture, compare Kestrel 3.2 with Kestrel 3.3 ending in 14.
At an 80% accuracy minimum, 84.5% passes and 0% misses. At a 7% translation
error ceiling one source puts the second release at 6% and the other at 9%.
A note about the conflict belongs to this pair.

**Copy and change B** keeps the requirements. The Kestrel 3.3 ending in 13 reaches
88% on extraction. It has no translation observation in either selected report.
That could reverse the extraction choice. If translation coverage is mandatory,
defer the switch. Carrying over the 6% result or the earlier note would give the
editor a reason to choose a release the translation reports never evaluated.

Use **Saved sheets** to return by name and release IDs. Only the selected pair
needs its reports reread. A changed row loses its old target judgment until reviewed.
A failed read leaves a visible gap and prevents copying the set. When the editor
needs a different first release or entirely different evidence, start separately
from that public comparison. The browser holds four pairs per local scope. A fifth
requires a deliberate discard. This saves repeated setup and bounds the work on
return. It costs a fresh check before copying and again on opening the new pair.
Teams needing a shared history, several alternatives for the same ordered pair,
or recovery after browser storage is cleared need a separate record.
