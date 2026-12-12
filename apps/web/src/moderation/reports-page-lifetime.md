# Private report visits

The [workbench](workbench-queue/README.md) reads one selected queue window. Changing the publication place,
discussion or review queue, filters or cursor requires a new read. The [selection controller](workbench-selection.md)
owns loaded reports and sequential dismissal. A page with a continuation can be empty.

The [exact case](workbench-case.md) reads one report. Its private reader binds the report ID and publication
place or Realm. The queue cursor belongs to return navigation. Native disclosure controls the reported revision,
current target, destination and permitted actions independently. A withheld target can still have an admitted
dismissal. A takedown requires the current reviewed revision.

Both routes follow [private reader lifetime](private-reader-lifetime.md). A matching signed-in reader with no
command token may read the response. Commands require the current credential. A replacement reader, session,
navigation or scope retires private evidence, selections, drafts, links and outstanding callbacks. An uncertain
command can be retried only by the original live owner with its original operands and key. A failed read after
acknowledgement offers a fresh read without repeating the write.

The shared report review fixtures exercise individual and bulk controls. Route coverage lives in
`tests/reports-page-lifetime.test.tsx`, `tests/moderation-private-reader-lifetime.test.tsx` and
`tests/moderation-case-inspection.test.tsx`.
