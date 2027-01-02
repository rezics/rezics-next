# Creation templates

A [template](../../../apps/web/src/templates/) gives a group a common starting point. For example, a Realm
can prepare a tier list of its cast and invite members to fill the tiers independently. A reader can also
start a personal reading journal from a document with questions and a choice of rating. Each use produces
ordinary [Blocks](../../../packages/document/README.md) for the Post editor. The Post owns the resulting text,
tables, Subject references and boards. Editing, reading and exporting a completed Post never require a
template lookup.

## Authoring and reuse

Open Templates from More, a Realm or the editor. Start from a document, a board, a copy or an imported
definition. A new draft can also start with tiers, three reactions, a ranking, a nine-cell grid,
an alignment matrix or a short review. The board presets include an optional Subject pool. Review the
copy before saving a Post as a template. The engine removes local uploads and account
mentions. A map or another unsupported block becomes fallback text. A saved template can still include private prose, names and Subject IDs. Review those before
publishing, sharing answers or copying a prompt.

A template has a stable ID and address at `/{locale}/templates/{id}`. A link with `?revision=N` asks for
that exact version. A reader whose selection was withdrawn can explicitly open the current publication.
An editor can select a historical version, use it as the basis for a new draft or publish it again. Copying
creates a new resource with its own revision history. A citation to its source appears only while that
reader can open the original selection. A citation deliberately inserted into a Post is ordinary linked
text and remains visible with the Post.

The gallery shows each template’s purpose, language, kind, selected revision and visibility. Open a title
to try that exact version. Saving it to the library is separate. Return to the same gallery selection,
including the current search and page. Visibility and owner checks can empty a gallery window after
the limit. Follow up to three such continuations in place, retaining the last address and the path
back to the previous visible page. If a version no longer opens, offer the current version explicitly.
An unavailable selection does not reveal the title or the reason for refusal.

Use a template from its page or at the current selection in the Post editor. Answer the required questions
to get a local preview. Starting from a template page opens the Global discussion composer. Answers stay
in the current tab for one navigation and expire on reader change or timeout. The address identifies only
the template and revision. Read that revision again before confirming insertion. Show the preview,
destination, link choice and a way to edit the answers. A successful insertion creates editable blocks
as one editor operation. Review and publish the resulting Post separately.

### When a version disappears

If the composer learns that the requested revision was withdrawn or the selection changed,
read the current version once. Show its title, visibility and questions only after an admitted
read. A lost response, access refusal or unavailable service stops for recovery. Pin the next read to the chosen revision. A second change between comparison and opening must
leave the writer able to recover their text.

The writer can start over or keep one earlier set of answers for reference in the open dialog.
Show only their supplied values as selectable text, including Subject IDs. Omit old prompts, keys and
implicit defaults. Open the replacement with its own defaults and leave the source link unchecked
when keeping a reference. Never apply answers to another revision, even if its field keys match.
Only values entered for the selected version participate in preview and insertion.

Warn before abandoning answers or a reference to leave, search or start over. If both versions have
answers, keep both available for copying before starting over. Discarding leaves existing Post text
intact. The reference ends on insertion, discard or reader change. No use updates the source.

**Cost.** A single withdrawn selection can strand a completed form. Comparing the current version
and opening the exact choice each take one detail read, independent of history length. Keeping a
reference adds one local pass over up to 32 answers within the existing input budget. It requires
no history scan, Subject resolution or extra write.

