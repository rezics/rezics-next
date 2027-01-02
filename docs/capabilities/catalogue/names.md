# Names, aliases and language corrections

Check whether a spelling is a title, alias, description or sourced statement. Keep the work’s language, the
reader’s preferences and the language of each edit separate.

[Catalogue guide](README.md) · [Profile reading](people.md) · [Authored text](text.md) · [Evidence](sources.md) · [Changes](changes.md)

## Work title variants

The ordinary work overview exposes the labels and aliases in its already admitted Subject reading, grouped by
supplied language. Exact duplicates share a row within one language while retaining title and alias roles; spelling,
punctuation and diacritics remain unchanged. The disclosure does not replace the page heading, cover or action bar.
The selected title uses the existing composition language selection; a fallback is explained locally. Original
language remains unknown without native evidence. Sources retains the Subject and selected Realm.

The public disclosure admits at most 262,144 serialized UTF-8 bytes of labels and aliases as a whole;
above that presentation budget it shows unavailable rather than a partial list advertised as all supplied names.
This is a Web admission limit, not evidence of a native producer bound. No requests are made per name or language.
Session observation changes retire the reading until a replacement page source arrives.

The ordinary work disclosure checks the current admitted release descriptor and its ancestry; `summary.types`
repeats the release descriptor's bases but does not establish that the descriptor is currently available. Missing
or unsupported descriptors grant no work identity. The page aggregate includes the existing Global mounted Terms
operation advice (`statement:propose`, `subject.terms`), independently of public disclosure. Advice distinguishes
loading, failure, refusal and signed-out state. Only failed advice has one explicit refresh; replacing the page
reading starts a new visit. It never retries the Subject or each language. Terms re-reads its original native
candidate and authority and retains its existing draft/uncertain-command recovery.

One bounded browser-history value and the validated same-locale `via` restore work/people names expansion,
mounted groups, group/row windows, filter and Terms/Sources focus. Filters stay out of URLs. Binding includes Subject,
actual Context, selected Realm, locale, release/revision and session-cache incarnation (including weak query identity).
Changed bindings refuse restoration. No credentials or editor state are retained. A fresh page may restore; retired
source objects never revive, including A-to-B-to-A, locale replacement and session refresh. Late copy/advice cannot
update them. History owns the value, without a registry, retained catalogue or former reading list.

Exact-name focus carries language, label/alias role and SHA-256 identity of the exact JSON spelling,
without copied spelling or row indices. Validate against fresh finite names and connected copy controls. Removed,
moved-language, changed-role or unmounted names show changed-reading recovery at the current language summary,
or names summary if absent. Connected visitor focus wins. Presentation exposes current group/name targets only.

Sources uses validated same-locale `via` with the selected Realm. Back, Forward and explicit
`SubjectSourcesPage.returnTo` share the closed history descriptor through the Names return adapter. Without state
(including new tabs or over-budget descriptors), navigation still works; return focuses fresh names and restarts
the window. Sources owns native disclosure and provider selection.

### Supplied names cost

The native input producers are `checkSubjectStructure` (`packages/definitions/src/validate.ts`: at most 512 total
terms/statements, 250 UTF-16 units per text, 32 aliases per language) and `patchTerms`
(`services/kernel/src/semantic/terms.ts`, validating the complete resulting term set). `FACT_LIMIT = 512` in
`write-facts.ts` bounds one fact write; it does not by itself bound examined revision history. The native language
pattern has no maximum tag length. `DEFAULT_BODY_LIMIT = 1,048,576` bounds ordinary HTTP input, not an aggregate
Subject response or all import producers. `MAX_PAGE_READS = 16` and `MAX_PAGE_COST = 128` bound a composition plan's
reads/Subject cost; `RELEASE_LIMITS.bytes = 4,194,304` bounds one released definition artifact, not the whole page.

Let R be actual serialized UTF-8 page response bytes, T its labels/aliases bytes, E encoded name/language entries,
and A the actual bounded-operation action-response bytes. The response producers `responseResult` in
`services/kernel/src/presentation/reads.ts` and `respond` in `presentation/http/pages.ts` decode/serialize complete
responses without a generic response-byte ceiling. Charge O(R) response decoding and O(T + E) admission/grouping,
including temporary JSON/UTF-8 encodings, even when T exceeds the 262,144-byte presentation budget. Text JSON alone
can use 1,500 bytes per 250-unit term through escaping; language keys add their actual encoded length. Consequently
512 valid Japanese 250-unit names already exceed the presentation budget. Such an admitted response is unavailable
as a whole, never a truncated list. Neither the presentation budget nor input/write limits prove a native SQL or
whole-page byte bound; the complete response remains owned by the existing page reader.

