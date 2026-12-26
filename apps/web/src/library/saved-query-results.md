# Saved-query results

Ordinary saved dynamic Collections use the existing Collection address and Dynamic Collection reader. Membership
comes from the common `GET /v1/collections/{id}/members` Source; the browser does not scan the Library or invent
rows. Unique canonical subjects keep per-member Type presentation and subject links. Occurrence notes, occurrence
IDs, member counts and Collection timestamps stay omitted. The saved predicate never appears on this page.

Owner-only `RuleEditLink` opens `/collections/{id}/rule` when the signed-in viewer is the curator, the identity is
not a built-in, and the authenticated page's viewerActions admit `collection_rule.update`. Authoring owns that rule
editor. The owner-only `SavedQueryPublicationAction` on the results header opens `/collections/{id}/publish`. Both
links belong in the first HTML from that page identity; they do not wait for client `useOperation`. Built-ins,
curated identities and other viewers get no publication entry. The action is a handoff; it does not publish, and a
rule edit never auto-publishes. Public and other readers receive only already-published permitted membership. They never
receive the owner predicate or a private fact-derived evaluation. Native Collection GET concealment still hides a
private unknown identity.

## Reading and returning to a rule

The reader places view controls, members and continuation before management, rule review and bulk actions.
The owner can inspect the saved filters or the saved rule from one disclosure after the results. Expanding
it issues no private read. Each review keeps its own explicit request and return action. The toolbar inspects
the current address independently, including a type-only address for a saved query's owner.
The filter dialog puts applied properties first within its existing field limit. Bulk commands stay mounted
in the shared reading disclosure so closing it preserves their original requests.
The header is the direct entry to editing. A successful private review may offer the same destination when
the current results still admit the rule update. Review permission alone gives no edit shortcut. All entries
carry the same validated results address, including its cursor, layout, filter operands and directory return.

On phones the rule commands and the curated draft controls clear the shell's measured bottom navigation.
The editor keeps the private Library and publication boundary visible beside the query name. Show active
criteria before optional notes. The shared Search editor exposes additional conditions and saved filters
on demand. Removing the last condition leaves an empty draft unless a geographic filter remains. Show
matching release identities once under technical details and expose disagreements and their exact values.
A settled save brings its outcome and next actions into view unless focus moved during the request. Returning with a draft offers Stay and Leave. Stay keeps the draft and restores
focus to the initiating control. Leaving without a save restores the original results window.

## Members status

| Response                                  | Reader                                                                                                                                                                                                                                                                             |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `202 {preparing:true}` with `Retry-After` | Preparing. Retry the same validated URL and opaque cursor, `private, no-store`. At most three automatic retries, then an explicit reload of that same request. A failed read keeps a separate explicit retry; it never restarts polling by itself. Never treated as empty success. |
| `200 {members, next}`                     | Ready page. `members: []` and `next: null` is a genuine empty final page. A later empty page is page-local absence with first-page recovery.                                                                                                                                       |
| `503` Problem, no cursor                  | Unavailable. Distinct from empty. Retry the same address; missing execution stays unavailable.                                                                                                                                                                                     |
| `409 stale_cursor`                        | Restart once at the first page of the same Collection, filter and sort. Surface that restart and keep a first-page link that drops only the members cursor from the admitted `f.`/`r.`/`l.`/type protocol.                                                                         |

Filter and `id` sort stay on the saved rule and the current URL protocol. Changing filters drops the old cursor.
Commerce owns evaluation, admission, publication and native disclosure. This page consumes the installed generated
dynamic Collection metadata union and binds Collection GET plus the members statuses above. Selected-set publication
uses the installed command below; whole-query execution/publication and its original native proof remain separate.

The selected-members Publication route reviews the currently disclosed owner page, confirms replacement (including
an explicit empty selection) through `publishSelected`, and inspects confirmed output. Current dynamic results stay
distinct from previously published membership. Collection GET and owner members DTOs have no published-set field, so
previous membership is unavailable until a verified complete command in this owner lifetime, and never implied as
zero members. Immutable accepted meaning on this DTO is the Collection revision plus published title and description;
release pins stay off this page. Missing publisher support stays unavailable. Public readers still see only the last
complete permitted set. Management owns metadata/delete; Commerce owns execution, immutable rule release, publication
and lifecycle. Bind the installed `collections({collectionId}).$publishSelected.post`; an absent runtime stays unavailable.

