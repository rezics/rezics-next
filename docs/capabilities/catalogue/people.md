# People, organizations and characters

A person’s identity is separate from a name used in one credit. Inspect the public profile and history,
choose the exact work and role, and correct the record that owns the statement.

[Catalogue guide](README.md) · [Names and aliases](names.md) · [Public accounts](reading.md#agents) · [Cast and credits](credits.md) · [Add a relationship](relationships.md)

## Person and organization profiles

`/{locale}/catalogue/people` guides creation of the released `schema:Person` and `schema:Organization` catalogue
identities. The existing Contribute menu in subject headers and compact frames links their identity under Edit to
`/{locale}/subjects/{id}/{slug}/people`; work credit actions pass the exact work ID as `?work=` under Create. These
entries share the standalone profile entry's destination and the menu's existing signed-out return flow. Duplicate discovery
uses the existing global search. The work remains separate: after creating or finding the person or organization,
the work's native relation editor selects that identity and contributes its cited role and qualifiers. Creation
does not manufacture a credit or creator ownership.

The profile reads the actual active immutable definitions and current subject in parallel. Effective properties
and datatypes determine support. Initial multilingual terms reuse generic creation. Optional initial facts use
the shared statement fields: structured value, native value discriminator, admitted qualifiers, grouped ordered
references and independent copies from the visit-private reference-reuse coordinator. Rank stays the native
default `normal`; this creator has no rank control. A missing citation is an editable invalid condition under
actual native rules, never a manufactured URL or a copy of the current work. Editing one part does not rewrite
sibling groups. Only explicitly entered facts enter `POST /v1/subjects` and are selected at creation. Person and
Organization keep separate local fact drafts; switching type cannot seal the other type's facts.

Before native creation the contributor reviews the exact People item: type, every language row and alias, and
every initial assertion with its qualifiers, default rank and grouped references. The review is a local draft,
not published, selected or accepted. Creating the identity and adding an optional later work credit remain
independent native operations; creation does not add a credit. A later edit, type switch, definition refresh or
reference copy requires reviewing the current item again. Unknown delivery retries the sealed item and key;
acknowledged creation retries only the exact-UUID read. The returned ID is read through the ordinary reader.
Creation controls use the current signed-in viewer's `subject.create` observation on the mounted Global Context;
guest, refusal and unavailable observation remain distinct from independently useful released profile definitions.
Drafts survive Type switches and stale-metadata rejection, including fields no longer admitted; withdrawn fields
keep a visible repair or discard path. An explicit retry keeps Retry focusable with `aria-disabled` while
pending, then returns focus to Retry on failure or moves it to the profile/form heading on success.

### Correct existing facts and credits

Corrections reuse the integrated multi-field editor's selected values, qualifiers, references, independent keys,
partial results and exact-candidate review. Submission proposes an alternative; acceptance and selection remain
separate. Unchanged fields and all other term languages remain intact. The profile links the existing terms adapter
for the mounted native terms command; unavailable responses remain unavailable in this journey.
For correction reload, keyboard intent keeps a surviving focused opener; otherwise current success focuses the
profile heading and current failure focuses Retry. Focus movement, pointer use and route, locale, session, reader or
workspace retirement cancel that handoff.
`schema:name` proposals never replace term-map editing. Account-agent derived names, software-agent creation,
eligibility, personal disclosure and `sourceOrConsent` stay with their existing native authorities. Ordinary forms
never send ingestion Source metadata or infer private relationships.

Person biography, occupations and working languages appear as labelled groups on the existing People profile.
This release admits `schema:abstract`, occupation `wdt:P106` and `schema:knowsLanguage`; other requested occupation
predicates stay named unsupported. An admitted biography field uses the existing authored document composer with
language, document identity, references and return; short descriptions are not rewritten as long biography. Occupations
and languages are independently selected admitted items. Organization producer history is a companion
`/{locale}/subjects/{id}/{slug}/producer` route that reuses the existing relation editor; parent `wdt:P749` and
predecessor/successor `wdt:P1365`/`wdt:P1366` bind as independent directed organization relations. Released
media fields still require their dedicated editor;
this flow supplies no cover import or inferred rights. Metadata text retains its actual fallback language, independently
of the entered facts' languages.

### Read a biography, occupation or language

The ordinary Person overview reads biography, occupations and working languages from the current composed
Subject, with the same emitted property meanings as the correction profile. It never rereads the Subject, derives
occupations from credits or hydrates related targets. Document text uses only the page's admitted, exact
subject/candidate/document/digest/language binding and the existing authored-text renderer, spoiler controls and
media/link policy. Missing native document presentation is explicitly unavailable. Each assertion retains its
qualifiers and ordered citation groups; withheld item targets expose neither identity nor link. Partial dates keep
the native precision. Legacy People correction returns to the canonical overview's biography heading.
A changed source observation, locale, viewer/session, exposure or lifetime removes the complete old reader subtree,
including expanded evidence and delayed definition results; a focused removed control returns to the stable heading.

From a public Person page, the correction entry carries its resolved Context and optional resolved Realm as intent,
along with the locale, effective definition observation, reader incarnation and one same-locale public return
address. A non-Global Context or Realm that the native editor cannot select is explained before any Global profile read or editor
mounts. A separate Global choice starts the existing fresh Global read and advice; it does not use public visibility
as mutation permission. Return rereads the original public Person through its existing Subject reader and disclosure
gates. Organization history, direct Global visits, creation and Work credit handoffs keep their existing entry paths.

The ordinary reader shows admitted alternatives within each named group; when none are admitted it shows
one unsupported notice, rather than repeating technical predicate alternatives.

### Profile read and return cost

Cost: each fresh Person observation adds only the existing active-definition pointer and immutable release GETs
(two requests); zero Subject, document, session, exposure, target, media or per-fact requests. Definition failure
stays unavailable until a fresh page observation. Retention replaces one definition result and one current page
projection, without history or background retry. At most 15 admitted fields per group and 20 selected assertions per
field render; additional assertions link to the existing finite Details view. Evidence renders at most 32 qualifiers,
32 ordered citation groups and 32 parts per group per assertion; larger evidence shows unavailable and remains in
the existing correction/Details owners. Page document selection retains its existing 15-document and native body
bounds; Web adds no hydration. Projection is O(admitted fields + current statements + rendered evidence), independent
of catalogue size. The owner of the composition response retains its original transport bounds. Source stories
exercise admitted, empty, withheld and unsupported states; they do not establish native or rendered acceptance.

Entry and return add one descriptor capped at 2,048 query characters and UTF-8 bytes. An unsupported origin performs
no profile read. An explicit Global choice uses the existing profile load and advice; return performs one existing
public Subject read, with no per-field or per-assertion request.

### Reading a profile and reaching a correction

The [2026-10-31 comparison](../../research/index/credits-and-relationships.md#comparative-product-evidence) shows Goodreads
keeping prose and secondary details independently readable and Bangumi giving role-qualified credits their own
destination. A Person reader can reach credits before a long biography. Occupations and languages sit alongside
one another on wide screens and follow the biography on phones. Organization Works and Relations stay reachable
before history. An inspection discloses one assertion with its ordered evidence. Escape and Return restore the
opener while the reading remains current. The Organization history editor accepts one bounded public Organization
return, including its Context and an admitted history locator or the connections anchor.

People and Character correction pages let the reader focus named sections without changing the URL, replacing an
evidence fragment or remounting a draft. Character identity and Work credits retain independent owners. Filtering
applies only to the displayed window of a multi-value field. Switching fields restores the earlier preview and
clears its hidden rows. A single assertion requires no browse mode.

Each signed-in Global profile load or explicit reload can request one native operation projection for the exact
Subject and Global Context. Guest, creation and unsupported visits make no such request. Missing or retired advice
cannot enable submission. The command still checks current authority. With the same profile, displayed window and
two resources fixed, unrelated grants, works and history add no Web requests. Local section movement, filtering
and closing evidence issue no reads.

The Storybook page is **Pages/Catalogue/Person and organization catalogue editor**, with base ID
`pages-catalogue-person-and-organization-catalogue-editor`. Its `create-route`, `person-route` and
`organization-route` stories enter the real router; `create`, `person`, `organization`, `correct-cited-fact`,
`loading`, `person-loading`, `organization-loading`, `empty`, `signed-out`, `denied`, `invalid`, `stale-metadata`,
`unavailable`, `uncertain-submit`, `created-readback-unavailable` and `created-readback-concealed` expose the
connected states. Current-profile loading is Character/add-on `current-loading`, Screen `correction-loading`, and
People `person-loading`/`organization-loading`. Locale, viewport and theme use globals. Connected relationship
writes are deliberately unavailable in the preview; real routes bind the existing session relation editor. These
fixtures do not establish native execution or visual acceptance; Web owns normal phone390/desktop1280, light/dark
captures.

### Creating a profile from a work

People creation resolves only its produced assertion and editable scalar or citation parts to stable, named controls;
unsupported addresses remain inspectable without links, and retired Types retain staged facts for explicit removal.
With a supplied work, creation retains the credit context and offers the exact returned reader through its explicit link.
People creation confirms populated initial-fact removal locally, including meaningful citations with a blank
scalar; Cancel or Escape preserves the mounted row and restores trigger focus, confirmation focuses the next
usable control or a preceding survivor, and current command or retired-metadata locks apply to open confirmations.
People creation keeps editable private terms, facts and citations through failed metadata recovery, hides
retired work references, admits only fresh reads of the original work, and blocks new commands until
recovery while preserving exact unresolved retries within the original viewer and CSRF session.

An admitted keyboard Add fact focuses the new field's first scalar control (including its value-state
selector); pointer additions and metadata refreshes stay quiet, and focus movement or holder retirement
cancels the handoff.

People correction retains private scalar and relation holders through failed reads; an explicit refresh
restores all profile terms, work references and links only from a fresh matching subject, Type and supplied
work, while exact review reopens against fresh authority.
The People profile groups multilingual authored biography, occupations and working languages as labelled
facts. `schema:abstract`, occupation concepts and `schema:knowsLanguage` bind only when the active release
admits those exact descriptors; unreleased requested fields stay named unsupported, distinct from a
supported field with no current value and from an independently unreadable current value. Biography opens
the existing authored document route with language, document identity, references and return to the original
profile. Occupations and languages are independently selected admitted items, not localized free-text
identities. A stale selected fact requires explicit reselection. Returned candidates remain awaiting review;
public facts refresh only from a new current read. Create, select and publish labels, Japanese 下書き, the
credit create-and-return handoff and 44px wrapping stay with their existing owners. This release admits
`schema:abstract`, occupation `wdt:P106` (Concept values) and `schema:knowsLanguage`; requested
`schema:hasOccupation` and `schema:occupation` stay named unsupported. Web does not fork definitions.
Independent P1365/P1366 stay separate properties with rezics inverse metadata; Organization authored history
reuses `schema:abstract`. Ordinary Person and Organization pages attach viewer and Access-derived
propose/accept/adopt actions on Global Context; public facts stay independently cacheable.

Person biography correction returns admit the Global field/assertion fragment separately from the outer
same-locale public Person return. Existing nested `via` carries the original overview Context and Realm; the
People route restores its profile heading after rereading. P106 text remains descriptive; occupation links
and picker results use exact released `skos:Concept` targets.

Person and Character fact visits filter only displayed text in the active local window (20 rows), with
explicit previous/next controls over the supplied native current selection; the whole added projection must
fit 1 MiB of UTF-8 and 64 fields/4096 facts. This is not catalogue, candidate or source completeness. One
embedded ValueExplanationSession retains the original Subject, property, assertion and Context.
For a selected Realm, both the embedded read and the ordinary link use that population’s ID
with the [existing scoped value reader](sources.md). Reject mismatched Contexts. Compare only the
selected document and the related labels the Realm actually discloses. The session retires with
its profile reading. Close returns to the original row or its field with a changed-reading notice.
A separate correction or Sources page does not restore the profile’s local filter or fact window.

## Person correction current visit

Person correction returns use one bounded `#person-biography` locator in the existing Subject via address
and reread the Person before restoring a matching current assertion.

A selected public Person origin remains bounded return intent; unsupported Context or Realm correction
requires an explicit fresh Global choice before the existing Global editor mounts, and return rereads the
same-locale public Person address.

The Person entry carries only the admitted Person ID, resolved Context, optional resolved Realm, locale,
effective definition observation, reader incarnation and one validated same-locale public return address.
The closed route descriptor has a combined 2,048-character and 2,048-byte UTF-8 query ceiling. A non-Global
Context or Realm is explained before the editor or its read mounts; choosing Global drops selected assertion
and reveal intent, then uses the existing Global profile read and advice. Legacy direct Global correction
and Work credit creation remain on their existing paths. Return uses the public Subject reader and its
current disclosure gates; no Context selector or Global fallback is added to that reader.

The general public Person entry supplies no exact biography field/assertion locator, so return rereads its
validated same-locale address and focuses only the current Person reader heading. Explicit return and
browser Back/Forward use the existing public Subject reader and its disclosure gates.

The mounted Person correction page presents biography documents, admitted occupations and languages, and released
Organization affiliations together. Admission still requires the released Type and exact property. The shared
Definitions root/browser `chooseLabel` rule selects each Subject, target and property label and preserves the stored
language tag; the native `services/kernel/src/semantic/language.ts` path remains a compatibility re-export.

Authored, relationship and disclosed target addresses carry the current Context. A target visit uses one validated
`via` source address with a bounded locator containing a Context UUID, field, optional assertion UUID and one of the
four mounted section names. Return rereads the current Person once through the existing page transport. It restores the
field, open assertion inspection and focus only when that assertion remains current; a replaced assertion is reported
and focus moves to its field. A concealed assertion never opens its spoiler gate during restoration. Missing related
targets remain unreadable and have no label or href derived from their identifiers. Evidence and document bodies stay
inside the existing value and document readers, including their disclosure and rights behavior.

Readable facts do not grant mutation. Authored and relationship corrections continue through their existing editors,
operation advice and command recovery. The locator carries no draft, permission, credential or nested return address;
it does not change Context resolution or choose a replacement assertion. The browser review at 390/1440, light/dark
and keyboard-only remains an integration acceptance.

## Ordinary Organization history

The Organization compact frame and Contribute menu add **Producer history** at
`/{locale}/subjects/{id}/{slug}/producer` without widening the shared View enum or replacing `$view`. Parent `wdt:P749`
and predecessor/successor `wdt:P1365`/`wdt:P1366` bind only when the active release admits their direction, range and
inverse; unreleased requested fields stay named unsupported. Display predecessor, successor, parent, subsidiary and
credited role as distinct meanings. Do not infer mergers, chronology or identity equivalence from a name, a date or a
symmetric edge. Repeated credited names do not create organizations. The page is one native bounded relations/links
window with current qualifiers, references and independently readable related subjects.
Follow an empty page within the [private relation read budget](relationships.md#work-parts).
Keep continuation explicit after readable rows or at the limit. Incomplete history cannot establish
a complete genealogy. Date precision and unknown status are preserved. Editing opens the
existing admitted relation/fact workflow with exact subject, statement and return context; returned proposals remain
awaiting review. A stale selected assertion requires explicit reselection. Concealed endpoints stay concealed. There is
no inferred global company tree and no per-card fetch loop. Keep native publication and authorization with their owners. Mark missing operations unavailable. This release
admits parent `wdt:P749`, predecessor `wdt:P1365` and successor `wdt:P1366` as independent
directed organization relations with start and end qualifiers; Semantic owns configuration and Imports owns
identity/source mapping.

The Producer history page names its page controls separately from correction. An incomplete page without a native
continuation still reports partial coverage and offers no Next action. Keyboard pagination and retry focus the newly
admitted heading when the outgoing control disappears. Moving focus elsewhere, leaving the window or retiring the
reader cancels this handoff.

The ordinary Organization overview reads history without entering the People editor. It names the released grain,
retains multilingual descriptions, and groups admitted authored/text facts, dates and outgoing organization or credit
relations. The People profile read and biography affiliation model remain shared with correction; the producer model
binds requested predecessor, successor and parent descriptors. Unconfigured predicates are unsupported, not empty
history. An admitted field with no assertions is empty; an independently concealed destination is withheld; a missing
native document presentation is unavailable. No date, label, redirect or repeated credit creates an inferred edge.

Each assertion can open its rank, original statement identity/revision, start/end qualifiers and grouped citations.
Partial date precision remains with the native value. A disclosed destination visit carries a bounded Organization
field/assertion locator in the existing Subject visit address. The return reads the current page and restores only the
same holder, Context, property, candidate, revision and release; a changed, concealed, removed or no-longer-admitted
assertion reports the change and focuses its current field. The address retains no authorized reading snapshot or
nested return chain. Browser back/forward preserves inspection intent and reacquires current reading authority.
Only the currently displayed Organization path with compatible Context and Realm may replace its browser address.
An embedded reader keeps the inspection and its exact destination links local to that reader. Inspection returns
focus to its surviving opener within the same field and offers the exact statement correction address with the
selected Context and Realm. Facts, Relations and Works remain the full reading/correction routes and own their native
continuation and command recovery. Replacing the source, locale, provider, session observation or exposure retires
values, links, open inspection and its return controls. Delayed profile reads cannot revive them; authority retirement
needs a fresh Subject observation.

The ordinary overview uses one fresh shared People profile observation, and delegates inverse relations and
continuation to the existing Relations/Works readers rather than inferring incoming edges from outgoing facts.

Use a validated Subject fragment containing the exact Organization field assertion and Context; on return,
reopen only an exact match from the current page read and focus the field when the assertion has changed.

**Cost:** One People profile read per admitted composition observation (one Subject GET and the existing active
definition pointer/release GETs), with one request in flight; no per-row hydration, session/exposure reads, commands,
polling or automatic retries. A failed ID-only fallback offers one explicit full-page refresh of the current Context.
The accepted public response is at most
2 MiB of serialized UTF-8 JSON; admission temporarily serializes it once. At most 32 released fields and 20 assertions
per field are presented, with at most 32 qualifiers, 16 reference groups and 16 parts per group per assertion. An
oversized assertion is withheld intact and the overview explicitly directs the reader to full facts/relations.
Only one evidence inspection and its opener are retained in the mounted view. The return fragment is capped at 2,048
characters and retains at most nine fixed locator values; exact resolution examines at most the selected field's 20
assertions. Browser history carries no assertion payload, authorized reading or nested return chain. An explicit
refresh reloads the current page Context; it does not repeat the incapable ID-only fallback read. Work is O(released
fields + accepted public bytes); retained UI references share the one admitted public response and release.
JSON/string/object overhead remains additional memory. Locale strings wrap and all actions have 44px targets in the
existing phone390/desktop1280 theme layouts. Source stories are illustrative, not native or browser verification.

### Producer-history correction entry

The existing public Organization entry carries the observed Subject Context and one immediate
same-Organization return; unsupported Context or Realm visits offer that return and a separately named fresh
Global visit, while an oversized exact history return falls back to the overview with an explanation.

The entry remains inside the existing public `renderedActions` and Realm gates. The route admits only a
closed same-locale Organization overview return with matching selected Context/Realm where supplied; it
rejects nested returns, duplicate fields, contradictory selectors, other origins and intents over 2,048
characters or UTF-8 bytes across the outer query. A supported Global visit drops selected Context/Realm and
keeps only that immediate return. Direct legacy `/producer` visits remain Global. The return rereads the
current public Subject through the Organization reader; only its existing history locator can reopen a
current disclosed assertion. No producer row is selected from that locator.

**Cost:** no entry read is added. An admitted Global visit performs the original fresh producer-history read
and its existing operation advice. Returning starts the existing public Subject/Organization observation
again. The address retains one immediate return, capped at 2,048 characters and UTF-8 bytes across its
query; an exact history locator that does not fit is not shortened and uses the overview return instead.
Existing producer stream/page/detail limits and Organization reader bounds are unchanged.

## Character document previews

Direct native Character reads opt into public document previews with includeDocuments=true. Aggregate pages
keep their existing dependent document plan and do not hydrate each body twice. Content owns the shared
public schema, types and mapper, plus current HTTP disclosure and erasure.

The native read selects only document properties admitted on the Character by its recorded release and
current Context. It uses the selected original candidate and reader-language rules. Each body must match the
exact document ID, holder Subject, candidate, digest and language, and must be available and validated.
Spoiler-bearing candidates remain excluded. A mismatch, erased, invalid, missing or unavailable body renders
as unreadable; it never becomes supplied biography.

The direct preview selects at most 15 bodies, with a 262,144-byte per-source cap and a 1,048,576-byte
serialized-map cap. Page composition retains its existing 15-body budget and native 2-MiB document limit.
Work stays within those selected IDs; no candidate-history, work-population or relationship scan is added.

## Fictional character identity and credits

The catalogue creation entry, a fictional character's header and a work's Characters view offer **Character identity
and credit editor**. `/{locale}/catalogue/character?work={id}` starts from an exact existing work;
`/{locale}/subjects/{id}/{slug}/character` corrects the canonical character, optionally retaining `work`. These
private, noindex routes keep the actual `wd:Q95074` identity separate from people and accounts. Current public
subjects and the active release load independently; the immutable release decides effective fields, targets,
qualifiers, units and classifications. Definition fallback carries its actual language.

Subject and work entries use the shared **Contribute** menu, preserving the exact character or work address and
the existing signed-out return destination. The standalone catalogue creation entry shares that destination.

Names, original text, traits, measurements and identifiers appear in meaningful groups. Initial creation reuses
native subject POST, initial-term validation and the shared statement, rank, qualifier and grouped-reference
controls. Only explicitly entered languages and added facts are sent; no birth year, classification, image, Source
metadata or work credit is inferred. The optional work query is context only. Contributors review the exact native
item, then confirm one Character create. Creating a Character is not associating it with a work: an admitted work
may offer a later, independent appearance or credit proposal that selects the new UUID.
The association editor may show that UUID as the target title until a current character read exists. The exact returned UUID is
reread before providing the canonical reader and correction address; concealed or unavailable readback offers a
read retry without another create. Unknown create delivery keeps the same body and key.
Creation eligibility is the current Global Context `subject.create` observation on that existing parent. A work
query, classification return token, or the future UUID cannot confer creation, credit, classification proposal, or
selection. Guest is session-derived. Admitted Character and work descriptors stay readable when creation is
unavailable. Commands reauthorize at execution.

Character identity creation uses the shared current parent `subject.create` observation, independent of
work context, classification return, and later relation commands.

### Create a Character identity

- Touches: one current Global Context `subject.create` observation, admitted Character and optional work descriptors, one sealed create command, and one exact returned-identity read.
- Bound: reuse the existing parent action observation, independently bounded definitions, and existing target/suggestion readers; no permission request per field or suggested identity, history scan, or polling. Retain existing field, statement, qualifier, serialized-command, and held-retry caps.
- Growth check: hold one Character type, one optional work, and one create command fixed while unrelated subjects, grants, and relation histories grow; charge native authority preparation with the existing Character create fixture.

### Correct an existing Character from the selected reading

Carry the selected Subject Context and optional Realm through the Character correction address and current
native Subject read. The visit is read-only unless it is a fresh Global address; opening that Global visit
keeps the optional Work and classification handoff while retiring local evidence and focus intent. Work
remains an independent Global read. Creation and Work-credit authority stay on their existing paths.

The existing Subject GET accepts its native `context` query. The reader admits a selected result only when
its returned Subject id and Context match the address, its Type is Character, and the definition bundle
matches the released Subject definition. A missing or mismatched selected reading is shown as unsupported or
unavailable; it is never displayed as Global under a selected Context. Existing correction and candidate
operations stay Global-only.

One profile load reads one active Definition pointer, one optional Character Subject, one optional
independent Work Subject, and the selected released Definition (reusing the active bundle when its digest
matches); an optional Work descriptor is one existing bounded descriptor read. There is no per-assertion
request or page refill. The native Subject response carries the admitted assertions and their qualifier and
reference groups within its existing response bound. A receiving exact-evidence visit must use holder,
property, and statement identity from that current response, then reread the same Subject Context before
restoring focus.

Both Details and Contribute retain the selected Context on entry. When a reader arrived from
[a Work’s Characters](connections.md#return-to-a-works-characters), keep that same-locale
`via` on the way back through the public Character. Match the exact target and Realm at both
ends. Only retain the return if the encoded correction query fits 2,048 characters and UTF-8
bytes. This adds no Work read or edit selection. An unavailable correction can still link back
to the initial public address. A separate Global correction drops the scoped visit. The public
profile and the Work list each read their own current data.

The [routed example](../../../apps/web/src/stories/subjects/characters/work-characters.stories.tsx)
covers namesakes, fact inspection, the correction entry, a changed appearance and an unavailable
editor. A correction does not reopen a prior evidence row. Public Character association reads,
their windows, disclosure gates and native growth acceptance remain with the Subject pages owner.

Scalar corrections reuse the multi-field workspace, with unchanged fields excluded and independent per-field
results. Classification targets use the existing subject picker and the same statement, qualifier, grouped-reference,
validation and sealed-command helpers. Character corrections review the exact changed classification set before
sealing, copy a complete citation group onto other editable holders in the same visit, then propose each included
field independently. Native candidate review and selection remain a later, deliberate step; a successful proposal
is not a selected classification. Current assertions, other languages, qualifiers and references survive replacement
drafting. Name maps link to the actual terms adapter; an unavailable native producer stays unavailable. Original text
links to the existing authored editor with explicit language and licence. No candidate is presented as current
publication.

Character, Screen, Add-on and StoryArc classification corrections opt into the shared changed-set review and evidence
reuse controls. Album and Manga callers keep immediate per-field confirmation.

### Character creation and work selection

Character creation keeps multilingual terms and optional initial facts in semantic field groups using the shared
content frame; terms use one column on phones and two on desktop. Confirmed creation leads with its status and
reader actions, with the exact returned ID in labeled technical details; concealment and unavailable-reader
messages remain visible beside the read retry.

Character keyboard Add language or fact focuses the exact admitted stable row's language input or fact
group; pointer additions, moved focus (including away and back), and retired or replaced rows, readings or
metadata stay quiet, while removal keeps its existing handoff.

Character creation guards router and unload departure while a language row or initial-fact property is staged, a
term is edited, or a create is unresolved; Stay retains local controls and exact retry intent, while Leave retires
local recovery without cancelling a sent native operation.

Choosing an existing Character or another credited work uses the replaced holder’s departure decision: Stay
retains its draft, selection and exact unresolved request; Leave retires that local holder and its
callbacks, and the first reviewed destination stays fixed. Classification keeps its separate boundary.

Character creation refreshes rejected metadata independently of the public current reading, retaining editable terms,
facts and correction links on refresh failure with a metadata retry.
An explicit successful required refresh revalidates retained input before new commands; retired facts stay private
until corrected or removed, while unresolved commands keep exact replay. Populated language rows and staged facts
require row-local removal confirmation with Cancel; surviving inputs retain their stable correction targets. Uncertain
submissions keep removal and editing locked to the original request.
When refreshed Character definitions withdraw an additional field choice, return the chooser to its prompt
with an explanation and disable Add until deliberate valid re-selection; preserve authored input and never
restore the choice automatically.

Character selected-work admission uses the current exact descriptor for that work's actual Type, independently
of the Character's Release. A failed or mismatched descriptor is unavailable; a missing or unsupported Type is
ineligible. Failed reads retain the selected address and private drafts behind the current-reading boundary.

Picker admission reads each result's actual Type, whose properties already include inheritance, rather
than probing its presentation bases. The existing eight-result picker deduplicates actual Types, requiring at most
eight exact requests, or eight Type and 512 property points under the 64-property descriptor limit; it never pages
the Type directory. Actor-support guidance describes only the selected work. Character fields and native credit
validation still require complete effective property, qualifier and reference definitions; a partial descriptor is
not a replacement Release and cannot supply missing support definitions or reinterpret stored pins.
