# Games, visual novels, add-ons and servers

Distinguish the work from a software release or an add-on. Compare the editions the page actually returned.
To repair a classification, keep the exact statement and its source through the return.

[Catalogue guide](README.md) · [Software and galleries](media.md) · [Release and file evidence](releases.md) · [Relationship editing](relationships.md)

## Index a multiplayer server

Use [Game server](https://schema.org/GameServer) for a named multiplayer server that players
can return to. After [activating the definitions](create.md#publish-a-definition), open
[New Subject](create.md#direct-generic-identity-intake) at `/{locale}/catalogue/new`, choose
**Game server**, select the data language and search the name. Check the operator, game and
region before creating another record. Agents use the same Type with [Subject creation](create.md#create-a-catalogue-subject).

For example, give North and South separate Subject IDs even if both run the same game.
Use **Edit facts** on North when its address or game version changes. Cite the operator's
public listing for each [server fact](../../../packages/definitions/catalogue/game.yaml).

| Field | What to enter |
| --- | --- |
| `schema:game` | One existing `schema:VideoGame` Subject. Both servers can link to it. The reverse relation is derived. |
| `rezics:serverAddress` | One public host or bracketed IPv6 address with an optional port, such as `north.example:25565`. Use `schema:url` for the website. |
| `rezics:serverRegion` | The published region, such as `EU West`. |
| `rezics:serverVersion` | The advertised game version or range, such as `1.21.x`. |

Leave unknown facts out. A server without an address can still appear by name or game.
Keep private addresses, credentials, invitations, transient sessions, player counts and
latency out of the record. A catalogue entry establishes neither connectivity nor compatibility.
The [Launcher server browser](../launcher/game-servers.md) handles connection choices separately.

The Game Zone starter includes the `game/servers` saved filter. For a basic
[Subject search](../search/conditions.md), post the following body to `POST /v1/subjects:search`.
The Type filter and optional plain search terms use the ordinary Search gate and Subject access.

```json
{
  "filter": { "type": { "in": ["schema:GameServer"] } },
  "properties": ["schema:game", "rezics:serverAddress", "rezics:serverRegion", "rezics:serverVersion"],
  "limit": 20
}
```

To find only servers for one game, replace `filter` with the following condition and substitute
the game's Subject ID. This requires `search_advanced`. Servers with no game link stay in the
general listing. Add another `statement` to the same `and` for an exact published region or
version. String filters accept at most 128 UTF-16 code units per value.

```json
{
  "and": [
    { "type": { "in": ["schema:GameServer"] } },
    { "statement": { "property": "schema:game", "in": ["018f0000-0000-7000-8000-00a000000001"] } }
  ]
}
```

Read `subjects[].id`, `labels` and the disclosed `facts` on the same page. The game item supplies
its own ID and labels. Other server facts carry string values. Leave withheld fields empty.
To reach a 21st server, repeat the same request with `next` as `cursor`. Follow the continuation
even on a short page and stop at a null `next`.

## Read a game work and its editions

Comparison cards retain the native inverse-link order of the current bounded release page.

Game edition/evidence and Manga evidence values use the catalogue-owned WorkReadingPort; the Subject page
binds CandidateValue at composition and the readers do not import pages/data.

The ordinary Game and Visual Novel overview uses the [game work layout](../../../apps/web/src/features/catalogue/game-reader/README.md).
It groups admitted work facts, classifications, qualified credits and relations using the active immutable Release.
Work, software release and independently referable add-on remain separate identities. Missing platform, engine,
language or status configuration stays unsupported, with existing generic Details and Edit facts paths. Unknown
source codes remain provenance; no platform/language product creates releases and no public fact establishes
ownership, private progress or provider authentication. Existing Game correction, personal import and scoring stay
with their current owners.

Contents (`/contents`) groups content editions, bundles, add-ons and authored parts. A content edition
defines the included material, such as the base game with an extra chapter. A bundle groups independently
identified items. A software release identifies a particular distribution, such as a Switch game card.
Its version string describes that release. Preserve these distinct identities even when the names coincide.
The Releases directory (`/editions`) and release comparison retain the distribution records.

In **Releases**, choose a platform and language under **Filters** and apply them. The title and
choices stay active across page turns. A zero count describes this page. Use **Next page** when
available, including on an empty page. **Previous page** opens an earlier known address. Remove a
choice from the summary or open the additional choices by their count. **Clear** keeps the title.

Use the release title to open its Subject. Open **More actions** on an identified release to copy its
public link or inspect release facts and corrections. A copied link carries no finder choices. Back
and the source link can restore the matching row and criteria in the same tab while the reading is
still current. In Overview, **Inspect this association** identifies the exact link to the work.

Open the internal edition, bundle or add-on from its title. Show only explicitly included works.
The actual software release carries platform and distribution facts. Offer play, purchase and
download separately. A missing provider, price or file leaves the contents and their discussion usable.

Only the current disclosed, bounded inverse work-link window offers actual software-release destinations. Its exact
holder, assertion, work target and summary must agree; no per-target hydration occurs. Qualifiers, references,
accepting meaning and partial/TBA/unknown dates remain intact. Existing ordinary release reading and the `/release`
companion own edition details and correction.

Game destinations open in the same tab. Return to the originating contents or release entry after
checking its current disclosure. Retire expired results, cursors, reveals and focus intent.

A failed release continuation retires release destinations while retaining the work reading. Native cursor
refusal or a forward cycle requires an explicit fresh reading. Previous can return to an earlier address
and **Next page** can follow its successor again, even after the oldest addresses leave memory.
Refresh retires the whole prior reading. A withheld reading removes both work and release facts. An empty window with
continuation still offers **Next page**. An absent continuation gives no catalogue total. Game dates use the shared
time presentation and release-fidelity TBA interpretation, retain the native absent-calendar Gregorian interpretation,
and name explicit non-Gregorian calendars unsupported. Precision, signed years and uncertainty remain visible even
when a date cannot be emitted as a structured date.

**Cost:** At most four native reads per explicit window (Subject, active pointer, immutable Release, one 20-row links
page), no target hydration or writes. The [reader Cost](../../../apps/web/src/features/catalogue/game-reader/README.md#cost)
bounds bytes, cursors and retained windows. Shared Subject wiring adds no View enum or route ownership.

## Follow a walkthrough

Open **Routes and endings** from a Global game overview or Compare. Import a reader’s
guide or use one you’ve saved. [Step by step](../../../apps/web/src/features/catalogue/subject-comparison/endings/README.md#show-only-the-next-choice)
shows the selected release and route by number. An import starts on the first route.
To switch routes or check prerequisites, open the full guide. It reveals endings.

Choose **Show next choice** when you reach a decision. Even this line can spoil the story.
**Mark as done** hides it and advances the checklist. Close the view to **Undo** the last
change or save in this browser for next time. Your game save, installation and Play log
stay separate.

## Return to a game

After tracking a game or release, follow **Play log** to its shelf. In Library choose the
same Type under **Tracked entries**. Switch between tracked games and releases without
losing the selected state or title query. Start again on page one. Use **Choose release**
on the work to check a different platform. Inspect the release before tracking it.
The shelf shows the supplied release description and distinguishes repeated names within
the page. A missing platform stays unknown.

**Current session** opens the received active session for that exact Subject. Check the
edition there before editing minutes. **Play log** on another row opens its own Progress
records. Use the whole profile history to revisit a finish even without a tracked entry.
A work session with a version still belongs to the work. Neither changing shelf status
nor choosing a different release copies progress. Follow the existing
[Library recovery rules](../library/visits.md#commands-retry-and-undo).

**Cost.** The first omitted release can be row 21. Keep the [bounded shelf](../library/visits.md#tracked-entries-and-continue)
and its native Type, state, title and paging queries. Reuse the session identity and
description in those 20 rows with no extra reads. Only an explicit visit reads the
release directory, [session history](../library/progress-discovery.md) or session.
[Why track releases separately](../../research/product-visits/playlog.md)

## Review time played

Choose **Time played** on a tracked game or release to review its private
[Footprints](../library/footprint.md#reading-and-correcting-a-timeline) across plays.
The work, a card and a port each have separate histories. Use **Current session** to
change progress. Its minutes do not contribute to recorded duration.

Choose **Review month** for a whole UTC month or **Filters** for a custom range. Select
a recorded platform to narrow the release further. Plays without that platform drop
out. Check the number of measured records before comparing totals. A repeated date and
duration can represent another play. Keep both unless you can identify a duplicate.

Correct a date or duration on **Edit footprint**. If the reply is lost, retry the same
request. After an edit on a later page, look for the changed record from the first page
of the same period. Use Back to return to the shelf.

**Cost.** The shelf makes no time queries. An explicit visit reads the current timeline
page, the independent duration aggregate and the target's platform observations.
[Worked example across two pages](../../research/product-visits/playreturn.md)

## Plan the next session

Use **Shortlist** on up to two tracked releases in one private shelf query. Keep the
choices across pages. Changing the title, state or sort starts a different selection.
**Next session** compares the shelf states, release clues and up to three sessions
per release in start order. The exact release and session references distinguish
identical names. The release's **Play log** leads to the full paged history and
the existing session form. [Progress](../library/progress-discovery.md) owns every write.

Only the player confirms access on today's platform. Clear that answer when the platform
changes. Compare their planned minutes against their free time. Keep unavailable access,
missing amounts and zero recorded minutes distinct. A plan never edits a session, creates
a holding or establishes an installation. [Why separate these decisions](../../research/product-visits/backlog.md)

**Cost.** Row 21 can be the other choice. Keep two selection records in memory and
reuse ordinary shelf pagination. Opening the comparison rechecks at most two original
20-entry pages for the same reader, query, incarnation and revision. Each verified release
reads one 20-session discovery page by exact Subject and release profile. A moved, stale
or refused selection needs retry or reselection. No title fallback or scan. Follow the
release or Copies link separately to inspect platform evidence.

## Choose a release for a language or patch

Start in **Releases** on the game or visual novel. Open **Filters**, choose a platform and language,
then select **Apply**. Type part of a release title to narrow the list further. Remove a single choice
from the summary or use **Clear filters** to keep only the title search.

The count covers the current page. **Next page** keeps your criteria even when this page has no matches.
An empty page can also have a next page. Open an exact release and use Back or **Return to the source
page** in the same tab to return to that page and its selection. The reader checks the current data again
and drops the selection if it would hide the release you opened.

If the language is missing, **Show releases with no language listed** can reveal other matches.
Use **Show all languages** to check releases with a separate translation. Both actions keep the platform,
title and publication filters. A language filter sees only the release’s own listed languages. It says
nothing about a translator, voice track, translation quality or optional download.

Open the exact release and expand **Patches, language packs and other packages**. Use **Compare**
on two packages that require this release. The second can come from another page. Read the required
game versions against the published game version above them. With citations for both sides, the
comparison checks one stated requirement using the [catalogue version rules](../../../packages/distribution/SOLVER.md#selection-rules).
Missing or inconclusive evidence leaves the result unknown. Check the package version and any
additional prerequisites separately.

Expand several cited values to compare sources across both packages. Each value closes separately.
If both packages cite the same language tag, expanding it shows both sources. Open either package
title and return to the release to [resume at the last value you left open](../../research/product-visits/editionfit.md).
If it changed or lost its citation, inspect a current value. Remove a package to replace it or
close the list to clear both.

Under **Also requires**, open the name to inspect the
[exact prerequisite](../../research/product-visits/editionneed.md). The number beside it is the
stated requirement. **Sources** shows the evidence for that claim. Compare the short references
when two visible names match. Use Back or **Return to the source page** to revisit the requirement.
If it changed or disappeared, check the current choices before following another link.

A dependency identifies the required release. A language on the package says nothing about the
unmodified game or which parts are translated. A missing requirement, similar title, shared platform
or matching number cannot establish compatibility. See [which edition a translation needs](../../research/product-visits/editioncheck.md)
for the June and August Windows releases and a Switch cartridge.

### Evidence behind the choice

- [VNDB’s release API](https://api.vndb.org/kana#post-release) separates languages, machine translation
  per language, platforms and patch status. Coverage belongs to each linked novel. REZICS keeps
  language discovery separate from patch prerequisites and makes no translation-method claim from a
  language code or complete-release classification.
- [LutrisInstaller](https://github.com/lutris/lutris/blob/master/lutris/installer/installer.py) looks up
  a required installation by installer slug before trying the game slug. Its validation separates
  a dependency from extending an installation. For a public reader, accept only an explicit dependency
  on this release. A broader game match would mix the two Windows editions of the same novel.
- [Steamworks branches](https://partner.steamgames.com/doc/store/application/branches) let publishers
  assign builds to branches and separately choose what goes live by default. REZICS shows the
  published version literally. Sorting dates or interpreting a version string cannot tell the reader
  which build a store currently delivers.

The [Web reader](../../../apps/web/src/features/catalogue/game-reader/README.md#packages-for-one-release)
owns admission, cost and return. These sources describe other products. This reader uses REZICS
statements only and never reads an installation or changes a Library profile.

## Game and visual-novel works

`/{locale}/catalogue/game` is the profile-guided entry in catalogue creation. Game, visual-novel, add-on and
software-release readers link to `/{locale}/subjects/{id}/{slug}/game`. The private, noindex journey retains the
actual native identity and Type. Work facts, creators, classifications and related works/releases follow effective
emitted metadata. Labels retain their actual fallback language. The current visual-novel work Type does not emit
`schema:gamePlatform`; its absence does not authorize adding that field. Released software and independently
referable add-ons remain separate subjects. Language/platform combinations never manufacture release subjects.

Creation composes the existing multilingual initial-terms form with optional native statement controls, target
picker, qualifiers and references. Only explicitly added facts enter ordinary `POST /v1/subjects`; native initial
facts are selected in Global. The shared creator reads current `subject.create` authority on the Global Context
parent and requires an allowed observation for fresh creation; guest, refusal and unavailable states stay distinct
while definitions and public targets remain readable. It rechecks before the write, and native execution reauthorizes
the command. Contributors review the exact prepared item before confirmation: admitted type identity
and its original label language, work versus add-on versus software-release grain from the current Type descriptor
and bases, every language row and alias array, and every initial assertion with its native datatype, qualifiers,
default `normal` rank and grouped references. Type-keyed drafts survive switches; only the current type's prepared
item enters review or a sealed command. Contributors may copy one complete citation group onto up to sixteen other
editable initial facts in this visit; copies are independent, leave existing groups intact, and convey no values,
qualifiers, rank or authority. Source or destination edits while copy review is open invalidate it. Confirmation
seals that reviewed item through the existing production validator. The exact returned UUID supplies the current
reader, with read retry after concealment or unavailability. Uncertain delivery preserves the exact augmented payload
and key. Invalid current definitions refresh without discarding entered facts. A later classification or relation
review remains an independent native journey.

Game creation review classifies grain from the current Type descriptor: software release when the type is
or is based on `wd:Q20631656`, add-on when it is or is based on `wd:Q209163`, otherwise an underlying work.
Admission stays `gameDefinitions`/`gameDraft`.

GameInitialFacts keeps add-on reuse as parent-owned props; standalone Game creation opts into its own
visit-private reuse panel and does not install that panel on AddonProfileCreate.

Corrections compose the common multi-field scalar editor, qualified relation editor and per-field submission
helpers. Classification claims use native item values in scalar competition slots; credits and work links retain
the native target and any declared slot key. Every selected statement keeps its qualifiers and evidence together.
Only changed facts become candidates; unchanged languages and other fields remain intact. Submission reports
independent results and exact candidate IDs awaiting review, separate from acceptance, adoption and the ordinary
current reader. Uncertain attempts retain their commands and keys. Metadata, denial, stale and unavailable states
remain visible. Missing controls confer no additional native capability.
Withdrawn scalar drafts in the shared generic and profile editors retain a bounded private assertion and original
label outside the disabled admitted fields; cancellable local removal preserves siblings, while commands and locked
results require exact recovery through matching definitions.
Game classification drafts keep their prior release definitions privately for read-only inspection while withdrawn;
fresh proposals and exact replays wait until current admission returns.

Game classification correction reviews the whole changed set through the delivered SubjectFacts coordinator
before sealing. Contributors reuse one complete citation group onto other editable Game classification drafts as an
independent evidence claim; copying conveys no licence, native acceptance or provider ownership. Withdrawn, in-flight,
uncertain and succeeded holders stay visible in the reuse panel as ineligible and receive no copy. Each property remains
an independent native command. A proposal never marks the assertion selected until an explicit native review and
selection, after which the Game is reread. Jumping back from review invalidates the snapshot until the contributor
reviews the current drafts again. A removed draft's diagnostic stays on that holder and is not redirected.

### Names, disclosures and current drafts

Names and descriptions link the existing terms adapter. Its generated native binding is integrated.
Native authority and deduplication remain Semantic-owned; this profile never substitutes `schema:name` proposals
for terms writes. Authored text uses the existing document/licence editor with a local safe preview and exact
grouped-evidence review. The preview compares only the currently authorized selected document for that field;
submitting sends an ordinary native candidate proposal, while candidate review and selection remain independent. A
citation supports the field but does not grant permission to copy its prose. Ordinary forms do not submit ingestion
Source metadata, infer rights,
copy provider prose or covers, publish profiles, or change Library progress.

### Initial facts and current drafts

Game creation retains multilingual terms, per-Type rows and applicable sealed commands across unavailable
metadata refresh, blocks new intent until recovery, and binds known initial-fact correction links to stable
rows and inner controls; unsupported pointers stay in technical details.

Game creation confirms removal of populated optional initial facts locally, including selected items,
qualifiers and references; Cancel or Escape preserves mounted controls and restores trigger focus,
confirmation focuses a surviving control, blank scaffolding may remove immediately, and current command
locks apply to open confirmations.

Game correction retires public identity, current assertions and classification summaries as soon as explicit
reload starts, while keeping mounted private scalar, classification and relation drafts; callbacks from
earlier reads stay retired even after an equal-subject success. Only a fresh matching read restores public
markup and new proposals. Exact unresolved commands remain available through their original explicit retry;
reload creates no command.
Game correction composes classification protection with the existing scalar departure owner and relation
navigation state in one shared decision: excluded changed drafts and unresolved commands remain protected
through reading failure; Stay preserves them, while Leave retires local callbacks and retry recovery without
cancelling native work.
Game classification keyboard opening focuses the exact newly staged, named private draft fieldset; pointer
opening, failed admission, moved focus and retired draft or workspace intent remain silent.

## Game correction visit

Preserve the source Context and Realm as bounded intent; non-Global readings show an unsupported
correction state before mounting any Global editor, with a separate, explicitly named Global entry.

An overview entry selects no assertion; inspection selects one exact current `{holder, property, statement}`
occurrence, and return restores it only after the fresh public Subject, source address, Context/Realm, Type, released
Definition, locale, effective reader and disclosed occurrence still match.

The ordinary Subject Game correction entry carries the actual Context, selected Realm, Type, effective release and
reader identity when supplied by the page. It names an overview, never an implicitly selected classification
occurrence. A supplied locator is accepted only when its holder, property and native statement ID all occur together
in that fresh projection. Each disclosed classification occurrence has its own inspection control. Repeated
values show their position in this reading and a preview of the first supplied citation part when available.
Position and source text never identify the occurrence. The selected field and statement number appear beside
the return to the original reading. Closing inspection returns to that control and retires selection across a
refresh. The installed `/game` canonicalizer
reads that Context, keeps validated intent across slug redirects, and the session rereads the Subject and active
immutable Definition before presenting editing. Subject, Context or Type mismatch and changed effective release
retire editing. The existing session/editor generation includes the full visit descriptor and effective reader, so
replacing a source or reader cannot reuse a matching earlier caller's query result. Direct Global entry and creation
keep their existing flows.

The route intent is at most 2,048 characters and 2,048 UTF-8 bytes. It retains one same-locale, validated relative
Subject source address with only its established Realm selector; no root Context selector, nested history, body,
evidence, draft, credential, advice or result is carried. The optional return descriptor is also capped at 2,048
characters and 2,048 UTF-8 bytes after encoding, and the combined address respects any lower outer-address cap. It
retains at most one source and one exact selection/focus intent. Duplicate, unknown, oversized or contradictory
fields, foreign subjects/locales, mismatched Realms and non-Global sources without a Realm address are rejected as a
whole. The public destination rereads through its installed Subject and game work page; an href never proves readback.
Only the exact still-disclosed occurrence can receive focus. A one-use same-tab session marker binds deferred focus
to the complete return address; a copied URL or new tab cannot restore it. A changed or unsupported selection is
announced and falls back to the current Game correction entry or reading heading; direct visits and missing
descriptors offer an honest current restart. User interaction, a replaced reader or source, or a superseding return
retires pending focus.

The canonicalizer issues one exact Subject GET. Destination admission uses three generated reads: Subject with
explicit Context, active Definition pointer and immutable release. The Subject ceiling is 2 MiB and the release
ceiling is 4 MiB with at most 1,024 Types; oversized responses are unavailable, never truncated. Selection uses the
already admitted statement window; no related-target hydration, scan, search, candidate refill or new read family is
added. Existing classification review remains a 20-candidate window, with at most twelve explicitly included scalar
commands. Return adds no reads beyond the ordinary Subject page and game work page's existing current first window;
source and return keep their existing finite page limits. These consumer ceilings do not establish native indexed
growth evidence.

## Add-ons and expansions

The subject's existing **Contribute** menu offers **Add-on and expansion editor**. Creation uses
`/{locale}/catalogue/addon`, optionally retaining an exact base-game `work` query. An add-on's menu opens
`/{locale}/subjects/{id}/{slug}/addon`. Both private, noindex routes retain the native `wd:Q209163` identity and
released `game.addon` profile. A game work, distribution, file or language/platform combination is a different
object. Neither the editor nor a base-work link changes Library behavior.

A `work` query is preview context only; creation and correction require a separate exact readable subject
choice admitted by the current `game.addon` release, and only native results establish selected membership.

Creation configures the existing game initial-facts and terms controls with the active emitted profile. Only
explicitly added facts enter native subject POST. The exact work from a `work` query is shown as a suggestion and is
never staged automatically. Creation eligibility is the current Global Context `subject.create` observation through
the shared CreateAuthority; a work suggestion, session presence, definitions, and the existing-subject picker do not
grant creation. Guest, refused (permission, gate, or suspension), and unknown stay distinct from session availability.
One parent action observation is independent of field and target count. A stale allowed observation is not an
authorization bypass; fresh confirmation re-reads eligibility, and the native create command remains final.
A base-work picker resolves the chosen subject through the current public reader and
checks target admission against the current immutable release before staging `wdt:P8646`; an unavailable, concealed,
stale or unadmitted target leaves the existing draft editable. Contributors can revise or remove the unsent choice,
then add admitted qualifiers and grouped citations with the shared statement fields. This does not copy base credits,
languages, platforms, availability, progression or licence. Date precision, language strings, qualifiers and grouped
citations retain native schemas. Item-valued qualifier keys use the same native picker as game credits. Before
creation, the contributor reviews the exact prepared item: admitted type identity and language attribution, every
term and alias, the explicit base statement or its absence, and every initial assertion with qualifiers and grouped
references. A contextual suggestion never appears as a sent assertion. Pending target checks block confirmation.
Unsupported or withdrawn entries stay as repair needs. Confirmation seals that reviewed item through the ordinary
create command. Unknown delivery retries the identical body and key; a known acknowledgement records the returned
UUID once and later failures retry only that current read. Initial facts are selected at creation; the exact returned
UUID is reread before offering the reader and correction links. Concealed or unavailable readback keeps that UUID and
offers a read retry without another creation. Native diagnostics address the captured holder, nested qualifier or
reference part; a removed holder keeps a summary and does not focus a neighbour. Contributors may copy one complete
citation group onto other editable initial-fact holders in the same visit. AddonBaseWorkspace keeps
AddonBaseDraft `{ key, statement }` and does not export a FactDraft holder, so creation-time reference reuse copies
only among admitted GameInitialFacts rows; the explicit base statement keeps its own evidence editor and is never a
copy source, copy target, or confirmation of the work-query suggestion.

Add-on creation binds the shared `readCatalogueCreateEligibility` observation of mounted `subject.create` on
the Global Context parent to the creator controls; readable metadata and public targets stay independently useful.
Cost: one Global Context parent viewer-action read for `subject.create` per observation, independent of initial facts
and base targets; definitions, public work suggestion, and current add-on reads stay their existing requests.

### Correct the relationship to a base work

Correction shows the selected current base-work assertions separately from the route suggestion and gives `wdt:P8646`
its own filtered view of the existing relation editor. Values, qualifiers, rank, grouped evidence, exact-slot review,
acceptance and adoption use the ordinary native candidate lifecycle. The suggested work cannot choose a target,
replace a selected holder or imply adoption. A proposal or acceptance alone never establishes current selection; the
same add-on is reread after selection. Correction also reuses the multi-field workspace, classification controls,
authored and terms destinations, other relation fields and native candidate review. Add-on classification correction
binds the delivered Character classification coordinator: contributors review the exact changed set, copy one complete
citation group onto other editable classification holders, then propose each included field independently. Copying a
citation or selecting a classification cannot inherit the base work's facts or change its chosen relation. Base-work
suggestion, proposed membership and current selected base remain distinct. Native candidate review and selection remain
a later, deliberate step; a successful proposal is not a selected classification. After explicit native selection the
add-on is reread. Credits retain emitted character-key slots. Unchanged values are excluded, each field reports
its own result, and no platform compatibility is inferred.

Add-on classification correction reviews the whole changed set through the delivered opt-in classification
coordinator before sealing. A copied citation is a new evidence claim on this add-on; it confers no licence, target
admission or candidate acceptance. Classification current-reading admission follows add-on subject identity and session,
independent of base-work relation editor remounts. Correction drafts use the shared statementInput rank; the public
selected statement keeps its actual rank. Current denial, unavailability and metadata changes retain
drafts; uncertain writes retain their sealed body and key. Ordinary forms send citations as statement references,
never ingestion Source metadata. Existing BFF, native disclosure, rights and source-or-consent rules remain
authoritative; unavailable terms production stays unavailable.

### Add-on correction origin and return

Preserve one observed Addon overview origin through its existing correction entry; unsupported selected
Context or Realm stops before the Global profile mounts, with a separately named fresh Global correction visit.

The existing Subject action and contribution menu carry the actual Addon UUID and Type, current read's Context,
actual admitted Realm when present, effective Definition digest and one same-locale immediate public overview
return. The existing public/editorial mount restrictions remain unchanged. The HTTP boundary rejects malformed,
duplicate, recursive, contradictory, wrong-Subject/type/locale and overbudget intent. Both the full encoded canonical
address and its intent fit 2,048 characters and 2,048 UTF-8 bytes; nothing is truncated. Overview selects no assertion,
fragment or exact Sources receipt. General Sources navigation keeps its independent owner.

The descriptor is public intent, never mutation authority. The supported visit uses the original Global profile
read and current candidate advice; mismatching Subject, Context, Type or effective Definition retires origin editing.
The existing catalogue/session address includes the whole descriptor, so caller/credential changes, source replacement
and A/B/A navigation retire incompatible work. Retained private holders and exact unresolved commands remain with
the original fact, relation, classification and creation controllers. Opening a link never submits or retries them.
A separately named Global visit drops the selected correction intent and obtains a fresh native read and advice,
retaining only the validated public return. Legacy direct visits and creation/work callers keep their Global meaning.
Slug redirects preserve valid intent; identity redirects refuse its transfer to another Subject.

Explicit return and browser history use the original public navigation owner and fresh public address admission and
reading. Without a compatible field receipt, return names the current public heading, with no new focus effect;
connected visitor interaction and retirement keep their existing precedence.

Cost: one bounded descriptor adds no endpoint or native read. Deliberate Global acquisition and public return each
use their existing current read. Native fact, base-Work, relation and candidate page/byte bounds and document hydration
stay unchanged; no history scan, per-row request or extra retained response is introduced. Base-Work identity and
classification, sealed classification handoffs and original creation/readback return operands remain independent.
