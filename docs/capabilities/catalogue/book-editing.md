# Books, manga and story arcs

Does the evidence identify a work, a series, an individual volume, an arc or a particular publication? Keep
each identity separate and record membership on the correct holder.

[Catalogue guide](README.md) · [Literary reading](books.md) · [Edit a chapter](relationships.md#work-parts) · [Edit a publication](releases.md#independently-identified-publications)

## Book and book-series works

The existing create entry and the Book or BookSeries subject’s Contribute menu offer **Book and book-series work editor**.
`/{locale}/catalogue/literary` reuses the common initial-terms form; the work reader offers
`/{locale}/subjects/{id}/{slug}/literary`. These pages consume effective emitted `schema:Book` and
`schema:BookSeries` properties, constraints, units and relation metadata. Labels and descriptions keep their actual
metadata language and the existing fallback. They do not publish definitions or change a subject's Type.

Choose **Book** for a single work or **Book series** for the group. For an ISBN or a specific printing,
find the Book first and add an edition from there. Signed-out readers can follow either choice to its
search results. A contributor can check an entered title in a new tab with the selected Type applied.
Switching between the two choices in the open form keeps each title, data language, description, aliases
and facts with its own draft. Only the selected draft enters review. Leaving the form ends this retention.

Creation sends only entered multilingual terms and explicitly added initial scalar facts through ordinary
`POST /v1/subjects`. Each fact reuses the shared value, qualifier and grouped-reference controls, with a URL-first
citation part for the existing quick-entry path. Additional parts stay in their chosen reference group and order;
their datatypes, units and available qualifiers come from the exact admitted release. Untouched citation scaffolds
are omitted, while typed zero and false values remain. No number, language, classification or relation is inferred
from another field. The shared creator reads current `subject.create` authority on the Global Context parent and
requires an allowed observation for fresh creation; guest, refusal and unavailable states stay distinct while
released Book and BookSeries descriptors remain readable. It rechecks before the write, and native execution
reauthorizes the command. Literary initial entry remains scalar-only; relation qualifiers stay in the existing
post-creation relation editor. Native rejection refreshes
metadata while retaining the draft. Uncertain delivery retains the exact command and key. A valid native 201
acknowledges the exact identity. A Book unlocks its publication entry while the first public read is still in flight.
BookSeries has no edition profile. New work intake links to Book search for contributors with edition facts.
The same private response streams the result of that anonymous read with the native write session carried only to
Kernel. The canonical reader link requires the exact returned ID and submitted Type. If the reader is unavailable
or its response is interrupted, the form keeps the acknowledged ID and offers a separate read retry of that UUID.
The publication entry is navigation only and its destination admits the selected work independently.
The form load and each submission observe the active Definitions pointer independently. A Web isolate can reuse
the last decoded immutable release body when its configured Kernel origin and the freshly observed digest match.
A new release or a cold isolate reads the exact published body before validating the submitted item.

Standalone Book and BookSeries creation reviews the exact prepared item before sealing: chosen Book versus BookSeries
and its label language, every multilingual term and alias, and every admitted initial assertion with its qualifiers,
normal rank and grouped references. Dates keep their precision and quantities keep their units and bounds; they are
not rewritten as display labels. A later edit, type switch, reference copy or successful metadata change requires
reviewing the current item again. Contributors may copy one complete reference group onto up to sixteen other initial
statements in this creator; copies are independent, leave each destination's existing groups in place, and never copy
values, qualifiers, rank or authority. Incompatible, removed, sealed and uncertain holders cannot receive a copy.
Source or destination edits while copy review is open make it stale; Cancel leaves drafts unchanged. A BookSeries
title is not a source series identity. Whole-item review does not select imported candidates, attach editions,
populate contents or publish relations.

Pinned Book scalars currently admit no initial qualifiers; review still shows qualifier lists when a
statement carries them. With four admitted holders and zero qualifiers, preparation and reuse cover per-holder
reference group lengths [7], [7, 16, 8] and [7, 16, 16, 16, 16, 16, 16, 16, 8], producing structured-part
counts 32→53, 128→149 and 512→533 under the existing 12-row and 16-part limits.

Initial Literary metadata retry admits one read, retains its recovery action while pending, and moves focus
to the creation heading only for still-current keyboard intent; failure retains the action and moved focus,
pointer initiation or caller, locale or session retirement stays silent.

Book and BookSeries creation uses the shared current parent `subject.create` observation, independent of
session presence, definitions, current Subject actions, target suggestions, and later publication or
relation commands.

### Create a Book or BookSeries work

- Touches: one current Global Context `subject.create` observation, admitted Book and BookSeries descriptors, one sealed create command, and one exact returned-identity read.
- Bound: reuse the existing parent action observation, independently bounded definitions, and existing target readers; no permission request per field, history scan, or polling. Retain existing field, statement, serialized-command, and held-retry caps.
- Growth check: hold one Book or BookSeries type and one create command fixed while unrelated subjects, grants, and relation histories grow; charge native authority preparation with the existing Literary create fixture.

Literary correction carries bounded public Subject/Realm/Context and released Book or BookSeries type
intent; nonGlobal intent is refused before editor or candidate work mounts, with a separate fresh Global
visit that drops the old intent.

The optional correction query is capped at 2,048 characters and UTF-8 bytes including percent-encoding expansion.
It retains one validated public literary address and no previous address, observations, commands or draft bodies.
Duplicate, unknown, unsupported or contradictory fields invalidate the whole descriptor independently of native
missing, refused and unavailable reads. Direct addresses retain ordinary Global correction and creation is unchanged.
Fresh profile admission compares a supplied Type with the current native Type. The existing native correction,
relation and authored read windows and related-summary caps are unchanged; the descriptor adds zero native reads.

Literary correction inspects one exact current authored statement by its native statement ID after an
authenticated fresh FactsTransport read; PartValue keeps each value and evidence part subject to its
existing disclosure controls, and reveal state retires on caller, Context, release, reader or evidence
change. The single validated literaryReturn source is a navigation-only link whose Subject route performs
fresh public admission; no previous reading, upstream locator, or release/reader URL intent is stored.

The work editor groups names, book details, relationships and original text. The names link opens the existing
title and description editor. Relationships keep their target picker. Original text keeps its language, licence
and evidence controls. Opening a relationship or text section starts its bounded read and keeps its editor mounted
when collapsed. Add these after creation. The ordinary forms do not infer prose, cover permission or rights.

### Character, word and chapter counts

Use **Book details** on the work or **Correct a current fact** on the exact edition. When creating an edition,
choose **Add a publication fact**. For an existing work, select **Add a field** for a missing count or **Edit this
field** beside the current number. Check the title and edition before saving.

- For a Chinese serial with 1,400,000 characters, enter `1400000` under **Character count** (`rezics:characterCount`).
  Enter **Word count** (`schema:wordCount`) separately if known. **Chapter count** (`rezics:chapterCount`) is the
  number of chapters published so far. Estimates are welcome. Each source is optional and stays with its field.
- Enter digits. The editor supplies the sign and unit. Leave an unknown count out of a new entry. Use `0` only
  for a known zero. Remove an initial field before creation or choose **Clear count** on an existing record.
  Review the empty result and save. Discarding a draft leaves the public value alone.
- Keep the work, each translation and each edition separate. Enter ISBN and page count on the edition.
  BookSeries uses its own part count and volume or chapter units. A series membership or a visible list of
  chapters does not establish a total.

An existing Global Book or Edition with the current `statement:propose` operation `subject.edit_count` can save
these three fields directly. Each field sends one `PATCH /v1/subjects/:id/counts` with its property, the original
selected candidate ID (null for an empty field), and the new statement (null to clear). Clearing retains history.
Other facts follow the ordinary proposal path. A proposal receipt alone does not confirm a change to the public page.

On an existing edition, open **Chapter count** and choose **Check a linked serial**. Follow **More books**
if a page has no public originals. Open the title to check the exact book or choose **Check chapters** to
compare its publicly readable chapters with this edition and your draft. Extras may count and withdrawn
chapters may still belong to the edition. **Use** fills the draft. Review the change before saving.
**Restore my draft** recovers your typed value. **Check again** also restores it while fetching a fresh
estimate. Citations you added or edited stay in the form.

Before sending a suggested count, the editor rereads the original association page and the selected
public opening and estimate, even on the same release. Missing or changed evidence stops the submission.
The observation belongs to this visit. Saving changes one catalogue field and never subscribes to updates.
Try [the edition and its serial](../../../apps/web/src/stories/catalogue/changes-and-corrections/subject-facts.stories.tsx)
with 40 chapters on record, a draft of 41 and 39 publicly readable chapters.

For a source-maintained word count, **Keep this count and stop automatic updates** submits the
same number and citations as an explicit manual choice. Opening the field or retyping the same
number does nothing on its own. Saving a correction or clearing the field also ends maintenance.
Changing the number sets aside citations for the old figure. Newly entered or edited sources stay
with the draft. The editor identifies the exact selection from the [current reading](../../../services/kernel/src/semantic/docs/editing.md#maintaining-a-sourced-book-word-count).
A source link alone can remain after automatic updates stop.

A group of edits keeps an independent retry key for each field. One public read after the writes checks each
returned candidate against the same record, using the latest write session. If someone changed the count first,
compare the draft with the new current value and review it again. A retry after uncertain delivery keeps the original
key, value and previous candidate. A later public selection takes precedence over a replayed receipt.

To find books with at least 100 chapters, use
`{"statement":{"property":"rezics:chapterCount","range":{"type":"quantity","unit":"1","gte":"100"}}}`.
Of books with 99, 100 and 101 chapters, only the last two match. Tag conditions apply to that same book.
An edition with 101 chapters does not give its work or another translation 101 chapters. In an edition search,
an English edition with 101 chapters and a French edition with 99 cannot jointly match French and at least
100 chapters. A missing count fails an exact zero filter. Counts say nothing about reading access, progress
or completion.

### Literary drafts and current reading

Literary keyboard Add focuses the exact new assertion's value-state control; pointer additions, rejected
additions, moved focus and retired rows or workspaces never restore that intent.

Literary creation retains metadata only for its drafts; a refused or unavailable page or scalar current
subject read removes identity, facts and editor markup, permanently retires old callbacks/results, and
retains private drafts and exact sealed retries until a fresh matching read restores editing; relation and
authored holders reread their original addresses before resuming. An existing Literary correction reload
retires current public identity and assertion markup at start while keeping private correction holders and
exact retries; only a fresh matching success restores current reading and proposal admission, and callbacks
from the preceding observation stay retired across equal-identity recovery.

## Manga series and volumes

`/{locale}/catalogue/manga`, linked from catalogue creation, offers the released `schema:ComicSeries` and
`schema:PublicationVolume` profiles. Their existing subject headers and compact frames include the editor in the
Contribute menu, linking to `/{locale}/subjects/{id}/{slug}/manga` through the shared destination descriptor.
The editor groups current membership, creators, publication, identifiers,
classifications and original writing using effective emitted properties. Definition labels retain their actual
fallback language. Initial term languages remain independent of the interface language.

A volume requires an independently identifiable published object and the exact readable manga series selected
through the common target picker. `wdt:P179` carries this relationship; an explicitly entered `schema:position`
qualifier supplies its ordinal. Row order does not. A series receives neither volume pagination nor ISBN fields.
The emitted series part count uses its explicit volume or chapter unit; no latest, maximum, sum or progress is
inferred. Editions remain separate: the current edition producer does not admit these manga Types as work targets,
so this editor offers no invented edition action. It never derives a subject ID from names or ordinals.

Creation reuses native `POST /v1/subjects`, the session BFF and its idempotency contract. Only entered initial
facts are submitted; the confirmed creation selects those facts in Global. The exact returned ID supplies the
ordinary current reader. A failed read retains that ID and retries only the read. Uncertain delivery freezes the
payload and key; conflict requires explicit draft review. Invalid values refresh the active release while keeping
the draft, and a removed or changed field is rejected rather than silently dropped.

Before a new Manga create, the author searches and acknowledges the exact type and first name, then reviews the
normalized terms and every selected initial statement, including qualifiers, evidence, authored text licence and
the original-text acknowledgement. Editing any reviewed value retires that review. Manga keeps
identity, fact review and permission observation separate; guest, refused and unavailable creation remain
distinct while definitions and public target search stay useful. A new write requires a fresh
`subject.create` observation from the
Global Context parent, and native execution still reauthorizes. An uncertain write retries the exact command and key;
a known acknowledgement keeps its returned ID and retries only the ordinary reader.

### Correct a volume or series

Corrections reuse the common per-field draft, partial-result and candidate-review controls. Unchanged scalar
fields are omitted, qualifiers and citations survive replacement, and each uncertain field keeps its own key.
Membership and creator changes use the integrated relation editor's actual qualified slots and target discovery.
Original abstracts use the shared authored-text, explicit language and licence controls. Names and descriptions
link to the existing terms adapter and its native conditional PATCH; `schema:name` proposals do not substitute
for term-map writes. Its current denied, unavailable and conflict outcomes remain authoritative. Classification
corrections reuse the shared item-value control already used for Character: an admitted Concept through the
existing picker, ordinary citations, per-field candidates and explicit decision/selection. Manga,
Album and Screen bind that control; Game keeps its existing specialized classification workspace. A later
proposal awaits review and does not alter the current reading. Existing disclosure and source-or-consent rules
remain native.

Album and Manga keep that Character classification writer mounted across reading loss and when every
admitted classification field is withdrawn, hiding stale public and private controls while retaining drafts,
citations and exact sealed retry identity. Compatible drafts resume under a newly admitted reading; withdrawn
assertions stay inspect-only and admit no new writes. Explicit discard and departure, or viewer/CSRF
replacement, retire the holder. Keyboard recovery orients to the classification summary. A hidden reading does
not construct a review session; resumed review uses the newly admitted reading. Creation and
selected-reader recovery remain independent. Semantic retains Concept suggestion, proposal, review, selection
and command authority; Web binds the existing generated candidate methods and does not invent an endpoint.

[Manga editor examples](../../../apps/web/src/stories/catalogue/manga/catalogue-manga-profile.stories.tsx)
cover creating and correcting a series or volume, loading, saving, empty and unavailable data,
a signed-out reader, denial, validation errors, conflict, uncertain delivery, stale correction and
an unavailable or concealed reading. Use the locale and theme globals at 390 and 1280 pixels.
These are examples of the interface. Verify native effects independently.

### Manga drafts and current reading

Manga creation confirms populated initial-field removal locally, including authored metadata, qualifiers and
citations; Cancel preserves the entire row, and removal focuses the next usable form control or a preceding
survivor while sealed drafts stay locked.

Keyboard Add focuses the named new assertion only after current Type and definition metadata admit its row;
pointer additions, rejected additions and refreshes keep focus in place.
Retired Manga facts stay private and expose the complete retained statement as collapsed technical details;
historical field labels remain marked stale and target labels are not presented as current authority.
Populated retired rows require local confirmation with Cancel or Escape, preserving the exact row and
feedback; confirmation removes only that current row and focuses a next or preceding survivor under current
command locks, while blank scaffolding may remove immediately.
Manga creation protects both Type drafts on departure, including added blank facts, changed Type or
independent-publication confirmation; Stay preserves the entire workspace and exact retry, while Leave
retires local recovery without cancelling a sent command.
Manga creation resolves rejection addresses by decoded property and assertion index to stable draft rows and
supported inner controls; ambiguous or unsupported addresses stay at their named section with technical details,
duplicate-language feedback targets the later row, and unavailable sessions offer a sign-in check retry.
Removing an unsent Manga qualifier keeps the assertion and sibling drafts, confirms populated values locally
with Cancel, clears obsolete submission feedback and returns focus to Add qualifier; retained controls keep
their identities and sealed commands freeze removal.

Manga correction retires current and nested public markup when a reload starts or is refused; private
scalar, relation and authored holders retain drafts and exact unresolved commands, and resume only after a
fresh read matches the original subject and Type, with nested holders rereading their own addresses before
explicit retry.
Manga creation's explicit keyboard qualifier Add orients to the admitted stable qualifier's first editing
control, falling back to its labelled group; refused additions, pointer use, moved focus and retired row or
Type activation stay quiet.
Manga correction shares one departure decision across scalar, relation and authored holders for pathname or
search changes and browser unload: excluded changed assertions and unresolved proposals remain protected
during read recovery; Stay preserves the complete holder, while Leave permanently releases local editing and
retry recovery without cancelling native work. Pristine source copies and confirmed results alone permit
departure, and inline confirmed-candidate review retains all sibling drafts.

### Manga correction public origin

Retain one observed comic origin as public intent; refuse non-Global Context and Realm correction before
mounting the original Global editor, and offer a separately named fresh Global choice. An overview supplies no
occurrence. Its return names the public heading; exact selected-Context return without a representable Realm address
is unsupported, with a separately named general public visit.

The entry and contribution collector carry the actual ComicSeries or PublicationVolume, Context, admitted Realm,
and effective Definition when available, plus one same-locale immediate Subject address. The public visit validator
and Manga navigation admit compatible reader returns. Incoming chains, duplicate or conflicting parameters,
wrong identities, types or locales, external addresses and complete encoded addresses exceeding 2,048 characters or
2,048 UTF-8 bytes are refused. Slug redirects retain intent; changed identity retires it. Public observations never
select correction assertions, infer holders from links or grant authority. A fresh Global choice discards observed
selection and rereads original Global data and advice, retaining only the compatible public return.

The original current-read and candidate lifetimes own replacement and caller retirement. Current Subject, Type,
Context and supplied Definition must match before nested correction composition. Correction drafts, departure and
uncertain command recovery remain under their original owners. Return uses existing public admission and the reader's
focus owner; no inner return effect or focus scheduler is added. Exact Sources receiving remains unsupported.
Cost is one bounded descriptor and the existing chosen profile or public return read: no menu read, extra native
window, membership scan, hydration, history retention or SQL.

## Read a story arc

The ordinary Subject overview exposes the [Story Arc reader](../../../apps/web/src/features/catalogue/story-arc-reader/README.md)
for an arc and for a work with disclosed arc slots. Its existing Summary supplies admitted narrative context.
Separate directed membership and sequence streams preserve native order, positions, first/last parts, qualifiers
and exact sources. An arc member can show only that work’s appearances explicitly qualified for this arc; missing
released filtering is unsupported with the existing Details path. Spoiler qualification gates the complete row,
including target navigation. Unavailable continuation is not an ending, and replaced authority retires old controls.

Public destinations keep the originating work or arc window in the same tab. Open one member
appearance window at a time. Back restores the admitted member control.

StoryArc correction entries carry the observed Context, admitted Realm, effective Definition digest and one
same-locale immediate Subject return as bounded intent. Unsupported Context or Realm is explained before the
Global-only editor mounts. A separately named Global choice drops all correction intent, retains only the public
return, and obtains a fresh Global reading; direct Global visits remain unchanged.

### Story arc cost

Each deliberate window uses one Subject read, the existing active/immutable definition pair and at most one
20-row relation page, without target hydration. One outer and one optional appearance window are retained;
the [reader cost](../../../apps/web/src/features/catalogue/story-arc-reader/README.md#cost) defines byte, cursor and stream
bounds.

The public correction entry adds only its Context ID, admitted Realm ID, effective Definition digest and one immediate
same-locale Subject return to the existing address, bounded together to 2,048 characters and UTF-8 bytes. These values
are visit intent; the correction still reads and writes through the unchanged Global native contract. Unsupported
Context or Realm adds no editor reads. Choosing Global retains only the public return and uses the correction's
existing active/immutable Definition and current advice reads. Returning is a normal navigation to the original
Subject address and obtains a fresh admitted public reading, including the existing arc reader; it retains no response
body or assertion locator. This adds no native rows or retained response and does not change the reader's Subject,
Definition or relation-page costs.

## Narrative story arcs

The Contribute menu opens `/catalogue/story-arc`; an existing `wd:Q2620972` Subject also offers its
`/subjects/:id/:slug/story-arc` correction workspace. These entries preserve locale and Realm addresses.
The current generic producers support Global only, so a Realm address shows their unavailable-context state
without silently submitting to Global. A physical volume, release, season or pagination segment does not establish
an arc. The editor selects real native IDs and the current emitted Type and properties; it creates no schema,
mapping or inferred membership.

Initial creation reuses the ordinary multilingual terms form, its frozen retry key and exact created-Subject
reread. It also binds only the current StoryArc Type's admitted scalar properties, with independent statement,
qualifier and grouped-reference holders, to that same prepared item. The contributor reviews the complete native
item and repairs native diagnostics before confirming. The workspace retains the acknowledged UUID and offers an
explicit continue action; a work query remains a suggestion and creates no membership. A concealed or unavailable
reader never becomes a fabricated success preview.
Creation eligibility is the current Global Context `subject.create` observation on that existing parent. A disclosed
work, released arc relation, classification return, or the future UUID cannot confer creation, later proposal,
acceptance, or selection. Guest is session-derived. Admitted Story Arc and work descriptors stay readable when
creation is unavailable. Commands reauthorize at execution.

Story Arc identity creation uses the shared current parent `subject.create` observation; disclosed work
and released arc relation remain admission evidence.

### Create a Story Arc identity

- Touches: one current Global Context `subject.create` observation, admitted StoryArc and optional work descriptors, one sealed create command, and one exact returned-identity read.
- Bound: reuse the existing parent action observation, independently bounded definitions, and existing target/suggestion readers; no permission request per field or suggested identity, history scan, or polling. Retain existing field, statement, qualifier, serialized-command, and held-retry caps.
- Growth check: hold one StoryArc type, one optional work, and one create command fixed while unrelated subjects, grants, and relation histories grow; charge native authority preparation with the existing StoryArc create fixture.

The current StoryArc release gives its scalar properties no qualifier slots, so initial evidence uses
their declared multiplicity and complete citation groups without inventing qualifier vocabulary.

An explicitly selected existing parent work owns the forward `rezics:storyArc` relation. Its shared relationship
editor retains exact arc target slots, `schema:position`, `rezics:firstPart`, `rezics:lastPart` and grouped citations
as emitted. Creating an arc creates no parent statement. The arc's own series, part-of, predecessor and other
admitted relationships open the existing relationship workspace. Acceptance and adoption use current heads and
the actual reader; an unselected adoption stays pending. Other slots and their evidence remain intact. Ordinary
forms submit no ingestion Source metadata, and existing source-or-consent and disclosure decisions remain native.

Classification correction on an existing disclosed StoryArc reviews the complete changed admitted set through the
shared Character classification coordinator, copies one complete citation group onto other editable holders in the
same visit, and proposes each holder independently. A work suggestion cannot identify a classification, confer copy
rights or select a candidate. Candidate review and selection remain a later native decision; after selection the
exact arc is reread and shown even when it differs from the earlier proposal. Current-read failure stays on the
classification overlay and does not empty the profile or adopt the work identity.

StoryArc classification correction opts into CharacterClassifications `changedSetReview`. A successful
current reread updates only the same arc UUID. Draft rank keeps a selected `preferred` assertion; Character48 staging still emits
`statementInput` `normal` until that producer projects richer rank into its holders.

### Current StoryArc reading and recovery

Public identity, facts and links require a successful current read. A refused or unavailable reload removes all
public markup from the former reading, including hidden descendants and attributes, and permanently retires its
callbacks and pending results. Recovery renders only the newly admitted reading. Private editor holders may stay
mounted while rendering nothing, retaining drafts and exact sealed retry credentials, keys and operands. A resumed
work editor rereads its original address before using current authority. Creation and selected-reader recovery
remain independent. Global editing and native Realm refusal keep their existing contracts; viewer or CSRF-session
epoch replacement releases the whole mount.

An explicit keyboard reload keeps its surviving focused header opener. If disabling it loses focus, orient only
to the completed same-selection arc, work, creation or failure boundary. Focus movement, pointer use, selection
confirmation and editor or reader changes cancel that intent; other reads never move focus.

Recover a rejected draft at the exact field on its owning page. Check Story Arc, Game, Album,
Manga and Screen separately. Keep Character readings and their references with Semantic.

### Retire a reading and recover the draft

Story Arc reload starts a new page observation: cached identity, links, facts and nested editor markup
retire at reload start, while private holders keep unsent drafts and exact sealed retry intent; only a fresh
successful matching Story Arc/work read restores page authority, and earlier callbacks/results stay retired
even when identities match. Reload sends no command, and nested holders resume through their existing
fresh-address recovery.
Story Arc local arc and work choices share one departure decision across creation, scalar, classification
and work-relation holders, including hidden unresolved recovery; Stay retains the exact workspace and
opener, while Leave changes only the captured local choice and retires all replaced holders without
cancelling native commands. Repeated choices keep the first destination until the decision settles.
