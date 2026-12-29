# Characters, performers and credits

Who played this character, in which version and in what role? Use the credit on the work or release to
answer. Follow its qualifiers and sources when the same person appears more than once.

[Catalogue guide](README.md) · [Character profiles](people.md) · [Add an artist or correct a credit](relationships.md#add-an-artist-or-correct-a-credit) · [Connections](connections.md)

## Complete Subject stream composition

A [view](reading.md#views) can combine several native roles. Keep the complete directory
reachable while paging only the selected role. A role and a character appearance describe
different assertions even when the same person is involved.

### Credits directory

Show the principal names near the work title and the complete available roles in Credits, even if a small list
already fits in the overview. A book and its translation, a game and its port, an application and its release,
and a series and its episodes have separate credits. The selected Subject owns every contribution. Use the
current name and destination of the credited person or organization. Show a distinct credited name, exact job,
part, language, affiliated team or dates only when supplied on that statement. Never infer an employer from a
person's biography, a dub from the work language, or a performer from a character appearance.

The template declares the supported roles. Keep the overview compact. When an empty preview lacks a
count, keep **Credits** reachable without a total. Twelve unavailable people can precede a readable
thirteenth credit. Confirmed empty previews can still omit the link.

The [directory](../../../packages/composition/components.md) initially reads roles with disclosed previews
or positive counts. Open **Role** to choose another configured role for this Type. A role link does
not imply a credit. The choice reads that role's first page and retains the existing Context. A direct
visit with no results gives one page-level message. Hide a completed empty first window and its directory
link. A cursor, a page still catching up, a positive count, a protected row or a read
failure retains its own continuation, disclosure or recovery. Editing still offers admitted roles with no rows.

Keep the Credits heading and one compact order selector. Each role gets a separated row with its
heading on the left and a single list of names on the right. Stack the heading above the names when
the container is narrow. Show small portraits or initials for people and a square mark for companies.
Within the general contributor property, a single disclosed detailed job becomes a peer heading, linked
when the job has a disclosed destination. Only the remaining unqualified, ambiguous or concealed entries
use the general heading. Omit it when there are none. Never collapse names or statements.

Ordinary rows lead to the credited subject. Keep evidence in Relations and the statement inspector.
Do not append a Sources link after each name. The character view pairs each disclosed character with
its performers and offers a compact inspection action for the exact original performance. Switch to the
performer list to compare credits in their original order.

Use the shared SpoilerBlur for already disclosed credit and performance rows above the reader's spoiler
level. Keep the entire row in flow, blurred and inert, including all links and actions. A single activation
reveals the row in place without following a link. The trigger disappears so readers can select text and follow
links normally. Reloading the page or changing the reading scope or assertion resets disclosure. A hidden
role never becomes a heading or a sorting key.
Withheld targets remain absent. Spoiler blur only applies after access and media suitability decisions.

Position controls sequence. Do not print an order field on reading rows. The same selector and stable
locale-aware comparison as Collections offer original order and name in either direction. Sort the loaded
names within each role, preserving ties, keeping missing names last and concealed rows in their slots.
Returning to original order restores the supplied sequence. No option changes an assertion, address or cursor.

The platform requests up to twelve general contributors together since this one property can contain
several jobs. Next page replaces the current group window. Previous page returns to a known address.
A direct continuation without a known predecessor offers a restart. Render no paging controls for a
complete first page.

Large directories execute one role at a time within the existing 16-read and 128-slot budget. An explicit
selection or continuation takes precedence. The native page identifies the selected node, property and
direction. Another role starts at its first window. Keep the Context, locale and exact statement identity
when following a destination and returning. Inverse Works retain their own bounded streams and evidence.

## Character appearances and relationships

The [work directory](../../../apps/web/src/features/pages/work-readers.md#work-characters) starts from a
work's appearances. Its adjacent performances come from this work's admitted cast statements. The separate
Credits directory owns the full credit windows, including credits without a linked character.

The Character page composes adopted work appearances, Character-qualified performances and exact document
previews. The visit retains at most two assertion windows of twenty rows each and 256 related-reference
summaries, subject to tighter installed caps. The selected page and its evidence remain current; it does not
drain cursors or hydrate each row separately.

Character public preview, credited-work continuation and credit inspection consume Semantic-owned page, read
and navigation slots installed by `PageData` through `character-reading-binding.tsx`. The application public
entry is `character-reading-application.tsx`; the TSX port vocabulary lives in `character-reading-port.tsx`
because it owns the React slots provider. Those operations no longer value-import overview, data, cover-list
or subject-connections. Disclosure, continuation, receipt and work-budget semantics stay on the existing
native windows. Search pages import the application entry. Adapters copy only defined optional fields
between CharacterPage and OverviewValue so `exactOptionalPropertyTypes` holds. Tests:
`character-reading-ports.test.ts` plus the existing Character/credit visit suites.

The mounted Character profile presents two twelve-row association windows through the existing Connections
reader, window controller and whole-association spoiler renderer. Target and original-evidence returns enter the
selected Connections window, whose Previous and focus behavior remains authoritative. Context, Realm, locale,
caller or release replacement retires the local reading synchronously; retry reads current evidence without restoring
a retired payload. Work language is shown only when supplied as the work's released `schema:inLanguage` fact.

An appearance that still names a merged original Character keeps that exact assertion only when the supplied
related.redirect identifies the surviving selected Character; without that redirect the qualified statement
stays absent. Person and Character receiving routes follow `canonicalRedirect` from the load-subject public
entry, including `accountHref`, preserving locale, view and query. An unfollowed 308 to a subject id is a
subject survivor, not an account handle. Isolated Subject markup keeps DefaultReaderProvider so QueryClient
exists without a RouterProvider. Full-view continuation repeats that selected stream on the native
`pages.read` together with its node cursor. Focused tests pin those behaviours plus operator concealment,
native stream windows and competing sourced facts; worker proof is Web, Client, Composition and Kernel
typecheck. Native, served and browser acceptance remain deferred. Library entry conflict display uses
captureEntryStateBasis; full state, revision and incarnation comparison is unchanged.

Appearances are inverse readings of admitted schema:character statements on works. Role, credited name,
spoiler, part and appearance-specific quantities stay on that exact work statement; they do not become
timeless Character biography or identity. Voice credit wdt:P725 keeps the Person or Organization performer
as its main value. The released wdt:P453 value is the Character qualifier and slot key, not a second
assertion. Forward Work cast and inverse Person credits retain distinct holders and evidence.

A source spoiler gates the whole association, including href, label, evidence and accessible name. Direct
native Character reads may request includeDocuments=true; aggregate pages keep their dependent document
plan. Content owns the shared public document schema and mapper, current HTTP disclosure and erasure. Only
an exact document, Subject, candidate, digest and language binding with an available validated body is
readable. Mismatched, erased or invalid bodies remain unreadable and never supply biography.

Character relationships remain separate from appearances and credits. The existing relation reader owns
inverse behavior, examined-key cursors and same-Character degree/history bounds. Continuation resumes the
selected node after its last examined key, including suppressed or ineligible keys. A changed reading or
missing row offers the existing current restart; other groups keep their independent state.

The Character correction entry preserves its current Subject Context and optional Realm through read
admission, then uses the existing Global-only editor rules in [catalogue editing](sources.md#sources-correction-visit).
A visible fact, validation, citation or historical revision does not grant correction authority or provenance.

Seed evidence requires reconciliation of the actual source key, current Subject and database record,
followed by proposal, separate acceptance and adoption, and independent readback. Counts and walkthrough
UUIDs are not portable publication evidence.

## Person cast credits

The Person page keeps inverse wdt:P725 voice credits and wdt:P161 acting credits separate from author,
contributor and other work credits. A voice statement's main value is its Person or Organization performer;
wdt:P453 is its Character qualifier. Each direction retains its exact holder, statement, release, qualifiers
and current disclosure. An explicit language qualifier describes that performance. A work language alone
cannot identify the language of an individual performance.

A credited-work Character/People query emits each selected language as its own `language` parameter in
preference order. Subject destinations return through that executed URL and the installed route parser; a
JSON array is not a language operand.

### Inspect and return to a Person credit

`creditVisit` admits only the Works view's native LINKS page and the exact released inverse direction. It supplies
current Definition labels for that window's original properties, qualifiers and reference parts; no creator alias or
forward cast admission is added. `CreditInspectionSession` and `CreditInspection` retain the exact holder, assertion,
revision, release and slot, shared value rendering, citations, revision metadata and native bounded correction editor.
Public inspect reads the page's current session cache and does not start another session fetch; a failed or in-flight
session read cannot dismiss the original credit window.
Inspect, close, original-work title and Sources wrap at phone width with 44px targets.
The readable inspection links the original work and Sources, keeps Character-qualified voices separate, and uses
released field labels rather than property identifiers. Partial dates keep the shared renderer's exact precision.
Missing field labels have an unavailable label; identifiers live only in explicit technical details. Unknown source
values, an empty disclosed citation list, refused correction and unavailable correction remain distinct.
Return metadata preserves the native caller's link decision for an unlabelled work; it never substitutes a new anchor.

The disclosed Person link in the original assertion lands at the biography. **Return to this credit** appears
beside **Credits across works** only for an admitted Works address for this Person, locale, Context and Realm with
a named window and a complete assertion locator. It preserves the address, including its cursor and any admitted
public return. The general credits link remains local. A fresh window must identify one disclosed assertion and
one surviving inspection control. Equal names, list order and work titles never select a credit.

Person credit return carries one bounded assertion locator and reopens only an exact current holder,
property, assertion, revision, release, slot and Definition pin. Return rereads the public window.
Whole-association concealment gates inspection, links, labels and evidence together. Public reading and
return intent grant no mutation; current native advice and the existing exact editor own correction. Current
selection, replacement, disclosure and keyboard entry are covered by `person-credit-visit`.

### Person credit visit cost

This presentation starts zero additional reads and decodes zero additional network/document bytes. It shares one
already selected native LINKS window (planned limit L, at most 100; the normal Works page uses its supplied limit), its
original assertions and related summaries. Let B be that supplied JSON page's UTF-8 bytes, P its distinct property IDs,
Q its qualifier count, R its reference count and S its reference-part count. Retention is O(B + P labelled strings),
traversal O(L + Q + R + S); it never accumulates continuation pages. The native statement contract bounds each assertion
to 16 qualifiers and 16 references with 16 parts each, hence at most 273 Snaks per row. Labels reuse only the current
caller's finite Definition projection, not a catalogue scan. Original work/Character summaries are already supplied;
there is no per-row hydration or background authority probing. Unsupported document values add zero document bodies.

Each destination retains one address, no body, label, source snapshot, draft or authority. Its opaque cursor keeps the
existing 8192-character envelope, the local locator is at most 4096 characters, and the existing validated complete
return address is capped at 32768 ASCII URL characters/UTF-8 bytes.
Encoding that address once in a destination’s `via` costs at most 98304 ASCII bytes plus the destination path/query;
the existing parser permits only one nested hop. The credit handoff keeps its assertion locator and at most one
admitted public origin. An oversized or deeper chain drops the extra origin before the locator. Explicit
return repeats the ordinary current-page
reader once; opening revision metadata adds one exact revision request, and correction uses one existing exact slot-page
read. Sources and destination pages retain their own current reader costs. No engine query, native index, polling or
new growth-sensitive producer is introduced.

## Work cast comparison

An admitted forward `wdt:P725` or `wdt:P161` page groups the current returned credit window by the disclosed `wdt:P453` Character
qualifier on each exact original statement. Each performance keeps that statement identity, the Person target, the
Character target, and independent role and credited-as qualifiers. Multiple Character values on one assertion remain
separate pairings; duplicate names do not merge assertions. Appearance membership never supplies a voice credit.
Unlabelled or undisclosed Character targets stay unpaired and non-clickable. Regular staff credits and appearances keep
their existing groups. The Character grouping and original credit order are both local presentations of the same native
window; the scope label names that window, and the native continuation remains unchanged.

Inspect the exact forward cast holder/property/statement through the existing ValueExplanation entry; open
disclosed Character and Person targets in the same tab and locale with a validated
Context/node/presentation/focus return carrying up to 16 opaque cursor addresses (16 KiB URL-encoded history
cap), never old page data; each return or Previous route re-reads its selected current page, and a row that
no longer qualifies reports the changed window and offers the current restart. An unlabelled or concealed
target has no link.

### Work cast cost

The adapter reads only the selected native relation response. A relation page is capped at 100 original rows and one
current page is retained by the mounted relation stream. Native statements admit at most 16 qualifiers, so a page can
produce at most `100 × 16 = 1,600` Character-pair references (or fewer when qualifiers repeat the same Character).
Each pair retains the original row identity and references its already returned summaries; the page contains at most
256 related-summary inputs. Grouping is linear in returned rows and qualifier values. A rendered pair can repeat at most
15 non-Character qualifier notes beside its Person, for a structural maximum of `1,600 × 15 = 24,000` note rows.

Those values are the native response values: qualifier strings stay subject to the current Definitions limits, and the
UTF-8 byte charge is the exact existing relation body, with no cast fetch or second response serialization. A summary is
the existing disclosed `SubjectSummary`; its cover is null or the current cover summary, with at most 12 variants and
the native imported rights-text limits (8 KiB for cover-credit metadata). No missing summary is repaired from a cover
or identifier. The Web adapter test charges typed calls, retained rows, and UTF-8 body bytes at 64, 512, and 4,096
unrelated Subjects and historical assertions; those scales do not change this loaded window. This is not native SQL
growth evidence; the directed-credit native growth acceptance remains separate.

For one complete visit, the mounted controller retains only the selected current page (at most 100 original
rows, 256 related summaries and 1,600 pair references) plus at most 16 cursor strings; encoded cursor
history is capped at 16 KiB, and the full validated return remains under the existing 32 KiB address bound.
Target return and Previous each resolve one selected page from the current native reader; More requests only
its one next cursor. Original inspection reads the exact holder/property/statement through the existing
value reader, and Sources uses its current selected statement; no prior authorized payload is retained in navigation.