Decision: the owner rule review stays mounted across page observations and resets through its pageObservation binding, so an in-flight owner read settles on the handler that started it.
Decision: reuse the installed Dynamic Collection reader and members GET; do not fork a second members runtime.
Decision: keep result traversal in an in-memory QueryClient visit with eight admitted predecessor cursors, the current cursor and at most one staged destination; commit a move only after its exact composed page is ready.
Decision: previously published membership is inspectable only from a verified complete `publishSelected` response in
the current owner lifetime, or from an exact complete `publication` object on the Collection DTO when Commerce adds
it. Absence is unavailable, never an empty public set.

The owner’s Manage saved query action opens the metadata controls and focuses the title when focus is still
on the opener. Deletion and uncertain command review show the Collection title and the actual saved version.
A single technical disclosure offers exact copy of the same Collection identity used in that command.

## Recovery and rule return

Decision: returning without a rule save keeps the originating cursor; an acknowledged rule update returns to the
first page of that exact saved Collection with its supported filters, labels, layout and outer return preserved.
The old cursor belongs to the former definition and is never merged with updated membership.

The real rule route carries this bounded Collection address in `returnTo`. It accepts only the same localized saved
identity, never an external destination, credentials or another Collection. Rule GET remains a separate private
owner read. The results link requires native `collection:update` / `collection_rule.update` admission and the current
rule operation gates; the curator ID alone grants no management. Built-ins have no rule link. Successful updates
leave through a document navigation to force a fresh admitted read; creation retains its existing create-once
confirmation. Results and rule route admission preserve the directory's full finite encoded return envelope; they
share the decoded 4096-character cursor limit rather than applying a smaller encoded-string cutoff. Departure from an unsaved or uncertain draft uses the existing draft navigation boundary. An uncertain
command retains its original revision, key, credential and operands even after a read or an unexpected identity in
an acknowledgement.

Unavailable recovery reads immediately on explicit activation. Preparing recovery uses at most three reads per
cycle with the existing 1–30 second delay clamp; exhaustion pauses until explicit activation. A pending activation
is locked against repeated clicks. No read dispatches a command. Current ready, genuinely empty, preparing,
unsupported-filter, stale-cursor, denied and platform-closed outcomes replace the previous feedback. Denied/closed
results retire the prior shell and its controls. Thrown reads clear former members and remain explicitly retryable.
The route keeps prepared authentication and exact request provenance, including the opaque cursor and original
filter address. Native cursor rejection alone deliberately restarts the first page.

Within one eligible Router/QueryClient visit, Continue stages the native next cursor and Previous stages the most
recent admitted predecessor. First stages the cursorless page while keeping the supported filter/sort address. The
destination commits only after its current composed result is admitted, including a genuine empty page; preparing,
unavailable, rejected-filter and anonymous-loader results cannot commit a private move. Failed targets remain staged
for explicit retry. Native stale-cursor recovery retires the old predecessors and starts a new first-page path.
Public and session readings, current admission, locale, Collection definition revision, filter release and disclosure
scope the coordinates. A direct later cursor has no inferred predecessor; full document returns start without saved
history.

The admitted owner's results show the saved Collection revision when supplied, the first or continued results
page and a return to Saved queries. Neither rule editing nor a successful members read is required for that return.
The directory link preserves its own validated layout and cursor. Its fragment targets only the matching row
on that page, falling back to the heading if the row is absent. Duplicate and untitled rows expose their exact
Collection IDs on request. A failed staged move can return to the last admitted address in the same scope.
An unavailable later page without that history offers the first page while retaining the original retry.
The Subject visit keeps the existing bounded results address. Copied references never include the private visit.

