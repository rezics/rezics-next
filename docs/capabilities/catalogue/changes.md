# Changes, decisions and withdrawal

A saved proposal can already have a decision. Read the recorded change first, then check its current
candidate and the value selected by the relevant Context. Each answers a different question.

[Catalogue guide](README.md) · [Value explanations](sources.md#why-this-value) · [Cited corrections](corrections.md) · [Editorial Context](context.md)

## Recorded changes

Open **History** beside Details on a book overview to visit `/subjects/{id}/{slug}/changes`.
On an author profile, History follows the author. Open the book before looking for its edits.
To find a French description, look for **Summary · French** in the list or **Jump to a revision**.
A French name and an English summary on the same row describe two separate changes.
Jump moves focus among loaded records. A filter with no loaded matches looks further back automatically
within the five-page history window. Opening the list, filtering and **More revisions** each read at most
four pages, stopping at the first new match. Other revisions stay available when the filter clears.
Choose **More revisions** to look further back. A repeated address stops the search and offers a fresh start.
A failed continuation offers **Retry** in the same place and keeps the loaded rows.

This private, no-store, noindex companion page starts reads after browser session preparation. It follows
the native revisions list and its opaque continuations. An exact revision link reads its explanation
directly, without looking through earlier pages. An independent current public subject read supplies its identity, title and return address.

Public identity includes the current cover when the same Subject summary supplies one. Returning to the work
focuses History, reopening reading tools only when the original link was inside them. No decision, cursor
or candidate payload travels in the return address. Guest review and correction links start sign-in at the
exact revision. The next visit checks the reader and current permissions again.

The adoption filter sits above the revisions it affects. A single explanation follows its revision in reading
order and sits alongside it when space allows. Filtering out the selected revision hides its explanation. Clearing
the filter restores that selection without another request. A return from correction, Terms or candidate review
uses the saved revision and bounded history once, for the same Subject, reader and locale. Long windows
offer a jump to any loaded, matching revision at both ends. Jumping positions focus without making a read.
A continuation appends admitted revisions. An evicted window offers a fresh start. An exact permalink or a
link to the current decision revision opens separately so the original window stays in place. The handoff must match
the current operation and its exact operands. A missing return explains the lost context without granting access
to history or preselecting an assertion.

Choosing a revision clears any previous detail and asks the same session BFF for its safe explanation. A failed
detail read preserves the revision list and selection and offers an exact retry. Missing or concealed detail has
one neutral state. A current subject refusal clears the page. No historical value, source input or current value
is used to reconstruct withheld information. Only the producer's authorized summary may describe term fields and
data languages, a proposal, a Context decision or an adoption. A proposal, acceptance and current public selection
remain separate; the latest revision is never labelled as the current selection. Return to current reading uses
the ordinary public subject journey. This page offers no lifecycle command or historical snapshot comparison.

Explicit keyboard continuation or retry focuses a boundary for newly admitted unique revisions (including
zero and the actual next-page state); keyboard selection or explanation retry focuses its heading, while
failed reads focus their own retry or failure boundary. Pointer actions, initial reads and retired results
stay quiet. Focus movement, including away and back, pointer interaction, Tab or leaving the window cancels
the original handoff; a successful read never revives it.

Loading, no revisions, denied, invalid, changed, unavailable/retry and limited safe detail are distinct states.
The generated client binds the served revision-detail read through the private/no-store session BFF. Consumer
presentation examples do not establish native execution or visual acceptance. There is no guessed detail wire schema or
successful runtime fallback. Definition labels use the existing locale fallback, independently of data languages.

The revision producer supplies change identity and, for proposals and decisions, the current decision and
selection in that Context. It supplies no historical value body, edit rationale or text diff. Display current
public values separately for a disclosed Global property, using the public Sources rank, language, spoiler
and value rules. Exclude media and documents. A public value can identify the proposal only when the producer
also reports it selected and the exact statement, property, Subject and Global Context agree. Never infer
identity from equal text or position, borrow Global values for a different Context, or use a private candidate
lookup. A recorded selection describes its own revision even if the public field has since changed.

## Return to a cited proposal

Keep the revision link offered after submission. The receipt shows the review decision and links
to the revision that recorded it. Read the current selection below the decision. **View proposal**
opens the exact candidate under the current reader's permissions. Only a proposal awaiting a decision
invites review. Guests first sign in and return to the saved revision.

Each displayed public value has its own **Why this value** link to its [current evidence](sources.md#why-this-value)
when the statement can be addressed. A displayed value can identify the Global proposal
only when its original revision and definition release also match. If Global uses a different statement with the same text,
the evidence beside that value belongs to the other statement. The record does not reveal the original
value. A selection can remain visible in the decision record even when the public value is unavailable here.

The evidence opens in a separate tab and reads again for its visitor. A changed statement cannot
supply the old link's evidence. Share the public fact link only when the value reader offers it.
**Reload current values** rechecks the original revision and public Subject, even if the history list
has advanced past that revision.

An accepted proposal can remain unselected. To establish a loss of selection, compare a previous
confirmed selection of this same candidate in the same Context with its current reading. A missing
row in a bounded preview does not establish that change. Neither acceptance nor selection establishes
Search publication. [Check an agent receipt](../../../apps/web/public/agents/skills/rezics-subjects/SKILL.md#check-a-saved-proposal).

## Field and language hints

`GET /v1/subjects/{id}/revisions` may include `terms` on a text edit. Each entry pairs one field with
the data language tags recorded for that field. Rows and Jump show up to three languages per field,
followed by the remaining count. Choose the revision to read the complete authorized explanation.
The interface never infers data language from the book, its current text or the reader’s locale.

The [page producer](../../../services/kernel/src/semantic/candidate-read.ts) passes only the returned window
to the [same support check](../../../services/kernel/src/semantic/revision-terms.ts) as the exact read.
At most 100 distinct supporting revisions enter the page batch. A missing, withdrawn or over-budget
dependency leaves a generic text edit. Neither hints nor Jump fetch individual explanations. A newer
refusal of the selected revision removes its hint. A temporary explanation failure keeps that selection
and offers **Retry explanation**.

## Individual revision explanation

`GET /v1/subjects/{id}/revisions/{revision}` is implemented by `readRevisionDetail` in
`services/kernel/src/semantic/revision-detail.ts`; its closed HTTP schema is `RevisionDetailSchema` in
`services/kernel/src/semantic/http/subjects.ts`. The exact response has the following shape.

```ts
type Selection = { candidate: string; rank: 'normal' | 'preferred' };
type Reading = {
  decision: { head: number; verdict: 'accept' | 'reject' | 'abstain'; revision: number } | null;
  selected: boolean;
  rank: 'normal' | 'preferred' | 'deprecated' | null;
};
type RevisionDetail = {
  subject: string;
  revision: { revision: number; kind: string; release: string };
  change:
    | { kind: 'record' }
    | { kind: 'terms'; fields: { field: 'labels' | 'descriptions' | 'aliases'; languages: string[] }[] }
    | { kind: 'candidate'; candidate: string; property: string; context: string; reading: Reading }
    | {
        kind: 'decision';
        candidate: string;
        property: string;
        context: string;
        head: number;
        verdict: 'accept' | 'reject' | 'abstain';
        reading: Reading;
      }
    | {
        kind: 'adoption';
        property: string;
        context: string;
        head: number;
        mode: 'inherit' | 'replace' | 'suppress';
        selection: Selection[];
      };
};
```

UUID fields are `subject`, `candidate` and `context`. Revision and head numbers are positive integers; adoption
selection retains its native 32-entry bound. `record` is the minimal nonpersonal skeleton when existing revision
metadata has no single corresponding editorial record. No actor, token, write basis, payload, historical snapshot
or textual diff is returned. Actual immutable term revisions supply the tag
`{kind: 'terms', fields: TermChange[]}`, where `TermChange` is
`{field: 'labels' | 'descriptions' | 'aliases', languages: string[]}`. It is served from the native
revision, after checking its original Source support.

The read applies current Subject, Context, candidate, related-target and exact Source-tuple disclosure, including
terminal erasure. Unknown and currently concealed records return 404. Original and redirected related targets
must independently remain visible and authorized; preparation releases each checkout before foreign authority.
The final read checks current disclosure again. Responses use `Cache-Control: no-cache` and the existing Session.
`reading` uses actual current decision and selected slot rank in the record's Context (Global for proposals).
An adoption's selection describes that recorded adoption only. Revision order never proves current adoption.

### Return from a revision to an editable value

A selected terms revision opens the current Terms editor; a disclosed Global property opens the current
property editor with only the Subject and property, and return reloads the same number of visited history
pages through fresh signed cursors; unsupported contexts stay on Current reading.

Changes offers **Review current candidate** for candidate and decision revisions. For an adoption, choose one of
its recorded selected rows before opening that exact candidate. These actions perform a new exact current read in
the disclosed Context; they do not recreate historical candidate bodies, actors or selection state. Candidate
status comes from the current candidate read, while current selection comes from the current subject/Context read.
Returning restores the original subject and selected revision after rereading at most five loaded history pages.
The return address is held in memory and retired when the signed-in authority changes. A concealed, missing or
expired target stays unavailable and never falls back to cached detail.

### Read bounds and current selection

The existing revision, candidate, decision and adoption stores remain authoritative. Three Subject/revision
indexes locate the relevant record without enumerating history; candidate hydration and current selection retain
the native selection bounds. No second history or personal-payload store is introduced. The generated client now
binds this read in the existing Changes browser and selected-value explanation, through their private/no-store
session BFF. Runtime validation rejects mismatched identities, unknown tags, extra fields, nonpositive heads and
selection beyond 32. Candidate and decision readings describe the current native Context; adoption mode and selection
describe only the recorded adoption. The terms tag now uses the same mounted native detail response. The browser
keeps each field with its own language list and uses translated field labels and language names. Its closed parser
retains the native three-field bound; Changes and Why this value share the adapter and explanation. A terms change
cannot be presented as the origin of a selected scalar statement.

### Check withdrawal and restoration authority

A contributor can withdraw the identified assertion and review it in [personal Trash](../accounts/deletion.md).
Clear and expiry end personal recovery. The communal Subject, selections, attribution and revision history
continue to follow their own editorial and disclosure rules. A staff return changes recovery access only.

Withdrawal and restoration use the generated candidate `delete` and `$restoreDeleted.post` methods. Their closed
`{subject, candidate, deleted}` result must match both requested UUIDs and the requested deletion state before
success and a current read. Current availability comes only from that read; an absent bounded candidate row proves
neither deletion nor ownership, grants or a restore deadline. The shared result panel first reads the exact
`GET /v1/subjects/:id/candidates/:candidate/lifecycle` metadata under the original viewer and candidate lifetime.
It offers fresh operations only from current native allowed operations; action dependency failure keeps read retry
available. Unknown command delivery retains its immutable operation, identity and key independently of fresh
availability. Native 409 conflict is not treated as proof of retention expiry. Withdrawal confirmation explains that accepted
revisions and independent Context decisions remain; current selection is read separately.

Exact contribution availability returns identity, lifecycle and separately bounded Global selection;
failed action hydration remains unavailable and suppresses fresh mutations. Selection uses only current adoption
metadata or exact compact assertion metadata, never a deleted statement payload.

The [Changes](../../../apps/web/src/stories/catalogue/changes-and-corrections/catalogue-changes.stories.tsx)
and [value explanation](../../../apps/web/src/stories/catalogue/files-and-evidence/value-explanation.stories.tsx)
examples cover continuation, limited disclosure, candidate inspection, loading, empty results,
refusal, conflicts, concealment and retry of the list or selected detail.

## Withdrawing a just-submitted contribution

After an ordinary field correction succeeds, its exact returned candidate offers **Withdraw contribution** beside
the existing comparison and subject link. The confirmation addresses that contribution alone. It calls the declared
native `DELETE /v1/subjects/{id}/candidates/{candidate}` through the session BFF; original write-revision authorship
and current `statement:delete` authority remain native decisions. Source provenance, subject creation, adoption and
target identity never establish ownership. An unserved lifecycle route remains unavailable, with no local tombstone.
The subject candidate reader offers the same withdrawal and restore for the exact reviewed candidate; native author
evidence remains the only ownership basis.

A confirmed deletion clears the correction draft, private comparison and cached subject/candidate payloads. The BFF
rereads the current subject and candidate slot in parallel and returns only availability, without the removed text or
author profile. The subject keeps its identity. **Restore contribution** requires another confirmation and a new
native `POST …/{candidate}:restoreDeleted`, checking current native author authority and Global `statement:propose`.
It does not change acceptance or adoption, undo moderation/source fences or restore terminal consent/account state.
An actual restore 409 ends restoration in this flow. Missing or concealed reads share the unavailable state.

Explicit refresh replaces prior action assumptions: confirmed availability offers withdrawal, a visible tombstone
offers restoration, and an unconfirmed reading offers refresh alone; only a confirmed restore command reports
restoration.

Keyboard contribution confirmation or exact retry hands lost focus to its current confirmed effect or
refusal after clearing settles; an unchanged surviving retry keeps focus, and moved focus or retired holders stay
quiet. Confirmed effects remain confirmed if clearing throws; availability reads never announce restoration.

Contribution withdrawal and restoration share their enclosing editor's departure decision: only a sent unresolved
command protects route/search departure and browser unload; Stay keeps exact retry recovery without sending, and
Leave retires local recovery and late callbacks without cancelling native work. Confirmed effects or refusals release
that command before any clearing callback; reads and dismissed confirmations remain clean.

Uncertain retries keep the exact operation, subject/candidate, consistency token and idempotency key. The original
server thirty-day window applies; the interface creates no local deadline. Until the producer publishes a deadline
DTO, it displays no invented date or countdown. The temporary typed port uses the generated client's existing runtime
transport and must bind to generated lifecycle declarations when published. Page stories are declared-interface
examples, not native acceptance or visual-review evidence.