One work visit uses one page projection request plus one existing Terms authority request when signed in (zero for
signed-out); the latter is included in the Web page aggregate. A people visit uses its existing one authority read.
At most one explicit failed-advice refresh adds one action request and its A bytes. Opening Terms adds one original
Subject projection, one current authority read and a definitions read (at most two native requests on a cold cache: active pointer and
released artifact) under existing Terms recovery; charge their
actual complete response bytes, not T alone. No grouping, opening, paging, filtering or copying adds requests.
The exact Terms commands and drafts remain private editor-owned state and are not charged as names-return payloads.

Names retain one admitted O(T + E) projection (T <= 262,144), a filter of at most 250 UTF-16 units, at most
`PEOPLE_NAME_GROUP_WINDOW` (8) mounted language groups and `PEOPLE_NAME_ROW_WINDOW` (24) rows per group (192 rows).
Copy state is per mounted control. Return decoding accepts at most 8,192 UTF-8 bytes with at most eight bounded group
descriptors, the current query/window, and one finite focus intent; browser Back retains one such value in its
history entry, with no traversal of obsolete entries. Sources uses its existing validated `via` address and current
bounded request; returning uses the ordinary current work read. Exact-name departure hashes one admitted spelling;
restoration hashes only names with the current language and role, at O(T + E) cost and O(E) temporary digests.
Connected targets are bounded by the mounted window and released on unmount. Three-scale composition cases
at 64/512/4096 unrelated Subjects and obsolete history charge the same local projection, action refresh and handoff
work. They establish no native examined-row bound or executed browser/visual result; native and browser acceptance
remain integration-owned.

## Person and Character supplied names

The existing public Person and Character profiles expose one compact supplied-names disclosure. The selected page
label and a supplied fallback are distinguished from supplied labels and aliases. Matching text never joins a Person
to a Character or implies a legal name, persona, romanization, original language or provider verification. Language
groups use native language labels and text direction. Exact duplicates retain each supplied language and label/alias
role. Names have no inferred statement-level source attribution.

The people view imports the work-name grouping/admission producer, with work-only original-title metadata excluded.
It admits the entire labels/aliases response within the same 262,144-byte UTF-8 presentation budget; oversized,
malformed, empty, retired and empty-filter results have separate states. The limit does not establish a native
producer bound. Filtering searches only admitted spellings, without normalizing punctuation, scripts or diacritics.
The names filter, open, copy and continuation controls wrap at phone width and are at least 44px in both dimensions.
`person-identity-credits` covers current Person identity, keyboard entry and unconfirmed recognition.
No catalogue-wide or provider completeness is implied. At most eight groups and 24 rows per group are mounted, with
explicit local continuation. All admitted groups and names remain reachable. Copy results are announced beside the
originating control; late callbacks cannot update a replacement visit.

The finite projection and filter result retain O(B + E) local string/group references, where B is admitted UTF-8 bytes
and E is the number of encoded name/language entries. Mounted name rows are independently bounded at 192. Filter
text is at most 250 UTF-16 code units (at most 1,000 UTF-8 bytes); no filter or name state is added to URLs or shared
caches. Opening, filtering, paging and copying perform no native requests. Current Terms advice uses the existing
bounded mounted-operation authority read once per visit and once per explicit retry. Unavailable, refused and
signed-out advice leave public names and Sources usable. The existing Terms owner reads its original Subject and
retains its own candidate, command and draft state; the names projection is never a replacement edit payload.

### Open the terms editor with this reading

Person/Character names preserve the native selected Context in the validated return address and capture
Realm from the installed page link's final address. Sources and Terms remain unsupported for a non-Global selected
Context; the names stay readable and no Global visit opens implicitly.

The generic SubjectFrame Terms entry carries a separate bounded public origin and heading return;
unsupported Context or Realm requires an explicit fresh Global visit, while `NamesTermsReturn` retains its existing
exact-name restoration.