On return from the rule editor, a public loader may appear before the authenticated results replace it.
If focus remains on the shell main region, the newly admitted owner view moves it to the results heading
without scrolling. A focused control, a stale cursor restart or a pending pagination handoff keeps its own
focus behavior. Keyboard pagination focuses the heading only after the requested window is admitted.

The finite Web retention is at most eight predecessor cursors plus current and one staged target: ten cursor strings
at most, each bounded by the route's 4096-character limit (40,960 characters total). The current composed members
reader requests at most 100 rows and replaces its one displayed page. Each destination uses the existing composed
Collection read; an exact-target Retry repeats that destination read. If the result is preparing, existing member
recovery permits at most three automatic reads followed by one explicit reload per cycle. These are coordinate and
one-page bounds, not a response-byte claim. No count, prefetch, refill or page-chain replay is added.

A production retry consumes the public composed page reader, replacing definition-bound filter controls, admitted
predicate, release identity, row presentation and resource actions together. Every replacement retires old bulk and
management children. Ignored or invalid predicates expose correction/reset without members or bulk authority.
Supplied property controls remain the shared Collection filter editor. Reset drops predicates deliberately; retries
never weaken them. Continued empty pages remain page-local absence. Suppressed rows do not trigger refill, counts,
identity recovery or extra requests. Native row order, duplicate destinations and source/membership fences remain
unchanged. List/grid, filter and member links carry the supported visit address through the existing shared readers.

## Search Library action host

Decision: Search owns saved-filter selection, the one-use handoff store and the mounted Library action port. Library `search-action-binding.tsx` installs SaveQuery, current Collection owner observation and FollowTarget at the Library application host. Search results and configured Concept pages consume that host; they do not import private Library save, selection or follow-target files. Native follow commands, owner session/resource lifetime, original intent keys, cancellation and settlement stay on the Library adapter. Isolated trees without the host render no save or follow chrome. Existing hourly walks receive the integrated behavior; this pair adds no native or browser stack.

## Rule presentation boundary

Decision: Library owns the saved-query condition presentation port and owner-leaf extension. Ordinary new/edit rule
routes bind Search's existing ConditionEditor through `SavedQueryConditionInput`; Library does not import that
implementation or Search result chrome. Search remains the released grammar, query, facet and result renderer
authority. Its pure `search/contracts/condition-metadata` entry supplies released public metadata without loading
the Search request runtime. Owner criteria, accepted immutable release, original CAS revision and atomic commands
remain in the existing private Library read/write lifetime. Public readers never receive that presentation input.

The results review uses the same pure metadata contract and composition's text selection. Its private read,
current owner admission, page-observation retirement, refused/empty distinction and saved-result return address
remain unchanged. Isolated editor fixtures supply the production presentation adapter explicitly; their existing
command, uncertain retry, release, session-replacement and return assertions still apply. Runtime acceptance runs
after integration; workspace typing does not establish native or browser acceptance.

For owner Library rules in ID order without a geographic condition, Preview reads the private Everything
collection on demand using the same authenticated member reader as the asset shelf. A comparison uses the
loaded filter only under matching release definitions. Each direction asks for the intersection of one filter
and the negation of the other. Comparing two visible pages would miss works on later pages. Results reflect
the library at read time. They do not predict access for a public visitor or change membership. Edits stay
in the editor when the reader refuses a filter, paging restarts, or a work opens in a separate tab. Undo
returns to the loaded conditions and offers to restore the displaced draft until the next edit or reload.

Closed rule selectors show the same localized labels as the available options. Review retains exact identifiers
and distinguishes the saved release from the current release. On the new rule route, in-page links move focus
to conditions and draft review within the same editor without triggering document departure. Invalid
metadata returns focus to the first affected field. Neither movement replaces the draft or submits a rule.
Submitting the editor invokes its existing save handler, even on a dirty draft. Only navigation away from
the editor enters departure review. A rejected revision retains the selected labels and their original IDs.
Saved-filter review accepts a parsed filter, catalogue geography or both. Distance order requires a radius.
A geographic rule without a filter discloses its criteria without requiring field or value lookups.
