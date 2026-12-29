# Inspect, preview and activate profiles

[Kernel Presentation](../README.md)

[Curation advice](../curation-advice.ts) exposes separate publish and activation decisions. [Profile storage](../profiles.ts) retains immutable configurations. A preview cannot activate a draft or restore deleted source data.

## Private curation opening

`GET /v1/presentation/curation` returns the active digest, head and immutable profile with the native viewer kind and
independent `presentation.publish` / `presentation.activate` advice for the exact Global Context. Missing active state
is a separate response. The read requires current `presentation:read` eligibility; an allowed command is derived only
from the matching mounted action and operation pair returned by `viewerActions`. The private response is `no-store`;
the cacheable active and immutable-profile representations remain unchanged. Advice creates no receipt and is not
authorization for either command.

Keep the local draft editable when command advice is denied or unavailable, disable disallowed commands, and retry activation of a confirmed published digest with its original key without republishing.

- Touches: one current Global read-eligibility check before and after assembly; two `(route, head)` latest-activation seeks; one `(route, digest)` profile-body seek; two in-process `viewerActions` reads, each for exactly the Global Context. Each viewer-action read uses its mounted fixed resource bindings and existing bounded Access preparation and final checks; it does not inspect command receipts or prior profile bodies.
- Bound: constant selected rows and statements as profile count `P`, activation history `H`, unrelated Global grants `G`, and unrelated Contexts grow; indexed blocks are logarithmic in those populations plus the existing Access formula bound at its fixed admitted input. The profile contributes at most `MAX_PROFILE_BYTES` (1 MiB) of canonical UTF-8; Web admits at most 1 MiB + 4 KiB for the closed response. Advice output has two action states and one viewer kind. No list, history, offset or count is returned.
- Growth checks: `test/presentation/growth-profile-routes.test.ts` exercises profile and activation populations 256/1024/4096 while holding the selected profile and response size fixed. `test/access/growth-viewer-actions.test.ts` checks unrelated grants, resource references and histories at those same populations. Both retain constant examined rows/statements and logarithmic index blocks.

## Captured unpublished preview

`POST /v1/pages:previewDraft` accepts one detached publication-valid `profile` with the closed native
`target`, optional `languages` and optional `continuation`; it executes through the same resolver, planner and
executor as `pages:read`, as an anonymous public reader after curator publish and caller/public read admission.
The operation requires an authenticated curator under the existing `presentation:publish` policy. It does not
publish, activate, persist a profile, create a receipt or change the active head. Unknown route keys are unsupported,
not generic fallbacks. All response bodies are private/no-store. Successful bodies add `draft: { digest, target,
advice: 'allowed' }`; the ordinary `profile` digest names the captured candidate, never an activation acknowledgement.
Advice describes this operation only and does not replace independent publish/activate advice or command admission.

Admission handoff keeps the unpublished draft in mounted editor memory keyed by reader; retirement restores focus to
the preview capture control only when preview-owned focus is removed and leaves editor-owned focus untouched.

Cost: capture uses the publication canonicalization, registry, one MiB UTF-8 cap and template/structural bounds.
Admission adds fixed Global Context publish/caller-read/public-read decisions and one current release lookup;
these use existing point/indexed authority reads, independent of unrelated profile and subject populations.
There is no preview-profile storage or cache lookup. After selection all indexed seeks, raw examined rows, nested
producer work, per-leaf bytes and final disclosure remain the [aggregate limits](execution.md): at most 16 reads and 128 summed
slots, with each producer's independent examined-input and byte bounds. Output LIMIT is not the upstream bound.
Focused HTTP coverage is `test/presentation/draft-preview.test.ts`; native public admission and wire bounds at
256/1024/4096 are in `test/presentation/draft-preview-growth.test.ts`. Mounted retention and retirement coverage is
in `apps/web/tests/presentation-draft-preview.test.tsx`, with the connected `AdmissionReplacementPreservesDraft`
example in `apps/web/src/stories/catalogue/presentation/presentation-draft-preview.stories.tsx`.

## Deletion lifecycle

[Deletion](../../../../../docs/capabilities/accounts/deletion.md) and [first public scope](../../../../../docs/products/scope.md) apply to the source
records rendered on pages. Presentation stores platform configuration: immutable `presentation.profile` bodies keyed
by `(route, digest)`, and append-only `presentation.profile_activation` rows keyed by `(route, head)` referencing
those bodies. These are composition templates and activation history, not accounts' public profile records or copies
of their posts/private state. `profiles.ts` reuses at most four validated, owned, deeply frozen configurations by digest; page results and planned
reads are assembled per request, not persisted as a second source store.

Publishing retains previous bodies; activation appends a head and selects the latest one without deleting old heads
or profiles. Both record classes currently remain stored without an automatic expiry or physical cleanup job.
The activation foreign key preserves referenced profiles. There is no user soft-delete, restore or purge route for
this immutable platform configuration, and no implemented cleanup bound to claim. Selecting an older profile is a
new activation with the expected current head, not restoration of user data. Configuration retention does not exempt
personal/private source data from deletion policy.

[Semantic](../../semantic/README.md), [Content](../../content/README.md) and [Accounts](../../access/README.md) remain authoritative
for source soft deletion, 30-day restoration, legal holds and account erasure; Collection/library state remains with
[its owner](../../library/README.md). Presentation performs no source purge and retains no deleted content for evidence.
`http/pages.ts` probes subjects/accounts through their current standalone routes before resolving their templates;
a non-200 subject probe propagates its result, and an unavailable public account yields no account page. Planned
sub-reads run the same standalone disclosure routes, so page composition cannot authorize a stale search candidate
or revive a deleted source record. Search-derived page lists inherit [Search's current disclosure, readiness and
[source and foreign dependency checks](../../search/docs/erasure.md#deletion-lifecycle). Composition cannot
turn private Search accounting into a disclosed total. A displayed aggregate requires its own
disclosure proof.

Restoring source data uses the source owner's restore command and current eligibility checks. For search-backed
lists it must also advance the source position and emit reindexing changes, producing newer external versions as
[Search documents](../../search/docs/erasure.md#deletion-lifecycle); Presentation has no separate restore cache or reindex job.
Source cleanup bounds remain with each owner. See [profile and dispatch costs](../README.md#cost).
