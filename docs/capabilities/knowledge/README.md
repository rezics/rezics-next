# Knowledge workspaces

A reader researching a Character can keep a private outline, cite a public work and publish one
analysis. Someone else can reuse the citation without gaining access to the outline. The Character
keeps its own identity throughout.

Content coordinates the [area](../../areas/knowledge-workspaces.md) with Semantic, Accounts, Web, Search
and Performance. This page sets the intended experience and priorities. The [acceptance record](knowledge-workspaces-acceptance.md)
explains what evidence each outcome needs. Check [release scope](../../products/scope.md) for availability.

- [Which object does the writer own?](objects.md)
- [What survives a reference, a copy or an export?](references.md)
- [Who can read a document after a share or withdrawal?](access.md)
- [How do edits, history and pagination fit together?](outline.md)

## Product decision

People organize private work around shared subjects, reuse precisely identified knowledge, and deliberately publish
selected work back into the public knowledge network. The public subject keeps independent identity across
authors, notebooks, communities and presentations; a private notebook is one consumer.

A writer can start in Notes with a single private line. Saving a [memo](objects.md#private-memos)
requires only the text. Reopen it by capture time, edit it or link it to a book later.

The notebook journey starts on a Character. Create an owned notebook with Inspiration, Character
arc and Scene notes; nest/reorder, reference public material and publish one analysis while other notes/drafts stay
private. An anonymous reader discovers it from the subject and reuses an exact citation; its author sees public and
own material in one visit.

The mathematical learning journey guides the reusable model: a problem refers to particular theorem statements and
definitions, with explanations of how they are used. References let a reader open prerequisites without copying an
entire knowledge base. A link is an authored claim of use, not machine verification of a proof. Mathematical notation
and specialist vocabulary have a later release gate; the structural journey must already work with ordinary text.

New domains configure shared capabilities. Add behavior only for a concrete missing outcome.

## Writer and reader experience

Give the document the main reading and writing area. Show a bounded list of documents when
the writer opens navigation. Keep history and publishing actions with the current document.
Put routine identifiers in labelled details. Show the exact target and any uncertainty beside
a destructive action. A public reader can return to the private editor in the same session
without adding private parameters or notebook ancestry to the public URL.

On a readable subject, the signed-in user can see public contributions and their authorized personal material in the
same page. A private area is labelled Only you; public contributions identify their author and publication state.
Creating a document defaults to private. Templates supply editable starting titles and structure; Inspiration,
Character arc and Scene are templates, not privileged database fields or new backend branches. An owner continues an
existing notebook from the private creation visit: explicit inventory selection retains the native notebook row, one
Open/More/Retry reads one replacing outline page at root or a chosen parent, and at most 32 visited breadcrumbs are
kept without reconstructing ancestry. Creation sends the observed structure revision and an explicit parent placement.
Move and reorder use the existing Content commands through the owned notebook organization consumer below.
Typed readers and React components use distinct basenames for unique compiled JavaScript output.

The subject API may compose both areas in one bounded viewer-aware response. This design requires no separate URL,
service or HTTP request for private content. The response identifies the audience and independent continuation of
each collection of results. Anonymous/public-only evaluation reads no private population. A personalized response
uses private, no-store caching; a public cache can receive only an explicitly anonymous projection. Viewer, source,
query and lifecycle changes retire affected results and cursors. A page that is also a public destination still
uses the public projection for SEO, metadata, share previews and anonymous exports, even for its author.

The author can open, rename, nest and reorder documents with keyboard or pointer controls; breadcrumbs and the
outline load lazily. A child shows its own publication state. Publishing a parent does not change a child's state.
A public document can exist under a private notebook or private parent: its public visit starts at that document,
with no private ancestor breadcrumb, sibling name, hidden-child count, positional gap or notebook identifier.

Publication shows the exact saved revision with anonymous disclosure before the author confirms. The owner-only
preview projects the title, body, licence, Subject associations, managed references, and public copy provenance.
Media already available from a public source keep that source. An eligible image claimed by the selected revision
can render through its exact owner-authorized source before publication. The preview creates no public selection,
media retention, or discovery event. Confirmation requires the preview digest, rechecks the current projection,
and compares the saved head, public pointer, and lifecycle generation before writing. A stale preview requires
refresh and preserves the draft. Publishing one document never recursively walks or publishes the private tree.
Public navigation is an explicit list of already-published targets in that document, not a filtered serialization of
its private primary tree. Each target is independently checked when read.
A [public notebook](public-notebooks.md) links two to four published notes in a chosen
reading order. Sharing the link changes no publication or private placement.

Later private edits leave the selected public revision unchanged. Update publication selects a new exact revision.
Withdraw removes public access immediately at the authoritative source; derived discovery may catch up later but
must never serve the withdrawn body. The owner retains drafts unless they delete them. Direct URLs remain stable.
Previously published revisions are citeable only while the document and that revision remain publicly available;
never expose an intermediate private revision by guessing its ID or incrementing a revision number.

Keep an indexed record of exactly which revisions were publicly selected in the document's current publication
generation. Updating publication preserves older selections in that generation for citations. Withdrawal advances
the generation and closes all old selections. Republishing authorizes only the explicitly selected revision in the
new generation. A revision reference can resolve again after reselection if its digest and any cited block
still match. A citation that names the earlier publication stays closed, including inside a
[public notebook](public-notebooks.md#check-a-correction). Trash and restore
clear selections by the same generation mechanism. This state is separate from private working revision numbers.

Decision: exact availability maps each document, lifecycle generation and revision to its immutable publication record; migration seeds only live pointers, publication updates append within a generation, and withdrawal advances the generation atomically.

Two authors may publish different analyses of the same character. They coexist with provenance; neither overwrites
the catalogue's selected facts. Public contributions may enter the ordinary Semantic editorial workflow; publication adopts no catalogue truth.

## Subject associations

A document revision records the Subject IDs the writer associates with its content. The editor selects those Subjects
through catalogue search. Creation includes the notebook's anchor plus the writer's selections. Revision and restore
capture the exact draft selection with the body and references. This association can identify any readable Subject,
including a work, person or place. The notebook anchor and typed body references have their own lifecycle. The private document sidebar can filter the
current outline branch by one applied Subject. The authorized outline reads at most 128 candidate placements and a
lookahead, then checks the selected current heads in one batch. The cursor binds the filter, notebook, parent and
outline revision. A sparse result retains its native continuation.

In **Browse documents**, the last branch the writer expanded, continued or retried is the current
branch. Collapsing a branch selects the level that contains it. Applying, changing or clearing a Subject
starts at the first page of that level and keeps its visited path. An untagged parent can contain a
matching child at position 129. **More** checks the next window under that parent even if the first
window was empty. **Notebook root** returns to the top level. Filtering loaded titles remains local
to the revealed rows.

On the Subject, **Linked pages** lists the current saved pages with that association
across all notebooks the reader owns. Opening a page goes to its original notebook.
The private list follows [current head links](objects.md#private-pages-on-a-subject)
independently of publication, outline order and general Search.

Knowledge owns each association through its document revision. Public discovery receives one association per
distinct Subject in the notebook anchor and the explicitly published revision’s selections. A mention in the
body or a later private edit adds no association. Each result names the Subject being visited, so the exact
publication can return there. Replacement and withdrawal retire the previous associations at disclosure even
before the next delivery. All selected Subjects must remain publicly readable. A catalogue classification remains
a separately adopted Semantic statement, with the range of the specific released property.
[Subject applications](../library/collections.md#subject-applications) covers Collection members.

## Search, discovery and public value

At launch the subject visit composes its ordinary public facts, a bounded page of published contributions and a
bounded page of the current owner's attached documents. Direct document URLs, notebook outline, recent documents
and normalized-title prefix lookup give complete, indexed ways to navigate owned work. Prefix lookup's scope and
matching are stated in the UI. [Find text](outline.md#find-text-in-saved-pages) scans saved page
bodies in one owned notebook. It shows an excerpt per matching document with explicit continuation.

Public association rows contain only explicitly selected public data. They are derived from Content publication
events and route to the authoritative source. Public reads order by publication association time plus stable ID,
not by hidden draft edits, hidden reference counts or private popularity. They expose no total count. Every candidate
is rechecked against current source publication, selected revision, ancestor lifecycle, target disclosure, moderation
and the account-retention policy before serialization. Unsupported or unavailable source evidence is unavailable,
not an empty successful result.

Publication acknowledgements establish source state, not immediate discovery in every inverse index. Return the
direct public URL as soon as that source can be read; the interface can separately show discovery being prepared.
There is no distributed transaction covering all referenced Subjects. Native durable effects provide idempotent
addition and removal. A delayed add from an old publication generation cannot resurrect a withdrawn association.

The [filtered-list contract](../search/filtered-lists.md) owns useful pages, preparation and complete observations. Do not add
arbitrary negative predicates, target-derived sorting or exact counts to this bounded publication-time listing.
If stale candidates exhaust the foreground budget, retain preparation over a fixed indexed association observation;
resume from its cursor and produce a useful page or proved exhaustion. Source eligibility is rechecked at disclosure.
This observation proves coverage only for that subject's published association index, not all documents everywhere.
Private attachments never enter that observation. Convergence is required for finite input under quiescent sources;
continuous mutation may require restart and must be represented honestly.

Public document search, notebook full-text search, semantic search, cross-notebook views and arbitrary filters belong
to later stages and use Search's existing compiler/index authorities. The existing general Search exposure gate is
not silently opened by releasing these direct document and subject-attachment capabilities.

## Launch operation bounds

These design limits remain here until native owners adopt them. They require measurement; Performance may propose
revisions here, but an arbitrary lower cap must not remove accepted scenarios.

| Dimension                         | Launch bound                                                                                                                          |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Canonical body                    | Existing Content maximum, 2 MiB per document revision                                                                                 |
| Primary containment depth         | 32 placements below notebook root                                                                                                     |
| Ordinary list page                | 50 items plus one lookahead                                                                                                           |
| References in one revision        | 64 distinct managed references, including at most 16 about-Subject associations                                                       |
| Reference resolution per response | 64 distinct targets; nested target expansion is zero                                                                                  |
| Body loading                      | One working/read body; explicit saved-revision comparison reads two; referenced previews load separately, at most 8 excerpts of 4 KiB |
| Public subject contributions      | 20 results; at most 128 examined association candidates per foreground step                                                           |
| Structure mutation                | One source/destination placement pair; at most two depth-32 ancestor paths                                                            |
| Cleanup/preparation               | At most 100 local rows or 128 publication candidates per retained step, respectively                                                  |

Local pages seek full route/owner/parent or Subject keys: O(log N+P) plus native checks. Saves validate O(B+R)
body/reference work; retained steps bound rows by W, not total job size. The shared [outline cost](outline.md#cost-storage-choice-and-retention)
includes versioned indexes, summaries and repair; no subtree scan is permitted. Cross-home references use at most
R full-key probes grouped per database, not one imaginary local join. Charge bytes, validation, media claims, Access,
history, events and cleanup.

Current lifecycle adds up to H ancestor points per document: 50H for a 50-row list, 128H (4,096) for public candidates,
and RH for references before deduplication. Metadata loads no bodies. Measure these ceilings; if too slow, adopt an
owner-maintained lifecycle index with proved invalidation or retained preparation, never cached ancestor permission.
Required indexes: `(route,notebook,parent,order,placement)`, child height maximum, routed document/revision keys,
owner/original-Subject/notebook/document attachments, normalized-title prefix, recent documents, revision references
and public associations. Maintain indexes/erasure locators with each writer. Owner attachments commit in the same
account-home transaction and still check source lifecycle. Later cross-home discovery needs a derived-source
currentness contract. Aggregates and dependent output updates pay for their input/fanout under
[architecture's bounded-work rule](../../architecture/scale.md); jobs relocate that cost rather than remove it.

### Check a linked folder

The [folder import](../../products/personal/knowledge.md#bring-a-markdown-folder-into-a-notebook)
checks the transfer record against one unshared notebook. A receipt for the first of 10,241 siblings
needs the first outline page and the current private head. Require both document and placement under
the expected parent. Stop reading that parent when every receipted placement is located, unless a
missing receipt still needs a full search. A matching title alone cannot identify an earlier save.
Require one matching fingerprint and literal source across the entire branch. A second match or an
incomplete read cannot authorize reuse.

Each step checks metadata and root, then reads at most 512 outline pages of 20 entries and probes
at most 128 candidates without receipts. Check each recorded address once and consult lifecycle on
a missing head. **Continue checking** resumes at the next entry, even inside a page. Keep one page,
bounded cursor history and evidence per claim in the open dialog. An interrupted read retries at the
same position. On continuation recheck the viewer, sharing and structure. Revalidate earlier matches
before showing them. The [batch review](../../../apps/web/src/knowledge/folder-recovery.ts) rereads the
verified targets and ancestors needed for up to 32 creations. Comparing a changed file checks the
supplying page for each level again. Checking an edited page and opening it each add one private
read of the exact recorded revision to that path check. The read takes its IDs and digest from
the record. File paths and local text stay on the device. No cursor or saved text goes into
the transfer record.

For a stable notebook, each relevant parent needs at most one forward scan per check. Total work
grows with the entries read, candidate body bytes and bounded record size. The
[source and transfer limits](../../research/product-visits/vaultreturn.md#cost-and-limits) still apply.

## Release priorities

| Stage                              | Required outcomes                                                                                                                                                                                                                                                                                                                                                                                |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| First public release               | Private notebooks; nested/reordered documents; public Subject attachments; same-page public/private composition; exact/live references; text-based problem/definition/theorem reuse; one-document copy/export; explicit revision publication/update/withdrawal; subject public contribution discovery; history/conflict recovery; deletion/erasure/moderation; accessibility and growth evidence |
| Next version: structured knowledge | Notebook-local schema definitions and records; typed fields; table/list/board views; indexed filters and grouping; safe inline/display math; mathematical profiles; owner full-text search; reference-place navigation and richer backlink views                                                                                                                                                 |
| Following version: shared work     | Pilot acceptance for explicit collaborators and Realm-backed access; Realm-owned notebook routing; incremental edits and realtime/offline collaboration; reusable synced content; multi-document publication manifests; import and bulk transfer                                                                                                                                                 |
| Later, evidence-driven             | Restricted formulas and rollups with bounded plans; dependency-driven recomputation; learner paths; formal proof adapters; semantic/AI-assisted linking; large-scale cross-workspace search                                                                                                                                                                                                      |

First release may use source text or code blocks for mathematical expressions. They must survive round-trip and
export losslessly, and the UI must describe them as source text. Rich math rendering is not simulated by losing
LaTeX, silently interpreting dollar signs, or pretending an opaque component is an implemented math editor.

Local schemas in the next version use notebook-scoped stable field IDs and immutable schema revisions. Cross-notebook reuse selects an explicit schema reference or creates an independently identified copy; it never merges namespaces by matching labels. User labels
are not field identity. Missing, explicit null and unknown remain distinct. Type changes need declared conversion,
retained old interpretation and bounded migration. Definition validation and filter meaning are shared; publication
of a private schema into public vocabulary is separate and explicit. Current Context relation extensions are
insufficient for this capability; extending their unrelated format by optional fields is not the design.

Computed fields are deferred independently of typed fields. A future formula language must state finite operations,
dependency tracking, cycles, null/unknown/error semantics, numeric precision/units, query materialization, update
fanout and disclosure behavior. A formula result cannot launder an unreadable input into a visible aggregate.

## Research adoption

The independent [model](../../research/reading-and-writing/references.md) and
[product](../../research/reading-and-writing/sharing.md) investigations support separately owned authored documents,
explicit publication, exact references, viewer-aware composition and bounded navigation. Adopt the writer/public-reuse
loop; database, collaboration and computation parity remain deferred. Cross-domain APIs use existing module contracts
and composition roots, without a separate graph database, permissions engine, workspace CRDT, recursive publication
or private search inputs. Their native proof gaps remain implementation work.

Decision: ordered structure uses generation/as-of indexes, stable handles, rank/select and split/join behind a
row-per-node temporal port, with distinct Book and Knowledge adapters. Book exact-source consent and staged
activation-currentness stay in the [Book publication contract](../../../services/kernel/src/content/hosted-chapters.md#book-publication-contract).
