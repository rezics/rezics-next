# Native Auth metadata privacy and creation custody

[Auth service](../README.md) · [Account policy](../../../docs/capabilities/accounts/README.md) · [Deletion](../../../docs/capabilities/accounts/deletion.md)

## Job and boundary

A client owner, creator, acting human, operator, principal and credential subject can be different people.
Removing one person's private data must preserve a living subject's independently valid credentials and a
different client's shared resource. The current owner proves only one role. Encryption restricts disclosure
but still leaves a copy in custody.

Use the [native schema](../db/schema.sql) and the [original role indexes](../parties.md) for attribution.
These roles confer no permission. Access evaluates current authority at its decision time T.
After a source fence, use the permanent erasure obligation for mechanical cleanup.

## Adopted field dispositions

| Producer | Admitted data | Boundary |
| --- | --- | --- |
| [Trusted registration](service.ts) | Exact client, first-party flag, registered scopes and optional service label | No personal contact or owner assertion |
| [Website registration](website.ts) | Configured client, public keys, callback and logout endpoints, API audience, allowed scopes, the `REZICS API` constant and a 300-second access-token lifetime | Resource and client link can survive independently. A linked owner cannot classify an entire resource |
| [Developer registration](developer-apps.ts) | Public application fields bound to the selected publisher | Live management checks and the native owner fence apply |
| [Protocol writers](erasure-attribution.ts) | Original typed reset, WebAuthn and code formats, plus known session and token roles from native triggers | Do not reuse a decoder to classify historical free fields |
| [Registration and workflow writers](../parties.md) | Immutable original parties, command identity and selected business inputs | A stage locator alone cannot prove closure of a consumer or a DBOS copy |

### Developer sign-in registrations

[Connect](../connect.md) records a public application name, exact callback, platform, server-selected IDs,
status, optional scope names and fixed protocol fields. A submission holds the current three public
same-origin service links, listing choice and a fresh submission UUID. Only a trusted operator assigns a
closed feedback category. Keep private notes, contact people, documents, credentials and review history out.
An app grouping stays on the owned row. Owners cannot transfer it or edit the callback or published links
in place. Publication requires independent review of the full label and endpoint.

A personal registration binds the human owner. An organization registration binds the organization and
a private version UUID that rotates on every transition. Access checks the managing human and grant
live. Its public organization ID and current handle come from Access at disclosure. The Auth registration
stores no manager, roster or organization handle. The organization's user anchor has no credential or email.
Its owner key participates in the client drain.

Authorization leaves only a code digest on the corresponding consent row. Derive the pairwise subject
on demand. Optional access keeps the latest approved scopes, deadline, approval and revision there.
Expiry prevents disclosure even before replacement, disconnect or erasure. Keyed comparisons inside
encrypted envelopes bind reviewed values without copying a handle, name or email into the registration
or consent. For a reading snapshot, the encrypted 60-second code and five-minute UserInfo token carry
the Subject ID, type and approved state. The title belongs only in the interactive preview. Never add
Library data to app registrations, consent rows, Auth activity, alerts or exports. A later book edit
cannot refresh an approved snapshot. Keep protocol envelopes out of configuration.

### Mechanical configuration

Keep only required protocol switches, grant and response types, bounded service endpoints, validated
public verification keys, configured audiences and scope ceilings. A valid URL, JWK, `kid`, `jwksUri`
or software statement can contain personal data. Website endpoints exclude userinfo, fragments and queries.
Secrets stay private and subject to the client drain.

The deployment supplies the actual service label with no personal interpolation. Length validation alone
cannot establish this. A trusted write binds `display_name_writer` or `name_writer` to the exact row and
value. Copying a label or setting a provenance field directly cannot create that proof. Exact create-or-match
replay leaves the existing row intact. [Website admission](website-provider.ts) disables dynamic registration.

### Disclosure at current T

Return only the configured fields for the selected protocol. Withhold unproven labels from session,
inventory and client reads even before scrub. Never add arbitrary metadata, contacts or private descriptors
to discovery, grants, profile, token claims, exceptions or logs. Require current authority, client state
and every applicable party fence before disclosure. An earlier approval cannot override a later fence.

### Contacts and other personal metadata

There is no personal-contact writer. A contact address cannot identify its subject. Do not infer an
account from email, handles, network endpoints, client ownership, JSON or ciphertext. A new personal
field would need a source-approved subject, complete original parties, bounded typed meaning, indexed
erasure, read fences and retirement of every consumer and copy. An external contact with no trusted
binding cannot be assigned a surrogate account. Arbitrary metadata, claims, software statements and
caller-supplied lists of related accounts cannot establish that binding.

