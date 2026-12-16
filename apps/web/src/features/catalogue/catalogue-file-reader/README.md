# Catalogue file reader

The reader projects admitted metadata from the current composed Subject page. It keeps the catalogue identity,
grouped facts, directed associations, existing source notes and the existing correction admission together. It does
not fetch a file body, infer a copy or grant a mutation action.

## Open and compare file sources

The [file sources section](../catalogue-file-sources.tsx) reads the same Subject and pinned definitions.
Use the inverse link to find assets and package releases that cite this file in the same search scope.
Open an external link to visit a publisher. A GitHub Release link shows its exact repository, tag and
asset name. The publisher controls availability. Check the licence separately.

For an independent file, report one `wdt:P4092` checksum with the `rezics:hashAlgorithm` qualifier
`SHA-256` and one `wdt:P3575` quantity in bytes. Each `schema:contentUrl` can also carry its own
`schema:sha256`, byte count and `schema:encodingFormat` qualifiers. The
[shared reader](../../../../../../packages/distribution/src/catalogue-files.ts) keeps all locations
in statement order. Only an exact file supplies file-wide evidence. On an asset or package, one
location never supplies another location's values. Missing, conflicting or inexact measurements
cannot identify mirrors.

The browser groups sources with the same complete declared SHA-256 and size. Open a comparison and
choose a local file to check the bytes against that claim. The [local reader](../local-file-digest.tsx)
hashes one MiB at a time. Cancellation, clearing the result and leaving the comparison discard its
local state. The result makes no change to Catalogue statements, acquisition rights or Library entries.

Select one assertion or association to inspect its supplied value, released property label, label language,
statement provenance, historical status, qualifier group and reference parts. Each inspection resolves against the
current visit; a replacement clears the selection and its focus receipt. All item and association links keep native direction and carry one validated source UUID with bounded address and selection keys. A return re-enters the existing Subject route with its original public realm selector and re-resolves the exact assertion in the current page. Changed, historical or unavailable evidence focuses its current group; a retired reading never replays the receipt.

When current definitions are unavailable, retry re-enters the current Subject route loader and reports a rejected
refresh. Unsupported definitions and admitted empty data remain separate states. A safe current-page link uses the
route's existing address; no nested return history is added.

**Decision:** Show one shared inspection panel after the compact identity and return focus to the exact current opener,
falling back to its current group heading.

**Cost:** One current composed visit retains at most one selected assertion identity, one keyboard focus receipt and
one explicit page-recovery request. Cache and browser-session replacement retire that state; no page snapshot,
automatic retry, document fetch or per-association request is retained.

**Decision:** The ordinary Subject's unresolved or shared default reader keeps conservative disclosure. Its first
prepared spoiler preference and browser session bind the existing reading without replacing its source generation,
inspection or recovery. One exact return waits for that preference, then resolves only currently disclosed evidence
and connected controls. Manual inspection or collapse takes precedence; intervening visitor activity defeats return
focus. Later preference, authority, source or cache replacement still retires the reading, including A/B/A changes.

The bounded reader fragment retains at most 4,096 UTF-8 bytes of addresses and keys, never a response body or a nested return URL. It preserves the resolved Context and Definition for comparison, plus native assertion revision and direction. Existing spoiler controls gate complete rows and evidence.

**Decision:** The public correction entry sends the installed correction origin from the current reading, including
its actual Subject/Type, resolved Context, effective Definition and same-locale immediate public address. Overview
adds no locator. Only a surviving disclosed own-Subject scalar assertion in the producer's supported fields adds
its exact property/statement/holder; associations, qualifier parts and historical evidence retain only their public
return receipt. Existing current statement-proposal advice and Global-only Context/population admission still apply.
A missing address or Definition, contradictory Realm, or origin exceeding 2,048 characters or UTF-8 bytes uses the
existing invalid/restart state; it never becomes an origin-free selected correction. The deliberate fresh Global
choice discards selection and obtains current native advice. Direct legacy Global and creation entries keep their
existing behavior. Exact Sources receiving stays unsupported without its owner's admitted projection.

Public return enters the existing Subject loader before resolving evidence. It consumes the existing receipt once
per address and shares the reading's cancellable focus owner with inspection and recovery. Connected visitor focus,
pointer/keyboard activity and reading retirement defeat pending return focus; replacing a response never replays
its old selection. Correction navigation submits no command and retains no draft or command operands in its URL.

The added state is one bounded origin, using the stricter 2,048-character **and** 2,048-byte encoded/decoded producer
ceiling even when the public evidence receipt fits its separate 4,096-byte fragment ceiling. Link composition scans
only the existing bounded facts/selection and performs no native call. Correction uses the existing bounded profile
read; returning adds the original current composed page read and linear evidence resolution, without increasing
stream, detail, page or cursor limits, fetching documents, or adding per-row reads.
