# Atlas publication

An Atlas has a stable ID and one home. A personal Atlas lives on its creator’s route.
A Realm Atlas lives on the Realm’s route. Its creator stays on record, and current Realm
managers control the work. A public Realm still requires current membership or management
to read its Atlas releases. A creator who leaves the Realm loses access unless they
retain independent management authority.

A sheet stores a Post ID, revision ID and map occurrence ID. These are untrusted locators.
The [Atlas format](../../../../packages/document/src/atlas.ts) carries navigation, time,
explicitly written text and links. It contains no Post snapshot, drawing, file or access
credential. To show a drawing, open the original Post revision with the current viewer’s
credentials and locate that exact map. If unavailable, withhold the drawing. A spoiler
hint only controls presentation. Personal exploration notes and visited markers stay
outside the publication.

## Editing and sharing

The [database](../../db/atlas/migrations/20261212190802_atlas_publications.sql) keeps the
administrative head, immutable revisions and first releases separately. `version` changes
on every administrative write. `revision` identifies one immutable draft or release.

| Command                  | Result                                                                                                             |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| `create`                 | A private Atlas at revision and version 1. Optional `source` pins an exact Atlas revision for a fork.              |
| `edit`                   | Append a revision and leave the selected publication unchanged.                                                    |
| `publish`                | Select an exact revision for `public` on personal work or `realm` on Realm work. Earlier releases stay readable.   |
| `publish` with `private` | Clear the publication and withdraw the entire release history. This never marks the supplied revision as released. |
| `retire`                 | Withdraw, exclude from reuse and block edits until restored.                                                       |
| `restore`                | Return to private management. Publication requires a separate command.                                             |

Republishing restores access to the previous releases under the home’s current audience.
Unreleased revisions between two releases remain private. Owners and managers can inspect
a retired Atlas, including its drafts. The original creator and the author of a displayed
revision must be active and unfenced. Readers also need an active, unfenced author for
the current release. These checks apply to cards, history, exact links, forks and source
citations. Access owns account lifecycle and erasure fences.

Personal forks stay personal. A Realm fork must stay in the same Realm. Creation checks
access to the exact source in the command transaction. The submitted draft becomes an
independent resource. Losing access to the original suppresses its citation while leaving
the copy intact. The original Post still governs each map.

## HTTP

Use `atlas:read` for account-specific results and both `atlas:read` and `atlas:write` for
commands. Realm work also needs native Realm read and management permissions for the
requested operation. Save checks metadata and event Subject IDs with the current Subject
reader, in batches of up to 100. Publication repeats the checks with anonymous access
for public distribution. Withdrawal and retirement remain available after a Subject
becomes inaccessible.

- `GET /v1/atlases` defaults to current personal public releases. `scope=mine` includes
  private and retired personal work. `scope=realm&realmId=…` gives members current Realm
  releases and managers the latest working revisions. Search with `q` or `subjectId`.
  Search and ordering use only the selected metadata. Return `next` as `cursor` with
  unchanged filters and viewer. The encrypted cursor also binds management status.
- `GET /v1/atlases/{id}` returns the latest draft for editors or the selected release
  for readers. Use `revision` to pin a revision. `published=1` always applies audience
  rules, even for the editor. If a requested revision is unavailable, the response is 404. A client can explicitly request the current publication separately. Reader history
  shows first release dates, while management shows revision creation dates. Pass
  `nextHistory` as the exclusive `before` bound for older entries.
- `POST /v1/atlases` accepts an [Atlas command](contract.ts) and a structured string
  `Idempotency-Key`. All changes after creation compare the submitted `version` against
  the current head. On 409, reload before making another decision. On uncertain delivery
  retry the original command with the original key. Current authority is checked before
  receipt lookup. Reusing a key for a different request in the same command scope returns 422. A successful transaction commits the head, revision or release, receipt and one
  `com.rezics.atlas.changed.v1` event together. The event contains only the Atlas ID.

Gallery and history read at most 21 candidate rows per page and return up to 20 entries.
A fence can shorten a page. Continue while a cursor is available. Gallery reads omit
the definition. Detail reads load one bounded definition and batch citations and account
checks on the current snapshot. The response is private and uncacheable.

[Personal lifecycle cases](../../test/atlas/lifecycle.test.ts) · [Realm authority cases](../../test/atlas/realm.test.ts)
