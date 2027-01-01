# Realm question management navigation

This follows [Web](../../../../../docs/areas/web.md), the current [types](types.ts), [page](page.tsx),
[address](address.ts) and [named route](../../routes/realms/$id_.questions.tsx).

## Managing rating definitions

Open rating questions from Publishing in Manage Realm. The [native projection](../../../../../services/kernel/src/rating/README.md)
discloses the exact Realm ID and independently supplies action advice. Only create advice indicates current
Realm management access for the return to `/realms/$id/manage?section=publishing`. A readable directory without
that advice explains read-only access and returns to the public Realm. No title lookup or public discussion
query runs. A denied command withdraws the inspection and all actions until an explicit read succeeds.

The [December 12 GitHub Discussions review](../../../../../ref/web/reference-structure.md#outside-references)
kept the selected scope visible beside the matching list. Here the active directory stays beside the selected
definition on wide screens. On phones the definition and its actions come first, with a keyboard jump to the
directory. The exact selection can be retired or outside the current page. It owns its own caption history.
A directory row gives the caption once, the rated object, range and step. The immutable meaning, scale and
revision details come from the selected observation. For matching captions on the same rated object and
scale, show the [meaning excerpt](../question-presentation.ts) in the directory and confirmation, and carry
the same short reference through the selected definition. Include the exact selection even outside this
directory page. A matching historical caption belongs to the selected question. Show its current caption
and question reference beside the history heading to distinguish it from the caption author. The definition
revision disclosure offers the exact question reference. Caption history uses admitted author names and handles.
Unnamed authors retain a copyable reference alongside their account status. Never infer an author from the viewer.

Review one change at a time. Creation includes the rated object and scale in departure protection even before
typing a caption. Caption review uses the current caption revision. Lifecycle confirmation names the selected
question and explains its effect. Activation, cancellation and successful readback use their original focus
owners. A pending caption move keeps the same question’s last labels visible with its controls disabled.
New selections, denial and retirement cannot reuse that display. Check manager, read-only and denied visits,
long captions, independent paging, conflicting revisions and uncertain retries at desktop and phone widths.

The directory keeps the exact Realm ID under Realm reference. During [creation and review](definition.tsx),
show the admitted ID in full and offer its Realm home in a separate tab. Never infer a name from the address.
Review the caption as the question title, followed by the rated object, fixed meaning and scale. Publication
adds the question to this Realm’s active list. Only the caption can change later. Existing answers stay with
the same question. A different meaning, target type or scale requires a [new definition](../../../../../services/kernel/src/rating/docs/questions.md).

New definitions start at 0–10 in whole points. Preview the actual scores before review and publication,
and when inspecting a definition. A custom 0–20 scale keeps its values. Explain the low and high endpoints
in the fixed meaning. [Realm rankings](../../../../../services/kernel/src/rating/docs/realm-order.md#search-order-and-evidence)
put higher scores first. A cleared minimum is missing even when zero is allowed. When the step cannot reach
the maximum, remove the preview and identify the invalid scale before review.

An uncertain command keeps its review locked to the original request. A stale caption returns to editing.
Keep the proposed text for the same admitted question, compare it with the latest caption and require a
new review. If the conflict read fails, the visit can retain editor input through Retry. Never restore a
draft across denial, visit replacement or missing action advice. No draft is written to browser storage.

## Visit and command contract

Decision: creation acknowledgements compare scale operands by value; JSON property order cannot turn the committed original definition into an uncertain command. A different scale remains uncertain and cannot select a new question.

Commit the acknowledged creation and its idle command state before requesting navigation. The
ordinary departure guard then sees the saved review. Recheck the visit and read generation after
the commit and select the exact returned ID without the previous directory cursor. Other moves
still require the existing draft decision. An uncertain result cannot select a question.

A fresh creation carries focus across the route remount for that navigation only. Focus the
admitted question heading once, or the recovery action if its first opening or read failed.
Moving focus, pressing Tab, using the pointer or changing account cancels the request. A retry,
another selection or a later visit to the same address cannot replay it.

Opening this private route can [refresh a credential](../../../docs/auth.md#token-refresh) before
binding a new visit. Disable speculative preparation. Management reads, history and commands
remain bound to the original episode and cannot refresh into a different one. If preparation
is unavailable, Retry questions reopens the exact address. An account change retires the visit.

The existing management reader and commands own admission, immutable definitions, caption compare-and-set,
lifecycle and authorization. This consumer only navigates their current native windows.

Decision: the management read calls the installed Realm management callable through the bounded client, and page and selection types derive from that installed response. Its closed management and caption-history schemas are runtime exports of `@rezics/client/question-management-schemas`. The official generator emits them as byte copies of their Kernel source (`CLIENT_RUNTIME_ENTRIES` in `services/kernel/scripts/client.ts`), so [native](native.ts) validates HTTP bodies with those published schemas and no Kernel path. The copied valibot page/history contract is removed. Caption, lifecycle and create acknowledgements use the mounted `QuestionLabelResult`, `QuestionLifecycleResult` and `QuestionCreateResult` bodies; a current question readback cannot acknowledge an uncertain command. A native.ts source-text assertion that excludes Kernel imports proves neither published schema parity nor Worker loading.

Decision: a caption movement that Leave admits keeps the question visit; only a departure from the page retires it. Leave for a local caption movement does not invalidate the movement that asked for it.

Decision: Previous uses admitted predecessors only; First deliberately reads the null cursor. Each independent
stream commits its staged target only after exact admitted success. Retry reads that same failed target. A direct
visit has no invented predecessor. A successful return truncates the abandoned branch; First clears it.

The named route retains one eligible visit in its existing QueryClient, surviving ordinary cursor and keyed page
remounts and Router Back/Forward. Its existing navigation observer distinguishes these movements from replacement
of an equal source. Realm, selected question, caller/credentials, locale or source retirement discards both coordinate
paths, including A–B–A replacement. Selection keeps the route's existing reset and fresh inspection semantics:
directory cursors bind the exact selected question. Caption coordinates belong to that question and original visit.
Inactive loader metadata is not cached, so an old loader source cannot be replayed before a fresh preparation.
No previous page bodies are cached. Returning always uses the existing readers, including caption readmission.

Each stream retains at most eight predecessor cursors, current and one staged
target. An unselected directory or a deliberate directory move follows up to
three empty addresses through the same route, replacing each skipped address.
A deep link to a question keeps its selected inspection. History follows up
to three empty continuations within the original caption read. One turn
therefore checks at most four windows of 20 rows. No page bodies accumulate.
At 4096 code units per cursor, ten positions plus three skipped addresses per
stream cost at most 106,496 code units across both streams. The caption reader
uses the shared bounded cursor check. A repeat restarts only on request.

Directory movement uses the existing Router departure blocker. Caption movement requests the same OwnVotesDeparture
decision locally; Stay changes neither coordinates, drafts nor selection. Leave is applied only after the original
authority is still current. Pending/uncertain commands remain locked with their original sender and operands.
Keyboard movement can focus only its region heading, and only while its original focus epoch remains eligible.
Forced retirement continues to remove private presentation synchronously through the existing page lease.

Empty first, sparse continuing and empty terminal windows have separate copy in every launch locale. Illustrative
stories and focused consumer tests do not establish installed native or signed-in browser acceptance; the original
controller retains native, command acknowledgement/current-reader/focus, classification and browser checks.

Decision: the six-persona walk for this page runs as the seeded question-management walk under worker-check, so the check owns the walk stack, its startup and its cleanup. Its acceptance stays open until a check passes every recorded step.

Decision: this landing typechecks the installed management receiving (the POST callable's `data` union, then the mounted 201 body). Treaty types that POST as the settled response, so acknowledgement awaits its data union instead of `ReturnType` of a Promise. Every changed workspace must pass its full typecheck; producer-contract repairs go to the failing callers. The focused mounted suites, generator closure test and installed-package schema test remain the fewest pins for this source landing; six-persona stories and signed-in browser walks stay with the original held remainder. Installed declarations resolve SQL through `.sql.d.ts` so Web typecheck does not load Kernel SQL sources; diary page types come from `@rezics/client`. Web typecheck runs a separate owning Bun/Node compiler program for every tooling script, including check.ts, record.ts and seeded-content-ratings-reviews-walk.ts; the product program retains Worker globals. Both programs keep Reylo mapping and run even when the other reports diagnostics. Membership and space-page lifetime tests keep a closed space-actions mock; loading the actual module emptied public hydrate and exhausted the check host.

Acceptance state, recorded per stage: specified in the held question-classification walk; implemented as `apps/web/scripts/seeded-question-management-walk.ts`; exposed to a passing check: not yet (the walk has not run past its stack start); tested by the focused mounted suites, the generator closure test and the installed-package schema test that pins the published management and caption-history shapes (`packages/client/tests/question-management-schemas.test.ts`); promoted: not yet.

Decision: restore executable-script coverage through the existing scripts compiler, clearing inherited exclusions and overriding Worker ambient types at that configuration boundary. Use the existing installed-schema and focused management suites; add only a compiler-root regression for the concrete omitted-script defect. The earlier 22 unit passes remain inputs, while unavailable or budget-refused workspace compilation stays pending. Driver/check recovery and the six-persona native/browser/root journey remain with their existing controller owners.

Decision: the fewest tests pin script-root coverage, compileWebPrograms numeric status, live/unknown/explicit-deleted contribution projection, publisher missing `zones/subjects` emission, and that the ratings walk imports rating IDs without Worker session modules. Existing erasure, mention and Imports review assertions stay unchanged. No stories.

Decision: receive Commerce shared selector/server and copy-loans installed contracts. Vite owns fixture transform; `server.ts` does not import fixture bindings. Loan types follow the generated `copy-loans` route. Loan semantics stay with Commerce. Native and served walks remain postlanding. Existing vite-config assertions stay; add only the server-import, selector and mounted copy-loans pins.