## Historical configuration disposition

Remove an unclassified free field in full. Never retain its text, a sample, digest or ciphertext as evidence.
The native triggers block unsupported provider and import writes. A field still used in authorization
must remain blocked until its actual source can retire or replace it.

| Store | Whole-field disposal | Keep or hold |
| --- | --- | --- |
| `auth_client` | Clear contacts, metadata outside `rezics-website`, provider name, URI, icon, terms, policy, software fields and unproven display name | Preserve identities, owner, scopes, switches, redirects and keys. Hold `referenceId` and Website authorization metadata for the original authority |
| `oauthResource` | Clear metadata. Replace an unproven mandatory name with the inert empty string | Preserve the living resource. Hold `customClaims` for its source |
| `oauthClientResource` | Clear link metadata separately | Preserve the relationship until its own source command or erasure |

The [Website registration transaction](website.ts) reasserts the real service constant, validated
configuration and keys for the configured audience. Website admission blocks historical authorization
metadata, provider references and custom claims before use. Replacement failure rolls back the entire
change. Registering one audience cannot certify another resource or close a provider reference.

### Resume a scrub page

[Maintenance](maintenance.ts) calls `internal.scrubMetadataConfiguration(store)` through independent
count-only steps. The [scrubber](metadata-scrub.ts) locks one `auth_metadata_scrub` record for the store,
checks writer version 1 and admits two ordered raw primary keys after `after_key`. SQL returns keys and
presence flags without loading old payloads. Clean rows avoid writes. Mutations and checkpoint commit
together. A failed page retries from the committed boundary. Empty tails wrap so pending rows can be
revisited after replacement.

- `locator-too-large` withholds an oversized key and stops before advancing across it. Other stores can run.
- `website-authorization-metadata`, `provider-reference` and `resource-claims` preserve consumer inputs
  while other eligible fields on the row are removed.
- A recognized SQLSTATE `55000` refusal rolls back the key's savepoint. Record `native-fence` or
  `native-writer-version` and continue. An unrecognized error aborts the page.

A checkpoint records progress only. It cannot prove party coverage, establish erasure or certify copies in
[external systems](external-custody-contract.md).

## Discovery, erasure and consumer retirement

1. Capture [approved original roles](../parties.md#native-creation-parties) before serializing a request
   or encrypting credentials. Separate the operator who supplied the authority from the selected operator.
   A missing source, current ownership or historical payload cannot reconstruct original parties.
2. [Native erasure](../erasure.md) seeks each typed role and client index at its saved raw boundary. Use
   exact child checks and remove children before parents. Preserve permanent subject and client fences.
   A client-owner erasure must never apply a surviving subject's staged credential or remove unrelated credentials.
3. Remove ciphertext and credential digests under the fence. Retain only the exact witness needed by
   [native consumers](erasure-consumers.ts) for activation, expiry, handle or operator release,
   recovery or reduction. Use the original committed result or native fenced refusal. Never reapply a
   committed effect. Missing source proof keeps its original key pending with a specific reason.
4. Retire private requests, business digests, handles, approval references and role links once the last
   consumer releases them. Retain only the permitted obligation, applicability, barrier, progress and
   replay-refusal identities. A temporary witness supplies no independent retention authority.
5. Respect the original 310-second consent cutoff. Preserve [copy evidence](../erasure.md#prove-a-workflow-copy-can-be-deleted)
   through actual writer closure, physical absence checks and the supported handoff. A missing user, elapsed
   time or empty scrub page cannot supply a participant acknowledgement.

## Physical bound

One native page visits one indexed role or client and store. At most 48 examined raw keys, 1 KiB per locator
and 64 KiB total control output include child probes, admission locks, nested consumers, proof work and
checkpoint. Configuration reserves two outer keys within this budget. Charge updates, rollback and bytes.
Release the connection before calling another service or opening a new page. Never return addresses or
encrypted payloads in progress records.

[Scrub cases](../test/metadata-config-scrub.test.ts) cover raw SQL guards, independent stores, interrupted
pages, oversized locators and trusted replacement. [Privacy cases](../test/metadata-privacy-contract.test.ts)
separate an erased owner from a living credential subject. [Request cases](../test/workflow-request-parties.test.ts)
exercise immutable roles and missing context. [Growth checks](../test/growth-metadata-privacy-contract.test.ts)
vary unrelated populations at 256, 1024 and 4096 while charging guards, mutation and checkpoint.
