# Native Realm subject page acceptance

Use the [composed cases](realm-context-user-cases.test.ts) when changing which facts a reader can see
through a Realm. A [page request](../../src/presentation/http/pages.ts) carries the Subject and optional
Realm. The server selects the Context. A successful response must describe the same reading in its
metadata, Subject, links and session.

The suite has **21 cases**. Thirteen check the result for a given state. Eight change authority while a
request is running. The [catalogue contract](../../../../docs/capabilities/catalogue/context.md#realm-context)
owns the public response and the distinction between a reading and other Realm populations.

## Fixture and authority

The [Semantic driver](../semantic/outcome-driver.ts) composes one Kernel with native Auth, grants,
Access, profiles, publication and link reads. Use issued bearers, including the suspended account's
original bearer. The fixture increases the new-account write allowance for setup. Read limits, the
request deadline and access decisions stay in force.

The shared graph makes a mixed response visible. The Global Book has a URL, language, author and
an edition linked by `schema:exampleOfWork`. Both editorial Contexts replace the URL.

- **A** inherits language and suppresses the author and edition relation. Expect A’s URL and no edition.
  Only its current URL and language have scalar decisions. Check replacement and inheritance respectively.
  The Global control has no local decisions.
- **B** inherits the Global author and edition. Check the standalone B links using the session from
  the edition read. A switch to B must change both the URL and the visible edition.
- The publisher's pen name links to an account agent through a private candidate. Compare the
  publisher and reader with an anonymous read to detect disclosure through either facts or related IDs.

### Trace a published page

In the activated profile, the header, statements and sources share one Subject result. Two edition
lists share one links result. `embedded()` therefore expects **two entries** in `reads`. The
[page application](../../src/presentation/page-application.ts) still dispatches **three requests**
for these leaves. It probes the Subject, reads links and reads the Subject again for the closing check.
Compare each result with the standalone controls. Keep the final check independent of probe reuse.

All three requests carry Context A and the reader’s bearer. Forward the incoming session on the first
request, then preserve each observed partition through later requests and the final response. An epoch
cannot decrease. Within an epoch the position cannot decrease. Strip cookies and forwarded addresses.
Check the same reader at every Access observation, at least two Realm decisions, the selected Context
decision and one shared deadline. Return the active profile digest and `private, no-store`. Keep
internal binding evidence and lifecycle versions out of the response.

The withdrawal case first claims a Realm address. Verify its presence on the selected page and its
absence, together with the title and Realm identity, after withdrawal.

## Outcomes for a stable selection

| Cases | Exercise                                                                                                            | Required observation                                                                                                                                                                                                      |
| ----: | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|     1 | Published Book in A                                                                                                 | Return 200 with A's ID and the actual Realm ID and title. Match both native reads and the dispatch trace above.                                                                                                           |
|     1 | Public social-only Realm with no Context                                                                            | Return 404 without Context or reads. A plain Global request still succeeds.                                                                                                                                               |
|     3 | Configured readable Realm with no publication, a withdrawal or a rejection                                          | Authorize Global independently. Return only Global metadata and facts. Omit Realm identity, local facts and workflow state. Repeat with a reader lacking Subject token scope whose native public read succeeds.           |
|     1 | Unknown Realm, protected Realm denied to a visitor or outsider, or current ban despite a direct grant               | Return the same concealed 404 after removing request-specific fields.                                                                                                                                                     |
|     2 | Delete the selected Context, hide a Subject, or keep a readable Realm and publication pointing to a deleted Context | [Context deletion](../../src/semantic/http/contexts.ts) must succeed before checking 404. A readable Global Book and an intact publication cannot revive that Context. A hidden Subject stays concealed even on fallback. |
|     1 | Take down a Subject or hide a URL candidate                                                                         | The taken-down Subject returns 404. A readable Subject still returns 200 without the hidden candidate ID or value.                                                                                                        |
|     1 | Pen name requested by publisher and reader                                                                          | The aggregate matches public Global facts and related records. Exclude the private candidate and related ID. A later authorized standalone publisher read still sees the candidate.                                       |
|     1 | Ordinary Global and agent targets                                                                                   | A plain Subject keeps its response shape without top-level Context. A Realm selector leaves a Person’s Global result or account agent’s 308 and location unchanged.                                                       |
|     1 | Invalid selector or raw Context                                                                                     | Reject malformed Realm IDs, wrong or mixed target families, unsupported views and Context overrides with 400. A valid Realm overview succeeds.                                                                            |
|     1 | Suspended account                                                                                                   | Both native Subject and page reads return 401 `invalid_credentials` with the standard Bearer `invalid_token` challenge.                                                                                                   |

## During-read authority schedules

The fixture delegates to native Access before pausing a decision. For a late change it lets the
Subject probe return so links can start. It records the real response **before** holding links on
their way back to the page. An otherwise valid response that finishes without reaching the required
pause fails the schedule.

Make each concurrent write outside page capture. Realm edits use the same Kernel and publisher
bearer with the current Realm head in `If-Match`. Publication changes use the publication head.
Always release the barrier and drain the pending request, including after a failed setup assertion.

| Cases | Pause and change                                                                                                     | Pending result and control                                                                                                                                                                                             |
| ----: | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|     1 | After the first delegated `realm:read`, switch A to B and change the title.                                          | Permit a coherent B result or a retryable conflict. Reject any A success. A fresh visit must return B’s title, URL and inherited edition.                                                                              |
|     1 | At that first decision, ban the reader without removing the direct grant.                                            | Realm, publication and pending page all conceal with 404. The publisher still sees the same Realm head and Context.                                                                                                    |
|     2 | Hold completed A links. Withdraw or reject the publication in separate cases.                                        | The publication read becomes 404 while the Realm head and Context stay fixed. The pending page must return the retryable conflict. Only the fresh page returns independently checked Global facts, links and metadata. |
|     1 | Hold completed A links. Ban the reader with the grant, Realm head and Context unchanged.                             | Match the banned reader's current 404. Exclude A, Realm identity and the private ban reason.                                                                                                                           |
|     1 | After links, pause the first Realm decision in the closing check. Rename the Realm.                                  | Conflict despite unchanged Context and publication. Verify the publication ID and fresh title.                                                                                                                         |
|     1 | Hold completed A links. Remove and restore the Realm, reading each current lifecycle version and supplying its head. | Conflict even if revision, Context and publication match again. Verify the same publication ID and a healthy fresh reading.                                                                                            |
|     1 | With an empty publication slot, pause the closing Realm decision after links and ban the reader.                     | Conceal the pending Global fallback with the same 404 as a current Realm read. Omit Context, reads and evidence.                                                                                                       |

For the three `lateAuthority()` cases, prove both A responses already succeeded with the reader’s
bearer and nonempty native session components. Compare their bodies with standalone A before writing.
This distinguishes a rejected stale response from a failed initial read.

### Diagnose a conflict or denial

- [Community](../../src/community/publication.ts) checks a Realm before classifying the exact publication
  slot. A concealed observation requires 404. Only a verified current empty slot permits Global selection.
- [Presentation](../../src/presentation/selected-page.ts) checks the selected Context through
  [Semantic](../../src/semantic/context.ts) and compares Realm, Subject, Context, revision, lifecycle
  version and publication across opening and closing reads. A changed binding can invalidate the page
  even when the Subject and links are unchanged.
- `changedSelection()` requires 503 `dependency_unavailable`, `retryable: true` and `Retry-After: 1`.
  Discard the document, Subject, Context, reads, result and obsolete identity. A ban calls for
  concealment even when Global is independently readable.

## What these cases establish

The [read dispatcher](../../src/presentation/reads.ts) uses the
[public statement audience](../../src/semantic/statement-disclosure.ts) for aggregate hydration.
The caller still supplies authority. Check [aggregate disclosure](aggregate-authority-user-cases.test.ts)
separately when changing that boundary.

Keep the [16-read and 128-slot limits](../../../../packages/composition/src/reads.ts), four dispatch
workers and original deadline. Reserve the closing Subject read. Include opening and closing Realm,
publication and Context checks when measuring cost. The trace above counts Subject and links requests
only. It cannot establish total database work, growth at scale, deployment status or acceptance of
[other populations](../../../../docs/capabilities/catalogue/context.md#native-acceptance-and-ownership) such as
ratings, reviews, discussions and Library lists.
