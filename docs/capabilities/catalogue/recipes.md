# Read, create and correct a recipe

A recipe can list ingredients and qualify their quantities before an authored method is available. Keep the
source and qualifier with each occurrence. A method has separate authorship and publication conditions.

[Catalogue guide](README.md) · [Original text and licence](text.md) · [Inspect citation coverage](sources.md#citation-coverage) · [Correct a fact](corrections.md)

## Create and correct a recipe

`/{locale}/catalogue/recipe`, linked from catalogue creation, creates a released `schema:Recipe` with initial
terms and explicitly entered facts. The recipe's ordinary subject page links to
`/{locale}/subjects/{id}/{slug}/recipe` for later field proposals. Both routes use the existing shell and session
BFF; the correction route resolves the canonical subject address first.

Recipe correction carries the source reading’s observed Context and existing public Realm selector through
canonical redirects, its private session and native Subject read; only a matching Global read can offer the existing
Global candidate editor. Other Contexts show an explicit limitation and retain their Realm return address. Opening
Global is a separately named destination that drops the earlier correction intent. The Subject entry remains an
overview; an explicit recipe-local property/statement/holder locator selects only a newly disclosed exact occurrence,
never an equal value or row index. Malformed, duplicate, incomplete or foreign address fields are invalid. The local
address is capped at 8 KiB and contains no public payload, evidence, native advice, credentials or candidate tokens.
The editor receives the public address in `recipeOverview`. The return to the Subject uses `recipeReturn`
for the selected row and its focus origin.
A reading refresh retires unsent evidence comparison even when its draft is unchanged; a changed or withheld source
locks fresh submission while sealed uncertain commands keep their original bodies. Recorded proposal success remains
visible if its subsequent current read fails. A recipe editor return carries one canonical same-locale public Subject
address capped at 8 KiB, preserving at most one existing `via`, plus the last explicitly selected source-backed row
and its keyboard/pointer origin. The Subject page re-reads before admitting that row; keyboard focus returns only
when Subject, Context/Realm and the exact disclosed occurrence still match. Otherwise it reports the changed,
removed or unsupported destination and links a fresh recipe entry. Contexts without a public Realm get no guessed
destination. The mounted route, review retirement and exact uncertain replay continue to use the existing caller and
session lifetimes.

Opening the editor keeps one anchored Subject read (at most 512 descriptive facts, up to 12
preview rows per admitted relation property and the existing at-most-256 related-summary plan), one active Definition
pointer and one immutable bundle. Private action advice adds one existing two-resource viewer-action batch. No new
method document request, per-ingredient fanout or candidate collection is introduced. Existing authored method bodies
remain with their original document reader. The 8 KiB address bound is independent of those payloads; these UI bounds
do not establish native SQL growth. Candidate windows retain their native page contract.

### Fields, ingredients and authored instructions

Only effective fields present in the active native release appear. Ingredient monolingual text is separate from
the released material relation `wdt:P186` and dietary Concept claims. Linked targets come from the existing subject
picker and are admitted against the released targets; typing an ingredient or diet name never creates a claim.
Cooking time and yield use the released quantity schemas and explicit unit choices. Definition labels follow the
interface locale; term and ingredient languages remain explicit data values.

Instructions use the shared rich text editor and native inline authored document input, with an explicit language,
SPDX licence and confirmation that the writing is original. Correcting an existing method starts an explicit new
replacement document. The original document reference is preserved; no rich body is silently flattened or fetched
from an external recipe site. Citations use existing native references and never confer prose or image rights.

Creation sends initial statements through native subject creation, whose facts are initially selected in Global.
The confirmed UUID alone supplies the ordinary canonical reader; an unavailable reader can be retried without
creating again. Later per-field submissions create candidates awaiting review and leave the current reading
unchanged. Each field retains its own draft and request key after uncertain responses. Comparison, acceptance and
selection reuse the existing candidate review controls and native decision heads. Current denial, concealed data,
invalid input, conflict and unavailability remain distinct from an empty recipe profile.
Recipe recovery retires public current markup through failed reads, retains mounted private drafts, permits explicit
replay of sealed commands with their original requests, and restores authority only from a matching fresh read.

### Recover rejected or withdrawn input

Recipe creation rejection focuses the first known correction; editing clears only that control's feedback,
and unknown server addresses stay unlinked until validation runs again. Errors retain stable language and fact
row identities when another row is removed. Corrections preserve all other terms, facts, instructions and original
declarations; document and subject-picker errors describe their field groups and lead into the editable control.
Removing a populated unsent recipe field confirms locally, including authored text, language, licence,
original-work declaration or citations; Cancel or Escape preserves the row and sibling feedback, and
confirmation focuses the next usable control or a preceding survivor while sealed commands stay locked.
A successful refresh that withdraws a selected additional Recipe field identifies the stale choice, returns
the chooser to its prompt, preserves entered terms and rows, and keeps Add disabled until a currently
admitted field with available single-value capacity is deliberately selected.
An admitted keyboard Add focuses the first usable control in the exact new Recipe row, with its heading as
fallback; repeated properties use row identity, and pointer or refused additions, moved focus, removed
targets and retired editors never replay orientation.

Recipe keyboard Add language uses the shared specialist handoff to the exact stable term ID's language
control, admitted against the same current read and workspace; pointer additions and cancelled or retired
intent stay quiet.
An admitted keyboard Correct focuses the first usable control in the exact source-backed Recipe row, with
its heading as fallback; pointer or refused corrections, moved focus, removed targets and retired reads
never replay orientation.

The seeded Recipe and Quotation reading and correction journeys are native host tests
(`apps/web/tests/semantic-journey-recipe-seeded-journey.host.test.ts` and
`apps/web/tests/semantic-journey-quotation-seeded-journey.host.test.ts`) on the owned native harness,
because a worker cannot start the persistent local stack; their acceptance evidence comes only from a native
run on check hosts.

## Cook a different number of servings

In a current Recipe editor, open **Cooking checklist** under **Selected now**. Change the servings to
compare quantities with the original. For instance, 200 g for three people becomes 333 1/3 g for five.
Tick an ingredient once used, untick it to undo or choose **Start over** to restore the original
servings and clear the list. Changing servings clears checks. Closing the list keeps them until
the current reading is replaced or the visit ends. **View original** focuses that exact assertion
with its qualifiers, citations and existing correction control. Corrections still start at the
original amount. The checklist never creates a candidate, saves automatically or changes access.

- Use the [structured materials](../../../packages/definitions/docs/evidence.md#how-to-documents)
  in the current read, preserving separate occurrences and their order. Without a materials list,
  use ingredient wording verbatim. A mixed reading keeps free text in the original fields to avoid
  counting an ingredient twice. Flag incomplete previews. Omit deprecated and spoiler-gated rows.
  Without a visible ingredient there is no checklist.
- Require one released, positive, unbounded whole serving count. Use one explicit quantity on a
  named material with a unitless count or a known mass unit (mg, g, kg). Multiply the amount and
  each stated bound by desired servings divided by original servings. Keep the unit and show an
  exact decimal or a reduced fraction. Never compound changes from a previous preview.
- Unresolved ingredients, missing, ambiguous or negative quantities, other units, preparation
  wording, durations and methods remain as recorded. With no usable yield or measurement the list
  still works at the original amounts. No substitutions, dietary inferences or safety claims.

### Check for more ingredients

The editor previews up to twelve material occurrences. When the count is missing or differs from the
preview, choose **Check ingredient list** under **Selected now**. **Read more ingredients** follows
the next native page even after an empty page. Expand an ingredient to check its quantity, section
and citations. **First page** starts again. Cancel keeps your current checks and family versions.

Apply the ingredients you have read to cook with them. This replaces the checklist and clears cooking
checks and family edits. Save any versions you want to keep first. The shopping list stays separate.
To reopen versions or resume a saved dish, first select the same ingredients from the same reading.
The editor keeps the original preview available for correction alongside the selected statements.

- Each action reads one page of up to 32 materials between two exact public Global recipe reads.
  Require the same ID, revision and release. Retry failures where they occurred. Reload the recipe
  after a change. No automatic continuation, individual ingredient reads or candidate requests.
- Keep the warning through cooking, comparison, shopping and downloads for an unproved or partial
  selection. A caught-up last page alone cannot establish a [complete count](../../../services/kernel/src/semantic/aggregate-disclosure.md).
  Require a matching disclosed count from the Subject or a single exact native page, all preview
  statements, no skipped occurrences and no mixed wording. Missing counts never mean zero.
- The checklist and saved dish hold at most 512 occurrences. Beyond that, you can keep reading
  and choose one further page at a time as a partial checklist. Text fallback uses the original
  descriptive facts. Calculations use at most 127 characters per signed decimal and 126 digits
  per target. Checks follow the exact statements in this reading.

### Follow the method

From **Ingredients → Cooking checklist** on a Global recipe, open the checklist under
**Selected now**. Choose servings or a family version, then **Cook step by step**. Use the
large **Previous** and **Next** controls or the left and right arrow keys. **All steps**
lets you jump directly to a numbered instruction, including a
[second identical paragraph](../../research/product-visits/cookmode.md).
Check off ingredients here or in the ordinary checklist. They share one set of checks.

- The guide shows the selected instruction text as written. Ingredient amounts cover
  the whole dish. Never distribute an amount among steps by matching words, alter a time
  or interpret an unavailable unit. A [shopping total](#review-a-shopping-total) carries
  no information about which use is complete.
- **Pause** or Escape returns to the same checklist. **Resume cooking** picks up the
  instruction with the current servings, version and checks. Closing the disclosure and
  visiting the shopping list keep the place in this reading. **Start over** starts at the
  first instruction for this visit. **Finish** closes the guide and clears this recipe's
  place. It leaves ingredient checks alone. If the tab cannot remove the save,
  the guide stays on the last instruction. Retry **Finish** or **Pause**.
- **Save dish in tab** keeps this step, the serving count, checked occurrences and the
  active version's letter and numeric adjustments. **Update saved dish** replaces just
  this recipe's saved choices. Use it after changes before switching dishes. To keep
  both drafts, names and family notes, [download them](#compare-family-versions).
- Pause and expand **Saved dishes** in the checklist. [Keep any shopping changes](#leave-a-shopping-list)
  separately. Follow another recipe's title, open its checklist and choose **Resume saved dish**.
  The summary shows the saved step, version, servings when present and check count.
  The checklist initially shows
  the current source. Resume applies the saved choices together once the method loads.
  If you start editing first, the guide uses your current choices. See the
  [two-dish example](../../research/product-visits/cookreturn.md).
- **Forget** removes one saved dish, even when the recipe is unavailable. **Forget dish**
  in the guide also leaves the open checklist alone. The tab holds up to eight dishes per
  signed-in reader or guest, one per recipe. Forget one to free space. If storage fails,
  pause still works in the open reading. Names, notes and source text stay out of tab
  storage. Expanding the list requests public titles in one batch for the other dishes.
  Only currently labelled recipes at their original address get links.
- Opening the guide reads one public document on demand for the selected statement.
  Verify its identity, language, availability and digest against the current Subject.
  Use the same identified text paragraphs as the recipe overview. If a block or inline
  object prevents a complete plain-text reading, use the original recipe. A failed
  document request offers retry. A missing method leaves the ingredient list alone.
  A saved dish must match the reader, Subject, revision, selected statement, digest,
  language-specific block and ordinal, yield, preview completeness and ordered visible
  ingredient statements with their scaling eligibility. A change requires a fresh choice.
  Discard the mounted guide with its checklist on a new reading. No polling, automatic
  saves, background timers or catalogue writes.

#### Recover a saved dish

If the tab cannot read saved dishes or this dish has changed, choose **Reload saved
dishes**. You can still follow the steps, tick ingredients and pause. Reload checks the
saved list again. It keeps the open servings, checks and step in place. Review the
refreshed summary before choosing to update, forget or finish. On an untouched
reading, **Resume saved dish** can apply the refreshed choices. If you already made
edits, reopen the recipe in this tab to resume the save. A failed write leaves the
original save alone. Try the action again.

Read the current reader's tab list before resuming or changing a dish. Treat a missing
key as an empty list. An unreadable list, malformed entry, duplicate recipe
or oversized value blocks changes. Compare the selected recipe's entire record with
the one last shown, including whether a save exists. Keep the latest records for the
other recipes. Never replay an action on reload. See the
[interrupted save example](../../research/product-visits/dishsave.md).

### Compare family versions

On a Global Recipe follow **Cooking checklist** under Ingredients or choose **Cook or correct recipe**
in the contribution menu. Expand **Cooking checklist → Compare versions** under Selected now.
Name A and B and add family notes. Each personal amount replaces the original quantity and its
bounds for that version only. Enter a positive decimal in the recorded unit at the original yield.
Both columns scale from that yield to the same requested servings. Clear a field to recover the
source amount and bounds. Wording-only lists support notes and checks without numeric overrides.

**Cook A** or **Cook B** returns to the checklist with that version’s amounts and notes.
**Use original** keeps the requested servings. **Start over** also resets servings. Both retain
the two drafts until the reading changes. Changing the active version or its amounts clears checks.
The [comparison study](../../research/product-visits/kitchen.md) explains why the cook supplies
the regional names and why these choices remain separate from catalogue evidence.

Download before leaving or refreshing. Both files include both versions and family notes.

- **Download text** includes visible ingredients, source quantities, both results, the recipe
  revision and a clean link back. Partial readings keep their warning. The link opens a current
  reading subject to access. The file carries no method, evidence groups or return state.
- **Save JSON** records the Subject and revision, original yield, partial status, ordered visible
  statement IDs, servings and personal entries. **Open JSON** checks these against the current
  reading. Refuse a changed source, unavailable measurement or malformed file before replacing
  anything. Confirm replacement to clear checks and review both versions. Cancel keeps the draft.
  Files stay with the cook. Neither download includes checkmarks or loads a remote recipe.
- Each version holds an 80-character name, 2,000 characters of notes and at most one 126-character
  decimal per eligible occurrence. Opening and saving JSON share the 128 KiB limit. For a larger
  comparison, save a text copy or shorten the entries. Calculation, export and restore use the
  current checklist with no added requests or candidate reads.

### Shop for several dishes

1. In **Cooking checklist**, choose the servings and optionally **Cook A** or **Cook B**.
   Open **Shopping list**. Uncheck what is already at home, then **Add selected**.
   Shopping starts with its own checks. Cooking checks mark ingredients already used.
2. **Save JSON** before switching recipes. In the next recipe's shopping list, **Open JSON**
   and choose ingredients from the new dish. Save the combined list. **Download text** makes a
   readable copy including purchased items. Keep the files private. Both include version names,
   checks and ingredient details. Neither includes family notes, methods or citations.
3. Check individual purchases or [combine ingredients](#review-a-shopping-total). **Still to buy**
   hides purchases. Turn it off to undo a check, adjust servings or remove a dish. Save again to
   keep changes. Any visible cooking checklist can reopen a list. Leaving or refreshing loses
   unsaved changes. Files stay on the device and never sync.

Add the original, A and B once each per recipe. A different name or revision does not create a
new slot. Each addition freezes the displayed recipe, revision, serving counts, version and selected
rows. Changes to the cooking checklist leave this snapshot alone. **Remove dish** splits any
totals the dish contributes to and leaves other dishes' checks intact. Treat files as unverified personal
copies. They never grant access or change a recipe, family version or cooking checklist.

#### Leave a shopping list

When you follow a saved dish, another internal link or use Back with shopping changes,
choose **Stay** to continue here. If you have unapplied selections or a serving edit, apply
or cancel those first. A shopping file can contain only the list you have already applied.

- Choose **Save JSON** to request a private copy. The request leaves the warning in place.
  **Verify file and leave** asks you to select the downloaded file. Only a byte-for-byte
  match to the current shopping JSON continues that departure. A different or unreadable
  file leaves the list open. Retry or stay. Open the copy with **Open JSON** on the next dish.
- **Discard and leave** lets this departure proceed without checking for a copy.
  Neither option gives permission for a later departure. Cancelling the file chooser
  keeps the decision open.
- Opening a valid list into an empty one sets the comparison point. Returning to those
  exact contents or confirming removal of the last dish clears the shopping warning.
  Cooking checks, **Save dish in tab**, filters and **Download text** do not save purchases.

Reloading or closing the tab may show a generic browser warning. Cancel it and save here.
Mobile interruptions and changes of account can end a visit without warning. The list stays
in memory for this visit only. See the [two-recipe walkthrough](../../research/product-visits/shopstay.md).

#### Compare two shopping files

**Open JSON** restores a valid list when yours is empty. With dishes already listed, opening
a [second shopper's file](../../research/product-visits/secondshop.md) starts a review. Nothing
is selected. Open a dish's check count to inspect its ingredients before adding it. Select any
new dishes you want with their checks. Dishes linked by totals come together. If any dish in
that set is already listed, skip the linked set. Other dishes can still be added.

For a shared dish, select individual changes to mark purchases or put items back on the list.
Neither file establishes which check is newer. Both copies must match on every field described
under [omitted ingredients](#add-omitted-ingredients), with exactly the same retained uses in
order. If either copy includes a total for this dish, keep the existing checks. Split the total
in its own list first if you want to compare individual purchases.

**Apply selection** rechecks the original list and the [limits](#review-a-shopping-total)
on the full result. If it is too large, deselect dishes and try again. Checks alone can still
fit at eight dishes. Invalid files, stale comparisons and **Cancel** leave your list intact.
Open the file again to restart. Your filter stays in effect. **Save JSON** to keep the result.

#### Add omitted ingredients

If something runs out, reopen the recipe and match the original, A or B, its version name,
personal amounts and shopping servings. **Shopping list → Open JSON** restores a saved list
on a new visit. Choose **Add omitted ingredients**, check only what you need and confirm
**Add selected**. The picker shows current amounts because the file records only the retained
uses. New rows start unchecked in their original positions. Existing purchases, totals,
previous splits and other dishes stay unchanged. Save the updated list before leaving.

Only named uses visible in the matching reading qualify. Compare recipe ID, revision, title,
side, version, original yield, servings, partial status and each saved statement at its position.
Require matching names, details, measured amounts, units, bounds, personal entries and fixed
wording. If they differ, return to the matching checklist or keep shopping from the saved copy.
When a checked reading establishes the full list for a previously partial preview, you may add
the new ingredients after all other checks match. Keep the warning until the saved dish includes
every occurrence. Comparing two files still requires matching partial status.
The comparison scans the visible and saved rows once each. Validate the entire result against
the [shopping limits](#review-a-shopping-total) before replacing anything. A refusal keeps the
selection available to reduce or cancel. See the [onion example](../../research/product-visits/addomitted.md).

### Review a shopping total

In **Shopping list**, choose **Combine items**. Select at least two unchecked uses of an ingredient,
including differently named uses if you know they belong together. Review their preparation, section,
version, serving count and original quantities under **Review total**. Check any allergy requirements
independently. Cancel leaves the list alone. **Use this total** replaces those purchase controls with
one check. Expand the total to inspect its sources or **Split into items** to restore independent
checks at their current state. The [shopping study](../../research/product-visits/shopping.md) explains
why uses start separate. The [totals study](../../research/product-visits/pantry.md) tests that choice
against a repeated pastry and an optional topping.

- Add only positive exact amounts in one supported unit, including explicit counts. A chosen family
  amount can replace a range. Otherwise ranges, unknown quantities and different units stay separate.
  Never parse wording, convert units or infer a match from a label or file identifier.
- Use **Adjust servings** on a dish with a known base and measured items. Review the scaled rows
  and affected totals before applying. This clears checks on its measured rows and every use in
  those totals. Unscaled items and unrelated checks stay as they were.
- Shopping JSON v2 keeps each source position, statement, unit, quantity and bounds, personal amount,
  details, group and purchase state. Preserve partial warnings and skip unnamed choices. Recompute
  exact amounts from the base each time. Reject inconsistent groups. Group numbers are local to
  one list. The text sheet labels contributions under their dishes without extra purchase boxes.

The checklist read caps still apply. Validate the complete result up to 8 dishes, 512 occurrences
per dish, 1,024 total and 1 MiB of UTF-8 JSON including room to undo every check. Reject overflow
without truncation. Grouping, filtering and progress use linear passes over the bounded copy.
Reduce fractions after each addition. Denominators divide a power of ten for the longest decimal
times at most eight original yields, even for repeated rows. No recipe lookup or automatic storage.

## Original recipe composition and correction

The catalogue creation entry and a Recipe subject's Contribute menu open the canonical Recipe editor at
`/{locale}/catalogue/recipe` and `/{locale}/subjects/{id}/{slug}/recipe`. These private, noindex pages keep
`schema:Recipe` identity and the exact effective released profile. Ingredient text, material `wdt:P186`,
`cookTime`, `recipeYield`, `suitableForDiet` and `recipeInstructions` keep distinct meanings, datatypes and
multiplicity. An ingredient string is not a material identity or diet classification. Nutrition, substitutions,
fetched instructions, ingredient parsing and health claims are omitted.

An author enters multilingual terms and adds recipe rows through the current profile. Ingredient language,
native quantity amount/unit/precision and item targets stay explicit. Instructions reuse the ordinary authored
document composer with original language and licence; citations never copy source wording or grant reuse.
Each row shows its meaning and actual definition-language fallback. Row identity and entered values survive
removing another row or term. Populated removal keeps the established confirmation and focuses a surviving control.

Each assertion composes complete evidence through shared StatementFields, retaining specialized authored, target
and scalar value controls. Independent reference groups, ordered parts, admitted properties, value discriminators
and supported qualifiers stay as the pinned release and creation/proposal API allow. Unsupported parts keep
field-specific feedback. Existing groups appear in full, exactly once, without mutating source objects, replacing
a URL in place, sharing across rows or merging look-alike groups. Empty controls send no evidence or fact.

Contributors add complete groups in the shared statement editor rather than a URL-only citation field;
untouched empty scaffolds are omitted.

Before initial creation, a whole-recipe review shows exact language maps, ingredient text, distinct
materials/diets, quantities with native units, safely rendered authored instructions and every statement's
complete evidence. Editing a member invalidates only that unsent review and returns to its control. Unsupported
or malformed authored input stays editable and cannot appear as a successful preview. Confirm seals the reviewed
native RecipeCommand item and key. Unknown create outcomes keep that body, key and credential. Confirmed-but-unread
results retry only the returned identity read. After readback, the current Recipe reader and continue-editing
the exact UUID are ordinary navigation, not a second identity or an implicit correction.

The fresh-create visit reads current `subject.create` eligibility from the mounted Global Context parent through
the existing private observation, independently of released definitions, target suggestions and later correction.
Guest, allowed, refused (permission, gate, or suspension) and temporarily unknown stay distinct from session
availability. Match search remains available when creation is refused or unknown. A stale allowed observation is
not an authorization bypass; confirm re-reads current eligibility, and the native create command remains final.
Correction, proposal, editorial decision and selection never consume this parent create admission.

Recipe creation eligibility is the current Global Context `subject.create` viewer-action observation;
guest is session-derived; later correction omits that observation.

### Create a structured Recipe identity

- Touches: one active definition pointer and immutable release, one Global Context `subject.create` viewer-action observation, admitted Recipe fields, existing target/suggestion readers, and one sealed create command with its current-identity readback.
- Bound: preserve the existing field, statement, qualifier, serialized-command and held-retry caps; no permission request per field or suggested identity, history scan or polling.
- Growth check: hold one Recipe draft, one parent action observation and the admitted field set fixed while unrelated subjects, grants and candidate histories grow; Access preparation is charged with the existing native Recipe fixture.

A correction edits one selected assertion's value or complete evidence, reviews that proposed statement against
the currently authorized selected reading, and submits through proposeRecipe. Retained, added, edited and
explicitly removed evidence groups are listed. Existing source evidence initializes the private draft once under
its holder identity. A newly selected current candidate does not overwrite that draft. Untouched rows and their
groups stay unchanged. Proposed, reviewed, selected and current readable results stay distinct. Uncertain
correction recovery keeps its own sealed key, independent of creation. A failed correction does not roll back
creation. Nested diagnostics use stable holder mapping so a delayed pointer cannot focus a different row after
an earlier group is removed.

Recipe departure reuses the localized authoring prompt; uncertain retries preserve the exact command while bypassing
local definition checks and still reaching current native authorization.