The names-specific address remains locale, Subject UUID/slug, native `context`, final `realm` when selected, and
`#supplied-names`. Its destination `via` contains that address, without a nested return or copied spellings. The
generic Terms entry carries a separate closed `origin` containing only locale, Subject UUID, actual Context, admitted
Realm when present and one immediate public Subject return. Its return restores the current Subject heading and never
supplies an exact-name locator. `origin` and deliberate `publicReturn` are mutually exclusive; incompatible, duplicate,
malformed, foreign, wrong-locale, wrong-Subject, recursive and over-budget intent is refused. The complete encoded
Terms search is limited to 2,048 characters and 2,048 UTF-8 bytes. A supported Global observation mounts the original
Terms session. Unsupported Context or Realm displays its public return and a separately named fresh Global choice
before Definitions, Terms reads, authority reads or commands mount. The fresh choice retains only the compatible
public return; it does not carry selected assertions, continuation, reveal state or supplied spellings. Existing
`via`, `returnTo=changes`, `NamesTermsReturn` and `NamesHandoff` retain their current grammar and owners; a generic
heading return never replaces a specialized names return. The entry and menu perform no reads.

### Return from Sources to a name

The installed `NamesHandoff` and `PeopleNamesView.captureSourcesVisit` carry the query (250 UTF-16 units), page,
expansion, at most eight group descriptors and exact-name or Sources/Terms focus through ordinary history. The whole
closed descriptor is charged in UTF-8 by `namesReturn` against 8,192 bytes, tighter than the shared return address's
32,768-character limit; its destination search budget adds encoded `via` to its fixed 2,048-character allowance.
The final Realm is included in real hrefs before modifier/new-tab activation.

Fresh native admission precedes restoration. Subject/type, actual Context, release/revision, locale and observed
caller bind the visit; reading/release/reader replacements retire old controls permanently. Changed bindings show
current names and recovery, while missing history metadata explicitly restarts the local view. No provider,
spelling or old authorized payload enters a locator. Filtering/copying adds no read; supported advice retains its
single independent explicit retry. Advice always observes the reader in Global, independently of source
provenance; the unsupported-Context notice identifies that scope rather than inventing a native denial. Generic Terms
origin admission adds no native request; only a chosen original Terms session or public return performs its existing
bounded reads.

The Person/Character consumer supplies its fresh finite projection to the shared focus grammar and connects the
shared presentation targets. Sources explicit return preserves only the already validated closed history state;
new tabs still restart honestly. The consumer adds no other handoff, source read or Terms authority implementation.

## Correct names and descriptions