**Design evidence.** [Notion’s database templates](https://www.notion.com/help/database-templates)
produce editable pages and caution that a prefilled relation points every copy at the same target.
[WordPress patterns](https://developer.wordpress.org/themes/patterns/introduction-to-patterns/)
support independent copies. Its [synced pattern overrides](https://developer.wordpress.org/news/2024/06/an-introduction-to-overrides-in-synced-patterns/)
bind local content by name, and the [renderer](https://developer.wordpress.org/reference/functions/render_block_core_block/)
resolves the shared block and checks its publication when rendering. REZICS keeps the independent copy.
A reading journal can reuse the key `note` first for a personal memory and later for a passage to
read aloud. The writer must decide which words still fit. A live source dependency would also make a
completed Post depend on future template availability.

## Authority and versions

[Templates](../../../services/kernel/src/templates/) owns the catalogue, permissions, revisions and participation.
It has a [separate schema](../../../services/kernel/db/templates/schema.sql). The home and original creator are
fixed. The creator must remain active and unfenced. A personal template belongs to its creator. Realm
templates live at the Realm home. Current managers can edit them, including a private working copy.
Being the original creator confers no ongoing Realm rights.

| Library | What the reader can select                                                        |
| ------- | --------------------------------------------------------------------------------- |
| Public  | Current public revisions of personal templates                                    |
| Mine    | Latest personal revisions including drafts and retired entries                    |
| Saved   | Saved selections the reader can still open                                        |
| Realm   | Current Realm publications for members, latest revisions and history for managers |

Creation saves a private draft. Editing appends an immutable revision. Publishing selects an exact revision
and audience. A private selection withdraws distribution. Personal resources can be public or private.
Realm resources can be shared in the Realm or private to its managers. A restricted source can only be
forked within its own home. Copying a visible template into a Post is an intentional disclosure by the
author, who controls where the Post will appear.

The head's `version` guards concurrent administrative changes. The immutable `revision` selects content.
On a confirmed conflict, load the current head once for comparison. Keep the original draft and its fields.
An editor can explicitly append a draft after that observed head only while home, owner, audience and kind
still match, the template remains editable and the selected version is current. The command carries the
displayed head's version. A further conflict needs a new comparison. A changed home or audience requires
fresh review. Publication, retirement and restoration always need separate choices.
Saving and using a template leave that version untouched. Retirement hides the resource and stops reuse.
Restoration returns it to private management. Publication always needs a separate action. Readers never
receive a future draft number, title or history. Personal participation records store a saved flag and a
used flag. The use counter counts successful materializations, including ones the author later discards.
Unique participants and saves drive popularity. Recommendation gives saves double weight and adds the
publication week to favor recent work.

[Mixed search](../../../services/kernel/src/search/discovery-index.md#build-catch-up-and-publication) maintains
a separate template population. Only public, selected metadata enters the index. Search rechecks the
selected revision, active owner and configured kind at disclosure. Private drafts, Realm templates,
definitions and filled answers stay outside the index. After applying the Templates and Search schema
changes to an existing deployment, start the updated worker and follow the linked generation rebuild
procedure before expecting the new kind in global results. The native gallery reads current selections
directly.

## Agent and client interface

The [HTTP contract](../../../contracts/openapi.json) and generated client are the service boundary. Send a
bearer token with `template:read` for reader-specific state and also `template:write` for changes. Realm
access and linked Subjects use their native permissions. Keep one structured string `Idempotency-Key` for
each logical command, including retries. The service stores a command digest and selection. For a use
retry it checks current authority again and reproduces the same local IDs from the original transaction.
Filled content stays out of receipts and events.

| Request                          | Result                                                                                                                                  |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/templates/capabilities` | Mode, enabled kinds and definition JSON Schema. Use `?brief=1` to omit the schema.                                                      |
| `GET /v1/templates`              | Search by scope, Realm, text, language, kind, creator, tag or Subject. Pass the returned cursor with unchanged filters.                 |
| `GET /v1/templates/{id}`         | Definition, generated field schema and allowed version history. Use `revision` for an exact selection and `before` for earlier history. |
| `POST /v1/templates:preview`     | Validate a definition and get its field schema. Include `inputs` to materialize a preview without saving or counting a use.             |
| `POST /v1/templates`             | Create or edit a draft, publish a selection, retire, restore, save or use. A use returns an editable snapshot.                          |
| `GET /v1/templates/{id}/archive` | Manager export of a selected revision with metadata and original JSON. Defaults to latest.                                              |

For generation or revision, have the assistant return a definition matching the schema. For completion,
send just the field schema and request a JSON object of answers. Text, choice, one Subject and a pool of
Subjects are supported. The server and local engine check placement, field references, board capacity and
the complete document. Treat all model output and catalogue text as untrusted data. The Web tools let a
person inspect and apply JSON explicitly. They make no requests to an AI provider. An API client can also
create a private draft for human review.

## Independent evolution and retirement

The definition format, document version, resource revision, head version and export envelope are independent.
The [format and engine](../../../packages/document/src/templates.ts) are opt-in package exports. The document
reader never interprets fields. Version 1 admits a bounded Blocks document with up to 32 named fields.
A format change needs its own decoder, schema and explicit conversion to Blocks. When converting an existing
template, save a new revision and leave the published selection intact until review. Keep the old reader
available through the export window. Reject unknown formats for editing, rendering, indexing and use.
The manager archive path reads stored data without invoking a decoder. It excludes participation, answers,
account permissions and command receipts. Imported content must pass current validation and gets new
authority at its destination.

On existing installations, regenerate the website's [registered scopes](../../../apps/web/src/session/website-scopes.ts)
from the updated action catalogue and request the new read and write scopes. Existing sessions retain their
original grants until the user authorizes the updated request.

Configure the Kernel and worker consistently. Defaults are `REZICS_TEMPLATES=active` and
`REZICS_TEMPLATE_KINDS=board,document`.

1. To withdraw one kind, remove it from the comma-separated list. Public discovery, application and
   publication stop for that kind. Editors can still archive and retire their entries.
2. Set `REZICS_TEMPLATES=read-only` to stop commands while retaining reads and exports. Give authors an
   export window. For each managed ID, download the latest archive and request each earlier revision needed.
3. Set `REZICS_TEMPLATES=off` to hide entry points and refuse all resource access. Unknown modes fail closed.
   The capability endpoint remains available. Re-enabling the same installed engine restores access under
   current permissions. The visibility switches do not delete records.
4. For permanent removal, withdraw the search producer and rebuild discovery before removing its storage
   dependency. Remove the editor entry points, gallery and service registration after the export window.
   Retain the ordinary document and Subject board readers. Review archive retention separately before
   removing any stored revisions.

The [offline tool](../../../packages/document/scripts/template.ts) accepts JSON on standard input without a
running Kernel or credentials. Run it from the repository root. The `validate` and `fields` commands accept
a portable definition or an archive. For `fill`, pass an object with `definition` and `inputs`. The value
of `definition` may also be an archive. `prepare` takes an ordinary document. Failed commands exit nonzero.

```sh
bun packages/document/scripts/template.ts schema
bun packages/document/scripts/template.ts validate < template.json
bun packages/document/scripts/template.ts fields < template.json
bun packages/document/scripts/template.ts fill < answers.json
bun packages/document/scripts/template.ts prepare < document.json
```
