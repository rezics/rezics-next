# Create a Subject and check its Type

Look for an existing Subject before naming a new one. Choose the smallest identity the evidence supports. An
album, a pressing of that album and a performance on it can each have their own record.

[Catalogue guide](README.md) · [Choose a creator](#choosing-a-creation-page) · [Check a definition](#definition-guide) · [Add a relationship](relationships.md) · [Correct an existing value](corrections.md)

## Choosing a creation page

At `/{locale}/catalogue/new`, a contributor can search all released Types by name prefix or exact ID, or
follow a named shortcut. Some shortcuts open standalone editors. Others select a video work, asset,
package, AI model or benchmark Type in place. Each editor checks availability and permission. Publication requires
a work or ISBN. A related-work visit keeps its offered targets and return controls separate from the
standalone directory.

Show the name form once a Type is selected. In a related-work visit, keep the originating work, relation
and return action visible before asking for a Type. Check for existing entries and review the new subject
before submitting. A failed or refused permission check allows another read and a return to the original
draft. Preserve its citations. Returning with a created item offers it for explicit selection. The contributor
then reviews the source, relation, target, qualifiers and citations together before proposing the change.
Creation and proposal are independent of acceptance and adoption.

When the editor reviews the whole entry, **Review subject** prepares the current values for inspection.
After a correction, review them again. **Create subject** submits the reviewed values. Pressing Enter in
a field cannot confirm a reviewed entry or repeat a request whose outcome is unknown. Use the retry
action to send the same request again.

Group shortcuts by purpose and keep the [selected Type visible](../../../ref/web/reference-structure.md#outside-references)
when the search is reopened. Show two groups across on wide screens and one on phones. Each link wraps
within its row. Listing the shortcuts requires no reads or counts.

The direct form opens after an exact current descriptor read. A specialist Type opens its editor in a new
tab and leaves the generic draft in place. Change type reopens the last search and cursor. Escape returns
focus to that control. A failed choice leaves the prior selection intact. Keyboard Add a language focuses
the new language input. On wide screens the name sits beside its data language and the description beside
aliases. On phones the same controls stack in reading order. A separate review precedes the generic write.
A standalone editor links back to Subject types through normal departure protection. Visits carrying work,
series or private handoff context retain their own navigation.

### Games and visual novels

Under **Screen and games**, choose **Video game** or [**Visual novel**](https://storybook.rezics.dev/?path=/story/pages-catalogue-game-and-visual-novel-work-editor--visual-novel).
Both open the game editor. Enter the name and use **Find an existing subject** to check for the same
game across genres. If it already exists, open that game and propose any missing genre there.

The visual novel shortcut starts one game draft with an editable **Genre** in **Initial facts**.
Open the genre to cite a source, change the selection or remove the field. You can add it from
the game editor too. If the catalogue cannot supply the reviewed genre, retry or continue without it.
A hybrid game can have several genre statements with their own sources. Review them together with the
name and other facts. Public genre lists depend on which statements are selected in that context.

Choose **Game release** for a specific distribution. For a compilation, add a separate link to each
game or add-on it includes and cite the source for that link. A list of platforms or languages alone
leaves the release unknown.

### AI models

In More → Browse by type, choose AI models and search by name or alias. Check the developer and linked family
before using a result for [a conversation](../knowledge/conversations.md). If the entry is missing, use the
[AI model Types](../../../packages/definitions/docs/software.md#ai-models) in the Create Subject directory.
Create the family, model and release separately when the source identifies each one. Cite the
provider’s records on the family membership and release statements. After adoption, open the
family’s incoming models and the selected model’s releases to check the exact links.
Keep an uncertain source label on the message until a matching Subject is known.

### Benchmarks

In Browse by type, choose **Benchmarks**. Check the credited authors, what the benchmark measures,
and the procedure and metrics. A suite can include a particular edition of another benchmark. Follow
the component link and check the edition against the specification before comparing results.

If the [Benchmark](../../../packages/definitions/docs/software.md#benchmarks) is missing, choose **Benchmark** in
Create Subject under **AI models and benchmarks**. Use the published name and aliases. Add the scope,
public method and metrics in the source language, with a reference for each fact. Keep private cases
and answer keys out of the Catalogue. Review the identity and sources together.

Open **Versions and results** on the Benchmark page to publish or inspect a
[version](../benchmarks.md). From an exact AI model release choose **Benchmark results** to see
measurements for that snapshot. A family or model alone cannot identify the release tested.

### Software applications

Choose **Software application** for an independent program such as a level editor, even if it requires a game.
Use **Application release** for a specific published version and link it to that application. An independently
versioned distribution package can have its own package and package release records.

### Assets and packages

The **Software, assets and packages** buttons open the generic form for a program, application release,
creative asset, asset version, game element, package or package release. Each button reads just that current descriptor
through the same picker as an exact ID search. A missing Type leaves the draft and other choices in place.
Private related-work visits retain their own offered Types.

For an Asset version, [review local file details](../../products/creation/distribution.md#prepare-a-catalogue-draft)
or enter the measurements by hand. Plain digits use the released unit for triangles, pixel dimensions
and sprite counts. Conflicting units stay available for repair. The file reader adds only reviewed fields
within the initial fact limit. The normal definition refresh, validation and confirmation still apply.

Choose the kind and add the details supported by the source. The initial fact menu puts identity, creator,
licence, format, access and preview fields first when the active Type supports them. Kind selectors use the
finite alternatives on the released property. Each localized choice writes its exact code, and a changed
definition cannot silently choose a replacement. A version or release can identify its parent and state its
own source, licence and format. Both the licence name and licence page require a URL reference on the
statement. Cite each claim and review the terms and initial facts together. See the
[model and relationship directions](../../../packages/definitions/docs/software.md#creative-assets-and-packages)
and the [lighting kit example](../../../examples/assets/README.md#inspect-the-lighting-kit-offline).

### Choose images for different placements

In **Image properties**, edit a particular crop or choose **Propose another value**. Pick a disclosed
image from the same Subject, choose a role, set the frame and move the horizontal focus, vertical focus
and zoom controls. **Original** keeps the file proportions. **Custom** accepts a width and height such
as `3:2`, with each side between 1 and 64. Cite the source and review the proposal. To keep several
crops, accept and select their individual statements together. A [new file](../../../services/importer/docs/contribution.md#propose-a-sourced-image)
can carry its role, frame and focus in the first proposal.

For example, *Harbour Lights* uses a 640 × 896 jacket for its ordinary Cover. A 16:9 Cover uses the
wide title art with horizontal focus at 24%, and a second Cover uses the same file at 1:1 with horizontal
focus at 94% and 120% zoom. A square logo, a profile portrait and a profile banner have separate roles.
Their own frame choices can vary independently. Pinning a crop in a Post changes that placement alone.

### Create a video work

Choose **Screen and games → Video** or open `/{locale}/catalogue/new?type=rezics%3AVideoWork`.
The [video form](https://storybook.rezics.dev/?path=/story/pages-catalogue-create-subject--video-work)
asks what the entry represents. A streaming service can carry all of these.

| Entry | Choose |
| --- | --- |
| Tutorial, vlog, trailer or clip | Keep **Regular video** for viewing and comments. |
| Self-contained video essay or one-off special | Choose **Standalone work** for a work with its own rating and watch status. |
| Feature or short film, including animation | Open **Film or short film**. |
| Web variety show, animation series or TV programme | Open **Show or series** for the whole programme. **Season** and **Episode** each open their own editor. |

The [screen links](screen.md#create-and-correct-a-screen-work) open a new tab with the chosen Type
preselected, keeping the video draft here. For a video, enter the title and language and check for matches.
Review the choice with the other facts. The regular default needs no extra statement. Choosing a standalone
work records one **Video form** statement. Switching back keeps any citations supplied for that field.
To reclassify an existing video, use [Edit facts → Video form](https://storybook.rezics.dev/?path=/story/pages-catalogue-propose-correction--correct-video-form)
on the same Subject and cite a source.
Its identity, watch links and discussion stay together.

A video can have a page, discussion and Library entries before it has a watch link.
Use **Browse by type → Videos** to find existing entries.

Use **Add a watch link** once per public destination. Enter the viewing URL and a public HTTPS citation.
Keep private upload, signed and temporary playback links out of both fields. Add a qualifier only when
the source identifies the audio or subtitle language, official status, edition or matching timeline.
Review each link with its own evidence before creating the work. For an existing work, propose the
watch URL as a [correction](corrections.md). See [video work fields and rules](../../../packages/definitions/docs/works.md#video-works).

### Gallery appearances

Add a **Video work** Subject to a gallery on a supported work, edition, release or bundle. A gameplay
video and a demo can appear side by side. Choose the purpose, caption, credit, position and spoiler
level for each appearance. Keep repeats distinct and select the featured appearance explicitly.
Link an independently catalogued illustration through **Gallery artwork**.
See [gallery delivery](../../../apps/web/src/features/catalogue/subject-gallery/README.md).

For an ordinary attachment, use the gallery image field.
A new image needs an existing Subject and a [sourced image import](../../../services/importer/docs/contribution.md#propose-a-sourced-image).
Once selected, disclosed images can be picked again in the same Subject's facts editor as cover or gallery
artwork. The bounded Subject preview reserves a slot for the gallery statement being corrected. A proposal
rechecks the selected media against current disclosed artwork on that Subject, including later images.
A gallery proposal can change captions, order, screenshot purpose and spoiler level. The image credit and
licence come from the selected media record. Each correction still passes candidate review.

### Creation regression matrix

Exercise the localized routes at 390 × 844 and 1280 × 900. Use the [Create Subject stories](../../../apps/web/src/stories/catalogue/changes-and-corrections/catalogue-create.stories.tsx)
for entry, directory and review, then the specialist examples for their own fields and admission. Confirm Back,
reload and authority changes in the mounted application. Each row below is an acceptance requirement.

| Visit under `/catalogue/` | What to verify |
| --- | --- |
| `new` → `literary`, `manga`, `story-arc`, `character` | Reach all four by keyboard. Identify the work, series, volume or independent identity. Return from Manga to the grouped directory. A work-bound visit keeps its source. |
| `new` → Video | Keep Regular video or choose Standalone work. Check the reviewed value, return to the choice and switch back. Open an episode alongside the draft and confirm the editor starts on Episode. |
| `new` → `screen`, `game`, `addon` | Preserve season and episode choices, release-specific fields and allowed base-work targets. Switching Type keeps the owning editor's draft policy. |
| `new` → `people`, `concept`, `recipe` | Keep people and organizations distinct, retain classification and credit handoffs, and require current recipe review. |
| `new` → `album`, `music-context`, `file` | Check album review, configured music Types, files and release groups. Empty or withdrawn definitions grant no write. |
| `publication?work=…` or `publication?isbn=…` | Resolve the work before review. Return to that work and retain exact-ID recovery. No unbound shortcut. |
| `new` → Assets and packages | Choose Asset version, set the parent and kind, add a licence and format, and inspect the review. Change Type and return to the private draft. Verify a withdrawn Type keeps the draft and blocks creation. |
| `new` → AI models and benchmarks | Choose Model release, add the Model link, version label and evidence. Confirm the link requires an AI model even when an application has the same name. |
| `new` → Benchmark | Create a suite with a cited component edition. Confirm readers can follow the edition to its original benchmark and the suite. Check that the workspace opens on the chosen Subject. |
| `new` with a generic Type | Compare sparse, delayed, failed, stale, empty and long multilingual results. Change Type and cancel. Edit a language from review. Retain the draft through rejection and retry the exact command after uncertain delivery. |
| `new` as guest or refused contributor | Search for matches without a write. Sign-in returns to the localized visit. Recheck authority on confirmation. A failed match search requires explicit acknowledgement. |
| `new?relatedWorkHandoff=…` | Reject expired and foreign visits. An admitted visit retains exact relation targets, its source and the return to the private draft. |

## Direct generic identity intake

The direct `/{locale}/catalogue/new` visit asks for the current released Type and explicit data language, then
searches the entered name before the ordinary initial-facts and review flow. Search suggestions show available
language labels, Type/grain and bounded summaries; opening one uses its normal current reader. A result never
establishes equality or copies terms, facts, aliases or relationships. Enter in the first name or language field
moves to the missing input or checks matches. Repeating a search, changing the Type or editing the search inputs
retires confirmation while preserving the private draft. The private read binds the current query, language,
Type release and viewer state; native Search has no suggestion cursor, so this visit offers its finite first page.

Search failures remain distinct from an empty result. Retry stays available, and an explicit unverified-discovery
acknowledgement permits a deliberate attempt to continue after an outage. The intake page returns current
`subject.create` eligibility from the mounted Global Context parent, independently of suggestion success. Guest,
allowed, refused (permission, gate, or suspension) and temporarily unknown eligibility stay distinct from session
availability. A stale allowed observation is not an authorization bypass; fresh submission re-reads current
eligibility, and the native create command remains final. Match browsing stays available when creation is refused.
An acknowledged create retry reads the exact returned identity and never resubmits. Specialized creators and the
private related-work handoff keep their existing routes and writers.

After unavailable discovery, direct generic creation may continue only with an explicit unverified-search
acknowledgement; the failure never counts as no matches or as creation authority.

Catalogue identity creation eligibility is the current Global Context `subject.create` viewer-action
observation, independent of suggestion status; guest is session-derived.

The generic and related-work Type picker renders one directory page of up to 20 results. Next, Previous and First
read the admitted query with an exact cursor, keeping up to eight predecessor addresses and one page of result
records. A failed read leaves the current page usable and retries the same cursor. Sparse pages keep navigation.
Directory traversal preserves the selected current descriptor and the contributor's draft. The Create Subject
Storybook includes one-result pages and an illustrative directory of 240 results.

The generic creation route uses one search field with an explicit localized-label-prefix or exact-Type-ID mode;
running a search keeps the selected Type and multilingual term drafts, while choosing a result requires its current
exact descriptor. Without a specialized profile, that descriptor supplies the admitted property choices; supported
scalar and exact readable item values use shared controls, while unsupported datatypes remain visible and are omitted
from the prepared item so other supported facts can still be created. Types owned by an existing creator show a
direct handoff and cannot be prepared here; the current draft stays in place until that link is followed.

## Create a catalogue subject

The ordinary Subject header links to [catalogue creation](#choosing-a-creation-page).
The directory, active Type choices, match search and generic initial terms and facts belong to
[direct identity intake](#direct-generic-identity-intake). Opening a matching
Subject keeps its existing identity. Creation never merges identities or assigns a client-generated Subject ID.

Use a server-rendered link for creation. Keep a 44px target on phones and coarse pointers,
allow the full label to wrap and preserve visible focus throughout the journey.

The data-language tags on names, descriptions and aliases are independent of the interface language.
One name is required per entered language. Descriptions and newline-separated aliases are optional.
Later field contributions use their separate editor.

Submission uses the generated `POST /v1/subjects` ItemInputSchema body and the existing session BFF, CSRF check
and native idempotency key. A confirmed response means **created**, not a pending proposal: initial facts are
virtually accepted and adopted in Global. The same native client reads the exact returned ID without bearer
fallback, carrying the native write session token into that ordinary read. A successful read supplies its canonical
localized subject address; a failed or concealed read never becomes a fabricated page or a different identity.

Definitions loading, no available Types, signed-out, denied, invalid, conflict, unavailable and saving have explicit
states. Errors link to controls. Server value rejection refreshes the active release while retaining the draft.
An uncertain submit freezes the exact draft and idempotency key for retry; concurrent clicks issue one command.

A key conflict requires explicit review before a new request. A confirmed creation with an unavailable reader
keeps its exact ID and offers an ordinary read retry without creating again. This private, uncached form is noindex.

Initial Subject creation uses the shared departure guard for entered terms, Type changes and profile controls;
blank language rows and a preset profile Type remain clean, while pending or uncertain commands warn that leaving
loses local retry recovery without cancelling the request. Profile controls are compared with their initial values
per Type without invoking validation callbacks, so returning to unchanged values clears that draft's warning.

### Shared contribution review

The creation preview groups prepared names, descriptions and aliases by data language in `CreateTermsReview`.
Alias entries keep their submitted order and their own line. Where the creator offers return to editing, the
preview opens the corresponding control in the current draft. A retained preview whose language was renamed,
removed or made ambiguous disables those return controls. Current command locks also disable the controls. Recipe
uses the prepared terms from its own review confirmation. Publication reopens its edit step. Manga uses the same
term view in its read-only confirmation and retains its own native validation links.

| Contributor task | Shared control and owner |
| --- | --- |
| Repair initial terms | `ReviewInitialTerms` covers `/catalogue/new` and `/catalogue/literary`. Add-on, Game, People, Screen, Concept, File, Music Context, Story Arc, Album, Character, Manga, Publication and Recipe reuse the term preview. The caller owns Type admission, fields, references, validation, confirmation and retry. |
| Compare [facts and citations](corrections.md) | `FactsChangedReview`, `StatementSummary` and `ReferenceReusePanel` expose the changed set, evidence and explicit citation copying. Use them for Edit facts, Literary and People corrections and Game, Character, Screen, Add-on and Story Arc classification. Album and Manga share scalar confirmation, field results and `ExactReview`. Manga classification retains its scoped draft and recovery. |
| Recover a [relationship](relationships.md) | `RelationEditor` owns qualifiers, slot, close and command recovery in relation, credit and membership editors. The caller supplies the work-part or exact target address. |
| Resolve a conflict or restore a proposal | `SubjectTermsSession` owns the [three-way comparison](names.md#resolve-simultaneous-edits). `SubjectChangesSession` explains the [recorded revision](changes.md). `/my/withdrawn-proposals` owns private withdrawal history and exact restoration. |
| Start from [selected evidence](sources.md) | The Subject frame and Sources supply the current selection, exact property and statement, and return address for Edit facts or Authored. Candidate, Context and moderation review each own their address. Provider evidence supplies no correction authority. Shared UI owns buttons and menus. |

### Shared choices in specialist editors

Album and Game creation clear a withdrawn or newly occupied single-valued initial-field choice, explain it
beside the chooser, and require deliberate current re-selection even if that field returns; authored facts,
multilingual terms and sealed commands are retained.
Album and Game keyboard Add focuses the first editable control of the exact acknowledged initial assertion
by stable row identity; refused additions retain the choice, and pointer additions, moved focus and retired
admission stay quiet.

Album and Screen nested qualifier choices stay staged until explicit Add, admit one instance per qualifier
property up to the 16-part limit, and move focus into the new qualifier only after successful keyboard
addition rechecks current metadata and parent admission.

Album, Manga and Recipe creation confirm removal of each populated unsent language row, including
language-only input; Cancel or Escape retains its inputs and correction targets and restores trigger focus,
while confirmation removes that stable row only, focuses the next row or Add language, and obeys current
command and metadata locks.

Album and Manga creation hand keyboard Add language focus to the exact newly admitted stable row's language
control; pointer additions stay in place. Focus movement, including moving away and back before mounting, or
retirement of the row, metadata, Type activation or workspace cancels the handoff; rejected additions and
background changes never move focus.

## Definition guide

Open `/{locale}/catalogue/definitions` from creation or a fact or relation editor. This read-only
guide explains the selected Type’s fields, datatypes, qualifiers, units, multiplicity, targets and
reference or `sourceOrConsent` rules. The generated client and shared release reader resolve the
active pointer and immutable release, or the exact `release` digest on a pinned assertion. Localize
labels and descriptions independently of authored value languages. Distinguish missing meaning,
empty metadata, loading, invalid addresses, concealed definitions and unavailable reads.

Help opens a separate tab. Keep private drafts, contextual handoffs and uncertain writes in the
original tab. Each editor link opens the localized creation entry or canonical Subject editor in
the guide tab, preserving the field and statement address. Tell writers beside each link to resume
unsaved work in the original tab. A direct guide visit without an editor address offers creation.
Link directly to a specialist creator when it owns that Type. Its form names the
selected Type and keeps the full ID in technical details. Only the editor and its private session
can validate or submit a correction.

For a bound keyword creation with one admitted Concept, show the fixed Type and start at the name.
Show work identity guidance only for a selected CreativeWork or its subtypes in the generic directory.

### Look up a field or compare releases

Open the first bounded page of the released Type directory with a localized label-prefix search. Offer
exact Type ID lookup in a separate disclosure. Follow the current prefix cursor for the next page. Keep
previous rows visible and busy while the next page or prefix resolves. A different address retires local
choices. Show results beside the selection on desktop. Keep phone lists short enough to reach the selection.

Lead with names in Type and field lists. Show a short reference for matching names, missing labels or a
field found only through its ID. Keep the selected Type ID beside its meaning and let readers copy the
exact value. Keep field identifiers with their definitions and release digests with their release.

Read the exact selected Type descriptor. Complete missing qualifiers from its release digest through the
immutable release reader and retain the descriptor's admitted fields. Reuse that read for the open field's
target labels. Show the holder's constraints for game releases, where each linked game or add-on can have
one statement. Keep return links to the direct game, visual novel and game release entries free of draft
data. An explicit digest always identifies its historical release. Leave an unavailable pin unread.

Offer Compare current definition on a pinned field opened with a validated editor return. A direct comparison
can open without a return address. Resolve the active pointer and the two exact releases independently of
directory search. Show native differences side by side and distinguish label changes from definition changes.
Preserve the original editor return, field and statement when opening, switching and closing comparison.

Keep the local Type choice while the Type, property and release address is unchanged, including a
change to the validated return link. Reset it on navigation to another definition. Explicit retry
keeps one disabled busy action until the read settles. Focus the returned field, Type, guide heading,
or applicable empty or failure state. Initial reads, hydration and abandoned reads leave focus alone.

### Publish a definition

A publisher opens a separate visit scoped to the platform or one exact Context. The opening and imported
preview must both admit each operation. Compare the candidate with its own editorial head. Include additions,
changes and removals for Types and properties or extension terms, preserving full identifiers. A first extension
has no prior extension head even when its base release is active.

Publishing and activation are separate decisions. Verify the returned digest or build root before activation.
A failed verification retries the read alone. An uncertain write retains its original command and key. A stale
activation requires another comparison and explicit activation. A closed grant removes the file and actions.
After activation, creating a Subject requires a deliberate Type choice and separate current creation eligibility.
Only link to the resulting Subject after reading back its exact UUID and Type. These decisions add no scans or
polling to the bounded import, build and point reads.
