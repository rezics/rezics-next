# Agents

[Kernel Semantic](../README.md)

Distinguish the account-derived Subject, the verified catalogue agent and the credited name on a work.

## Account agents

Each account has one primary graph agent. `accountAgentId(account)` derives a stable v8 subject id from the account id and puts it in the account's route. `ensureAccountAgent(pool, ...)` runs in that partition as platform work, creates a person, organization or software application, and synchronizes the single display-name label. Missing language is stored as `und`. Birth uses the native unlabeled-node writer followed by that same label projection, rather than the authored catalogue writer. The label is replaced in place without history; `name: null` erases it, including any prior label values. A first ensure with `name: null` creates an unlabeled node. No revision or event payload retains the name. A later ensure with a name restores the label. Changes emit the ordinary subject identity revision event so search drops the old name. Once verification redirects the derived id, ensure returns the linked catalogue subject without editing it, including for `name: null`: the survivor's labels are catalogue facts.

The [Account receiver](../../access/accounts-contract.md#account-graph-agents) and deployment repair pass
only a key and observed version. Main writes as maintenance. Its [Source commit](../account-agent-commit.sql)
retains the lifecycle position and slot. The deferred guard checks the original account event, delivery and
checkpoint, deterministic agent ID, current revision, subject role and new outbox in the same home.
This path accepts neither an actor basis nor a receipt. The combined producer retains its normal
`semantic-account-agent` write basis. An unmerged, reciprocal actor node may change between Person and
SoftwareApplication under this projection. Both label and type changes emit identity revisions.

One `semantic.account_agent_subject` row is the back link: it follows the visible subject into that subject's partition and maps the subject to its account. Unique account and derived-agent keys enforce one link per account and one account per catalogue subject. Subject reads expose `account: { id } | null`. A label edit through the ordinary identity writer is refused for an unverified account node. Statement creation and proposal resolve target types and account-agent ownership in the same batched read; only the owning account or platform work can state facts about or pointing to an unverified node. The primary target of a `sourceOrConsent` property is the exception: a reference permits a public assertion pointing at the node, and an unsourced assertion requires that target account. Account-authored statements use the account agent as their source.

`verifyAccountAgent(pool, { account, catalogue, receipt })` is platform work. It requires a visible unlinked catalogue subject of the same kind: a person node must merge into `schema:Person`, an organization node into `schema:Organization`. Software nodes and kind mismatches receive `AccountAgentVerificationError` without changes. Verification keeps the catalogue id as the survivor, records the receipt on the merge revision, moves the back link, and emits the existing merge events through the durable epoch job specified under [Identity](identity.md). Successful return waits for publication; these effects alone are not completion. Access derives the subject from its verification record or otherwise from `accountAgentId(account)`; search follows merge events. Each subsequently projected inbound link row, including its Context and filter identity, is recorded in `semantic.account_agent_moved_link` for exact future reversal paging.

`unverifyAccountAgent(pool, { account, receipt })` is platform work for account revocation. It records the revocation receipt on a new merge revision, removes the catalogue back link and account-node redirect, unregisters the node as a member of the catalogue survivor, and restores the account node's own statements and only the inbound links recorded by that verification, in pages. Statements the account made on the catalogue subject while verified stay there with the account as their source. It emits the existing `SUBJECT_REVISED` event at the returned revision with kind `merge`, plus the ordinary change event when needed. Each subsequently projected inbound link row, including its Context and filter identity, is recorded in `semantic.account_agent_moved_link` for exact future reversal paging. A later verification is allowed. Ordinary merges refuse account nodes and linked catalogue subjects. Reversal uses the same durable epoch job and waits for its publication before successful return.

## Pen names and collective names

A writer can choose an independent byline on their first original book. The
[Access claim](../../access/agent-verification-contract.md#secondary-relationships) and fresh
Person share one native home. The Semantic producer in [account-agents.ts](../account-agents.ts)
uses an exact new ID, the active definitions and a single public label. It installs the Subject's
own identity mapping and page without inserting an account backlink, public creator credit or
an ordinary catalogue edit grant. Reviewed names remain on their existing IDs. A hidden,
redirected or incompatible Subject requires another choice before new publication.

Management and a public declaration of the relationship have separate lifecycles. A claim
never proposes a catalogue statement. A statement never delegates control of a byline.

A pen name or collective name is a separate person or organization agent with its own page and credits. `rezics:penNameOf` links it to each person or organization behind it; its inverse is “pen names”. Credits never move or copy across that link.

The property's `disclosure: sourceOrConsent` requires either a reference or the target agent's linked account. A sourced statement follows ordinary proposal, acceptance and adoption. An unsourced statement from another account receives `invalid_request` with `/statement/references: required`. The target's account can create or propose an unsourced statement; consent to store it does not publish it. It is accepted in Global but remains private, independently of moderation and Context adoption.

Private candidates share the hidden-statement exclusion probes. Public projections, counts, search snapshots and content disclosure omit them. Subject reads, forward and inverse pages and candidate listings give the linked account and accounts with Global `moderation:hide` access a bounded private overlay. Read permissions and subject moderation still apply. Reader identity is request-scoped and never inherited by relays or exports.

For account readers, `GET /v1/subjects/:id/candidates` optionally adds `consentIdentity` to an admitted, unretracted
`sourceOrConsent` main-item candidate payload:

```json
{
  "consentIdentity": {
    "subject": { "id": "subject UUID", "labels": { "en": "River Ink" } },
    "target": {
      "id": "original target UUID",
      "labels": { "en": "The person behind the name" },
      "redirect": "optional survivor UUID"
    }
  }
}
```

Either identity may be `null`; an admitted identity with no labels retains an empty labels object.
The relationship remains the exact property from the candidate's pinned release. Source labels come from its
admitted snapshot. Target labels require independent ordinary subject-read Access and current visibility at the
original and, if redirected, one-hop survivor, each in its own anchored native snapshot. A second source page
revalidates current visibility, Access, audience, candidate lifecycle, disclosure and source fences after those
checkouts have been released. Deleted markers and retracted or withheld candidates never retain identity labels.
The work is bounded by the existing page limit (1–100) and at most two addressed target identities per candidate;
redirects also revalidate the original after reading the survivor. Account candidate responses use `private, no-store`;
anonymous payloads and `no-cache` caching stay unchanged.

The consent page reads `GET /v1/statements/:id/consent` with the exact source Subject, property and relation slot.
It returns private, non-cacheable action advice for the current target owner with native Global proposal authority.
A result can permit disclosure and retraction, limit an already disclosed assertion to retraction, or report a
terminal retraction. Refused and temporarily unavailable responses carry no candidate or target details. The
commands independently recheck current authority and retain their existing receipt semantics.

The consent adapter and screen use only this identity and pinned property labels for the private assertion, with
`pickText` locale fallback. Missing names are explicitly unavailable, with reload before fresh confirmation;
this is a display guard, not a new native permission. Retraction retains its native owner admission and exact-key
uncertain retry using the native structured-field idempotency key. The assertion appears before confirmation and again before its checkbox and buttons. Anonymous
public-result reads cannot fill or replace private identity. Denial/concealment clears prepared private state;
terminal retraction clears the candidate. The focused default-composition regression is
`test/semantic/statement-consent-identity.test.ts`.

`POST /v1/statements/:id/disclose` uses ordinary proposal admission and checks current target ownership inside the command. It permanently discloses that candidate, bumps the holder's security revision and emits its ordinary link projection. Repeating it is harmless. There is no switch back to private; the target account must retract its statement with `POST /v1/statements/:id/retract`. Retraction is terminal and removes it from current views and projections without making a sourced third-party claim removable by the target. Statements are immutable: adding a reference through editing proposes a sourced replacement in the same target slot, which becomes public through ordinary review. The old private candidate remains private in history.
