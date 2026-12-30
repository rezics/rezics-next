# Introductions, authored text and quotations

Choose the space that fits what a reader needs. The three introductions are optional and independent.
A quotation is a separate Subject with an attribution and a source.

| What the reader needs | Where to write | What the reader sees |
| --- | --- | --- |
| Recognize the Subject | **Summary** in [names and summaries](names.md#correct-names-and-descriptions) | One sentence of plain text, up to 250 characters per language. The `description` term travels with the identity. |
| Understand the Subject | **Description** in [original text](#original-authored-catalogue-text) | A few formatted paragraphs with links, stored as a `schema:abstract` document. Keep images, video and attachments out of this passage. A Person uses **Biography**. |
| Explore a topic in depth | **About post** in [Edit facts](#select-an-introduction) | A published Post with its own revision, language, licence, citations and media. |

A Description and a Post use the same document format. Each keeps its own allowed content and editing
workflow. Adding an article leaves both shorter texts intact. Missing fields take no space.

[Catalogue guide](README.md) · [Names and summaries](names.md) · [Supplied synopsis](sources.md#choose-a-supplied-work-synopsis) · [Review summaries](community.md#editorial-review-summaries)

## Long introductions

Every catalogue Subject can select a published Post. A Book places the article below the tabs before the
author section. Games and visual novels keep the Description by the gallery and the article after Contents.
A series or software work can use an article for a reading guide or an illustrated tour.

A single Video Work, Episode or Chapter leads with its own content and Description. Offer **About post**
among the ordinary optional fields. If an editor explicitly selects one, put the article behind a disclosure.
Other Subject overviews open their selected article in the detail panel. A Content Post already has its
own body. A [curated Collection](../library/collection-editor.md#introduce-a-curated-collection) can introduce
the whole sequence independently of any member. Only a Global catalogue selection can supply a
[Home introduction](../community/feeds.md#subject-introductions).

The released `rezics:aboutPost` statement selects one published Post revision for one article language.
Its value holds a canonical language tag and the path `/posts/{postId}/revisions/{revisionId}`. Only a
[reviewed catalogue selection](#select-an-introduction) on the existing Subject in the
current Context can place it. A mention, proposal, acceptance alone or later Post edit leaves the current
selection unchanged. Each translation has its own selection. The normal Context rules apply to inheritance,
suppression and replacement of the whole property. Realm presentation is a separate decision.

Read the selected statements from the current Subject and matching catalogue release. Ignore deprecated
history. Resolve the language once using the ordinary locale and original-language preferences. An explicit
Book language choice requires an exact match. Follow the chosen revision even when the discussion has a
newer head. On every visit the exact Post reader checks disclosure for that reader, publication and the
Subject link. Show the complete Post at the width of the Subject column. Keep the large About title and
place the same question-mark button used for review summaries beside it. Put the date, licence, exact
**Post and credits** link and available references there. The recorded Post owns attribution. Omit the
byline, language badge and independent language picker on the Subject. Preserve inline links and media credits.

With two or more disclosed headings, show **Outline** below the title. Preview the first three and let the
reader expand or collapse a longer outline in place. Preserve the article’s open state. A section moves focus to its
heading below the sticky navigation. The return action there focuses the same outline entry. These headings
belong to the article and are independent of the work’s contents.

Keep the ordinary introduction while loading. Keep it when no translation matches, the selection is
ambiguous, the slot is cleared or suppressed, or the revision has been withdrawn. A temporary failure
offers retry for the same revision. Changing reader, selection, language or Context retires the old read.

## Select an introduction

Choose a living [review summary](community.md#editorial-review-summaries) in that community’s
Reviews section. The catalogue decision here applies only to the introduction.

Open the published Post’s history and copy the link from the exact revision. On any existing Subject,
open **Edit facts** and find **About post**. Add a translation or edit the selected value, paste the
link and specify the language of the article. Open the revision to check it. The editor can fill the citation
from the link and keeps separately entered sources. The URL’s interface locale does not set the article language.

The ordinary proposal checks that the revision is public and names the same Subject. Reviewers with the
current Context actions can accept it, then select it separately. Choosing a revision replaces the checked
one for that language. Check all retained languages before confirming the whole selection. To withdraw a
translation, uncheck it and confirm. In Context review use **Inherit Global** to follow Global or
**Suppress inherited values** to hide the whole field. A stale head requires a fresh review. Return to the
[Subject overview](#long-introductions) to see the selected revision.

## Original authored catalogue text

`/{locale}/subjects/{id}/{slug}/authored` opens from the existing subject header actions. It retains the exact
canonical subject identity and offers only document-valued fields admitted by the active emitted Type metadata.
The private, noindex composer prepares the current session before its CSRF-protected server actions run. Field
labels follow the existing locale fallback; the authored text's BCP 47 language is a separate explicit input.
An unavailable or concealed read never supplies a cached document or a privileged public fallback.

Generic authored entries and the collected contribution menu carry one closed public observation in
`origin`, independent of synopsis `via`. It contains only the Subject, actual Context, optional Realm, locale and one
compatible immediate public return. An observed Global visit without Realm uses the existing authored chooser, field
and advice reads. Other observations stop before Global canonical or editor reads and offer a compatible public
return plus a deliberate fresh Global authored visit that keeps only that validated return. Generic returns restore
the current public heading without assertion focus. Invalid or conflicting observations remain explicit; legacy
bare entries remain valid. Public intent carries no assertion, body, draft, credential or command authority.

The shared rich-text editor starts with an empty Text-profile document for a **new replacement candidate**. It
never preloads, flattens or edits the current document. Existing candidates and all their formatting remain intact.
The contributor declares authorship, enters an SPDX licence or LicenseRef and supplies the supporting citation URL
required by the native statement contract. A citation supports the field; it does not license copied text. Provider
names never determine a licence. Withheld text, user posts and recipe-site methods are not authoring inputs.

Submission uses the existing generated `POST /v1/subjects/{id}/candidates` statement input with inline
`value.content: {document, licence, language}`. The public `@rezics/document` snapshot and native validation govern
shape, language, licence and the 2 MiB canonical byte limit; authored media nodes are refused. There is no new body,
upload or Source-metadata writer. A returned candidate means proposed and awaiting review, never published.
Draft, validation, saving, denied, conflict and unavailable outcomes remain distinct. An uncertain retry freezes the
exact document, statement and idempotency key. A key conflict requires explicit draft review before a new request.
Refreshing definitions or public reading retains the draft. Discard clears only the selected unsent replacement,
including its original-work declaration, and resets the composer with empty undo history; text or nonblank
language, licence or citation requires confirmation with a keep-editing option. Other drafts and public text stay
intact; submitted, uncertain and stale commands awaiting explicit review cannot be discarded locally.
Each discard question binds its original unsent replacement and retires synchronously on Cancel, Confirm,
replacement, edit or reading retirement; only a current keyboard action whose question holds focus returns
focus to the discard control or fresh composer, while pointer and background actions make no forced focus handoff.

Review opens the existing candidate comparison for the exact returned candidate and field. Its actual statement's
document locator is read through `GET /v1/documents/{id}` with the viewer identity and native session position.
Candidate, subject, language and digest must match before the body renders. Missing, hidden or erased documents
share the neutral unavailable notice. Candidate pagination stays explicit; an absent candidate on a page supplies no
invented body. Acceptance and selection keep their independent native heads and confirmation controls.

The current public text is read independently without the editor's bearer, using the selected rank and existing
language fallback. Its body also comes from the ordinary document endpoint, with current Content disclosure and
rights. Current citations render separately from the work's actual document licence. After a decision the composer
reloads that public statement and body; a receipt or the editor draft never becomes public truth. The overview link
continues to the actual canonical public reader. Story states live under `Pages/Catalogue/Authored text` and use the
shared locale, theme and viewport globals.

Explicit current-text reloads and field changes retire current public text before I/O, preserve private
replacement drafts and exact unresolved proposals, and permanently fence preceding callbacks and results; a
current-only reload retains an independently read comparison while pending, but refusal removes it until
explicit review after recovery.

Keyboard explicit current-text recovery keeps a surviving same-action opener; when it disappears, completion
focuses the selected-text boundary, draft form or read-failure boundary, while pointer use, native field
changes, background reads, moved focus and retired intent stay quiet.

## Compose and submit licensed text

In Details, open **Subject views and actions → Contribute → Edit this subject → Write original text**.
Choose a field in the editor to add text or propose a revision. The chooser offers every document field
admitted by the active Type, including empty fields, and puts the Description or specialist document before optional background sections.
On a quotation, the quoted text comes first. The Description can explain its context.
Returning restores Details and the selected Background, History or Cultural impact section, even if the
contributor chose another field. A Realm or non-Global reading offers an explicit fresh Global visit
that keeps the return address. The
[section definitions](../../../packages/definitions/docs/evidence.md#subject-reading-and-citations) distinguish
these accounts from a synopsis or a personal review.

The authenticated Subject authored visit reads the current public selected document independently from native
proposal and editorial action observations. A person composes original text for an admitted document property and
language, supplies its licence and citations, previews the safe document rendering, and reviews the exact intended
statement before proposing it. A proposal receipt identifies a candidate; it does not make that candidate selected
or public. The visit reads the exact candidate and its document through the native comparison, then reads public
selected text separately. Acceptance and selection remain separate actions from proposal, each shown only when its
own current mounted operation is available. Native commands reauthorize at execution.

Unavailable action data blocks new commands and leaves safe local text available for a permission reread. A
confirmed denial keeps public selected text readable. If a prepared property, subject revision, admitted release or
viewer changes, the prepared intent retires while local drafts remain. Uncertain proposal delivery keeps the exact
statement, document bytes, licence, citations and command key for current-credential replay; it is never resealed
against a newer release. Public selected text comes only from an independent current Subject and document read.

The authored visit keeps public selected-text reading independent from exact native proposal and editorial
permissions; unavailable permission reads block commands while retaining safe local text.

A full Person biography belongs in **Biography**. A short introduction belongs in **Edit names and
descriptions**. Both entry and review identify the admitted field by its purpose. A validated return from a
biography, a selected synopsis or the public Subject replaces the generic Subject link. Returning to the
profile restores the exact field or disclosed assertion after a fresh read.

Compose shows the current public text alongside a separate draft where space permits. A contributor can jump
over a long selection without changing the return address. The author supplies the language of the text and its
licence explicitly. **More citation options** expands the same URL into the full reference editor. Multi-part
references always use the full editor. Existing text, attribution and citations stay available for comparison.
Preview and Review focus their own headings. Validation links keep the current address intact. An interrupted
submission retains the original proposal and offers one explicit retry. The reviewed public selection remains
independent of both the submission and the review decision. A contributor without permission to select public
text sees the comparison without a selection draft or warnings about clearing that selection.

Checking permissions in Review only rereads the existing Subject, document and operation projection. It preserves
the review when the reader, Subject revision, property and release still match. A change retires the prepared
statement. Submission checks again before sealing.

### Prepare and recover an authored contribution

In **Encyclopedia**, choose **Find withdrawn proposals**. The same private page opens from a withdrawal
receipt and from **Settings → Account**. Only the signed-in author's list opens at
[`/my/withdrawn-proposals`](../../../apps/web/src/routes/my/withdrawn-proposals.tsx). These links carry no
account, statement, proposal, cursor or prior recovery decision.
The private list shows the current Subject name and the original property, withdrawal time and recovery deadline.
Open a row to confirm the existing exact restore action. Current authority and the recovery deadline still apply.
The public Changes view and selected facts keep their existing disclosure rules.

- Touches: one current Subject, admitted release, selected public document read, one fixed Global Context action projection and the exact candidate comparison with bounded document disclosure.
- Bound: preserve the existing two-MiB document preview/body ceiling, candidate-page cap, and native command limits; no cited-content fetching, paragraph permission reads, or candidate-history enumeration. Local draft and preview bytes are bounded independently from database plans.
- Growth check: hold one released Type, one admitted document and one candidate fixed while unrelated documents, candidate histories and grants grow; account for Access preparation, exact candidate readback and final public disclosure with the existing authored native fixture.

## Read an admitted quotation

Native admission: `schema:Quotation` is a released Thing with a document-valued `schema:text`, `schema:inLanguage`, a
`schema:about` work-context, `schema:spokenByCharacter`, a credited `schema:creator` and an optional `schema:actor`.
The ordinary subject `POST /v1/pages:read` carries current viewer state and Access-derived correction actions for this
type. Historical pins without the type keep unsupported reading. Quotation class, text, about, creator and actor live
in `works.yaml` with `schema:spokenByCharacter`, so labels stay in the eight works presentation files. Work-context is
`schema:about`, not episode `schema:isPartOf`. Credited creator and performing voice use association, not credit.

The ordinary overview includes admitted `schema:text` in the existing document composition; `Summary` still
hydrates only `schema:abstract`. Catalogue file and release-group pages keep viewer
`{ state, context, statementPropose }`; admitted quotation pages keep `{ kind }` plus correction `actions`.

Direct quotation routes carry Context; one-use receipts pin Context, caller generation and assertion across
`via` returns; corrections use exact Subject/Context permission and stay unavailable when Global-only
operation advice cannot serve the selected Context.

Subject exploration carries `context ?? frame.context` into the canonical quotation address. A malformed
Context or an observed Realm is explicitly unsupported at this entry and never becomes an implicit Global
reading. The entry retains one same-locale, same-Subject public origin only when the local return parser
accepts its route, its Context matches the observation when present, and the complete encoded address fits
2,048 characters and UTF-8 bytes; otherwise it labels exact return unsupported and offers a separately named
fresh general quotation visit. The entry carries no selected quotation or assertion.

The public `via` address remains a bounded path plus quote intent and a one-use marker whose public Context suffix is
only a recovery address, because the shared Subject return validator does not admit Context inside a nested quotation
address. A lost receipt restarts with a current read. Accept and adopt stay on their Context commands. A
hidden speaker stays omitted from statements and related,
matching ordinary subject disclosure, while `somevalue` remains the withheld unknown speaker.

The `/quotations` companion follows only relation targets whose released type extends `schema:Quotation`. A quote's
text comes from the first released `schema:text` or `schema:abstract` property on that type and one unambiguous
best-ranked statement. The reader keeps that statement ID, its exact language, permitted qualifiers and reference
hashes together. It never uses a relation label or a different text property as quotation text. A document value is
read through the existing exact authored-document operation and rendered with `DocumentBody`; statement spoilers use
the existing spoiler gate.

`schema:spokenByCharacter` supplies a speaker. `schema:creator` supplies a credited person and never a speaker.
`schema:isPartOf` and `schema:about` remain separate cited-work identities, as do recorded voice identities and the
quotation subject itself. Missing roles remain unknown or missing according to the released field; restricted,
withheld and unsupported values remain explicit. If quotation text configuration or the current subject's list
property is absent, the companion explains that reading is unavailable and links back to the ordinary subject facts.

Quote sources come only from references attached to the exact admitted text statement; item-level source
records do not imply textual attribution, and only a current release-admitted absolute HTTP(S) destination is linked.

The reader retains each native reference hash and its admitted parts on the same text statement. It does not copy
source prose or hydrate providers. A missing or withheld reference has a visible state and no destination link. A
selected quote or source observation is retired while the bounded read is refreshed; a stale relation or quote
address exposes no former attribution or source controls. Returning to the subject remains a stable, keyboard-visible
link, and selecting a quotation moves focus to its detail region.

### Quotation reading cost

Reading a quotation from a work uses one current Subject read, at most one relation page of 20 entries, one exact
selected-quotation Subject read, one exact Subject/Context `viewerActions` request for a signed-in caller, and at most
20 exact authored-body reads. Direct quotation routes use one Subject read, skip the relation page and separate
selected-quotation Subject read, and retain the same viewer-action and body ceilings. `ItemSchema` uses unbounded
string records for native labels and neither native Subject, relation nor viewer-action responses have aggregate
byte caps. Web therefore rejects each such JSON over 1 MiB, any displayed UTF-8 label over 1,024 bytes, and any
composed reading over 8 MiB. These post-response caps bound Web retention and rendering, not native database work.
`checkDocument` enforces the existing 2 MiB serialized document limit. The admitted evidence ceiling remains
`20 * (1 + 32 + 32 * (1 + 32)) = 21,780` entries. No database or native response-byte bound is claimed. Native
growth measures the selected quotation page, outbound relation reads, document bytes and retained UTF-8 size.
Qualifiers and reference parts come from that same selected subject response; they add no provider or
per-reference requests. Continuation replaces the visible 20-entry page. Focus revalidation repeats the same bounded
read and hides old source controls until it completes.

The Subject exploration entry builds one canonical local `/quotations` address and retains at most one admitted
same-locale, same-Subject origin whose Context matches the observation when present. The complete encoded address is
capped at 2,048 characters and UTF-8 bytes; opening the entry makes no producer request. An unsupported Realm,
malformed Context, rejected origin or over-budget address shows a local state instead of a selector-dropping link.
A separately named general visit carries no Context or quotation selection and starts only after an explicit link
activation.