Edit **Summary** here for each language. The underlying `description` term holds one sentence of
plain text. Use [original text](text.md#original-authored-catalogue-text) for the formatted Description.

The subject header and compact view frame link to `/{locale}/subjects/{id}/{slug}/terms`. This private companion
editor follows the [multilingual terms workflow](#multilingual-subject-terms),
keeping the exact native subject, explicit per-language changes and recoverable drafts through conflicts.
Terms edit and native selection callbacks share the language-opening admission witness; returning to a
language or unlocking never revives retired callbacks, while current native selection stays quiet under its
existing rules.
Rejected term edits offer at most twelve distinct language/field correction routes from exact known pointers
to retained drafts; each selects that language and focuses its replacement input or mode with associated
guidance, while malformed or unknown pointers remain general failures and raw detail remains secondary.

Keyboard Terms Add language and unsaved-language resume focus the first explicit edit's value or mode (name
mode for a new draft), or the language-labeled draft heading for a locked retained draft; invalid tags focus
their associated error input, while pointer use, native selection, moved focus and retired admission stay quiet.

## Multilingual subject terms

The subject header and compact subject frame offer **Edit names and summaries** at
`/{locale}/subjects/{id}/{slug}/terms`. The private, noindex page keeps the exact subject identity and reads native
terms with their quoted ETag. Released Type names use the existing locale fallback; data language is a separate
explicit choice. This is catalogue data, separate from Puck presentation documents and cited statement proposals.

Each language shows original names, descriptions and aliases. Keep, replace and remove are explicit choices;
blank replacement inputs are invalid, never implicit deletion. Only intentional changes enter the patch. Other
languages and drafts survive language switches, denials and stale responses. Remaining labels and aliases use
native limits. Current authority and derived-term eligibility belong to the server; server refusal details remain
visible, and a profile link appears only when the existing canonical account lookup supplies it.

The editor counts fields that differ from the stored terms across all languages. During conflict resolution
it compares the resolved patch with the latest terms. Above 512 changes it keeps the draft editable and
disables saving until the editor reduces the patch.

Discard restores only the selected language's local draft; an added language without stored terms stays removable,
even after discard. Review edits leads to the unsaved fields across all languages, including invalid and
unchanged-value replacements. Blank entries and intended removals stay distinct. Field actions return to the
chosen language and control. A numbered alias selects just that line in the original textarea, including a
blank line. Indexed validation messages use the same selection and retain separate targets for repeated text.
Review and return preserve sibling drafts and never send changes. Both local reset actions lock during submission,
uncertain delivery and stale comparison; they never delete stored terms or send a request.

### Resolve simultaneous edits

A definite stale or conflicting write, or an explicit current comparison, opens a three-way resolution workspace.
The admitted original snapshot, the intended patch and the fresh native comparison stay separate. Overlapping
language fields (exact map presence, exact strings and exact alias arrays) require Keep current, Use my draft or
Edit a replacement; a blank replacement never deletes. Non-overlapping edits are preclassified. Confirmation waits
for an explicit whole-patch review bound to that comparison revision and ETag, then sends only the resolved patch
with a new command key. A second stale result returns to a new resolution. Uncertain delivery stays on the sealed
command. Private comparisons and resolutions retire with the current authority.

The comparison links directly to the decisions. Each unresolved language and field leads to its choice or
invalid replacement. Choosing replacement starts with the displayed draft and preserves edits when switching
choices within the plan. A rejected value keeps the comparison available for correction. Review identifies
the revision and explains when all choices match the current terms and there is nothing to submit.

Replacement is an exact set value for that language field; removal uses Keep current when the current map
lacks it, or Use my draft when the intended patch already removes it.

Navigation is dirty only when the effective patch changes stored terms; staying retains every language draft and the
selected language, and the existing pending-send warning says an unresolved request may finish and is not cancelled by
leaving.

The session BFF preserves identity, CSRF, concurrency, idempotency and native session headers. Native website proof
provisions subjects through ordinary `POST /v1/subjects`; imported field support remains the kernel terms command
that BFF already calls. Uncertain delivery freezes the payload, ETag and key for retry. Stale revisions or
conflicting keys require reload, per-field resolution against the current comparison, whole-patch review and an
explicit new confirmation with that revision's ETag. A successful write is followed by a native read of the
same returned ID; only that read
supplies current terms and the canonical reader address. Failed or concealed rereads never publish a local preview.
The generated client supplies the PATCH body type. A successful response must contain exactly the requested Subject
and positive revision with its matching strong ETag; its returned Session is passed to the immediate current read.
A served 404 is the uniform missing/concealed outcome. Source integration and type validity alone establish neither
native execution nor visual acceptance.

Semantic owns the native terms API. An unavailable operation remains unavailable in the browser; it never becomes
a successful local preview or a substitute catalogue mutation.

## Ordinary multilingual correction

The mounted `subject.terms` operation is observed through current `statement:propose` authority on the
Global Context; the Subject Terms read independently proves current disclosure and revision.

### Correct multilingual Terms with current native edit eligibility

- Touches: the exact currently disclosed Subject Terms/revision, one Global Context reference for the mounted operation and its native Access/disclosure witnesses, bounded language fields, and actual conflict snapshots.
- Bound: one Subject read and one Global viewer-action reference per observation, explicit retry, or pre-command check; no authority read per language, alias, or historical revision, and no grant enumeration. Existing native request and response bounds apply before hydration.
- Growth check: use the existing native Terms and authority captures at three legitimate scales. Grow unrelated subjects, revision history, and grants while holding one Subject, bounded Terms payload, and one command fixed; inspect complete-operation work and strict indexed point-read plans. Report local editor copies as separately named bytes.

The selected operation is `PATCH /v1/subjects/{id}/terms`. Required headers are a strong quoted `If-Match`
containing the actual Subject revision, and the existing quoted `Idempotency-Key`. Its closed request is:

```ts
type TermsPatch = {
  labels?: Record<string, string | null>;
  descriptions?: Record<string, string | null>;
  aliases?: Record<string, string[] | null>;
};
type TermsResult = { subject: string; revision: number };
```

One revision may change up to 512 field and language pairs, independently of the resulting fact limit.
A deletion counts once, as does replacing or reordering one language's entire alias list. Unchanged values
and removing an absent entry count zero. A larger correction returns `400 invalid_request` before writing
a revision. The detail gives the actual and maximum counts. An `out_of_range` pointer identifies the first
excess entry in label, description, then alias order, with languages sorted by tag within each field.

Omitted fields and languages remain unchanged. Null removes that language entry. An alias array replaces that
language's complete alias set. Native language, text, count and request byte limits apply; at least one valid
label must remain. Type, release semantics and derived Account-agent terms cannot be edited here. The native
command is `correctTerms(pool, input)` in `services/kernel/src/semantic/terms.ts`; its
input binds the Subject, expected revision, patch, Actor, receipt key/digest, exact creation authorization,
ordinary no-effect authorization, current Subject read preparation, route key and deadline. Its validation
exports are `TermsPatch`, `TermsResult`, `TermChange`, `patchTerms` and `termRevision` in
`services/kernel/src/semantic/terms.ts`. The mounted closed HTTP schemas are `TermsPatchSchema` and `TermsResultSchema` in
`semantic/http/subjects.ts`. Imports can bind the mounted PATCH and this small result directly. The native authorship
inputs are `revisionResource(subject, revision): Resource`, `REVISION_NS: string`, and
`initializeRevisionAuthorship(tx, {subject, revision}): Promise<void>` from `semantic/authorship.ts`.
The command must predeclare the exact revision resource through the existing creation manifest and parent
creation authorization, then initialize it after the real revision insert. A revision collision requires whole-command
authorization and manifest preparation again within the original deadline; replay initializes nothing.

### Authorize the change and record its revision

The write must require the existing Global `statement:propose` grant together with current Subject eligibility,
Actor, Scope, visibility, redirect and fence checks before inspecting a receipt or producing an effect. Unknown
and concealed Subjects both return 404. A fresh stale revision returns 412; conflicting reuse of a key
returns 422. A denied attempt has no effect. An authorized replay returns its original `{subject, revision}` without
another revision. Unchanged input uses native `noEffect` semantics and the actual current revision. It never
reports a fabricated change.

One native Subject-partition command must atomically append a never-reused revision, current terms, immutable
changed field/language identity and existing command bookkeeping. Its receipt stores only `TermsResult`, never
an old full Item. The response supplies ETag and Session; the browser then reads the actual current Subject.
Per-revision author-resource initialization must use the native authorship producer, and publication must call
the actual `recordSubjectPageTransition` hook. Neither direct Access SQL nor a second permission engine supplies
those obligations.

### Keep original provider support

Ordinary overrides must retain exact original imported term Source support and current tuple/field fences.
They cannot detach provider evidence, turn a taken-down import into native text, or reconstruct withheld text.
The [Source attribution contract](../../../services/kernel/src/semantic/source-record-attribution-contract.md) owns
original `(subject, fact_revision)` support. Current Subject, labels, related, summary and Search readers must
use bounded authoritative term heads, without scanning the Subject's complete history or adding a stale name
cache. Existing personal-payload locators and minimizers must cover every new persisted payload and receipt/event
role while preserving communal identity, the nonpersonal change skeleton, account time T and legal holds.

`correctTerms` now composes the actual native authorship and publication producers. Each changed
field/language switches an indexed `semantic.term_head` pointer to a fresh immutable fact slot. Text stays
in `semantic.fact`, using its existing Source-role capture and minimization; the head stores only technical
coordinates. A head retains its original support transaction even across deletion and replacement. The
`current_term_fact` view supplies current Subject, labels, related, summary, Search and publication reads.
The native revision stores only changed fields/languages and original revision support locators. Source-fenced
current terms or addressed deleted heads conceal the write, including receipt replay; they are never recovered
from stored payload. Empty alias arrays and null both remove that language's alias set. No-op commands use
ordinary Global proposal authorization without declaring a resource that will not be created. Actual writes
retain the exact revision creation manifest and initializer finalization.

Source enrollment alone cannot establish shared-history coverage or the completion of account erasure.
