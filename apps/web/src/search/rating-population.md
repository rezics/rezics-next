# Search rating population

Search keeps the rating population separate from resource membership. The committed ratingPopulation query field
contains one canonical Realm ID; a missing or empty field means the existing Global population. The filter field
continues to express authored Realm or Collection membership. Selecting a rating population never creates, removes,
or changes a membership condition. Search offers only the authorized Realm choices supplied by its native owner.
One explicitly selected readable Realm population is private to the mounted visit and never enters public metadata
or a public Search index. Native order and privacy outcomes remain authoritative.

Realm rating order supports the standard question, descending published score, and one subject partition. Native
Search intersects the complete query and filter set before ranking. The Web control does not collect candidates,
compute Bayesian scores, or reorder a loaded preview. A sparse or empty native page can still have a continuation;
the continuation stays opaque and generation-bound. Changing order or population starts a fresh traversal. Browser
history restores the exact prior query, population and continuation.

## Collection search in Web

After validating the address and matching the reader, [Web](search-application.ts) treats a Collection
filter with Top rated and a selected Realm as an unsupported combination. This includes previews and
continued pages. Production Search cannot yet rank the complete filtered membership. No hits, refusal,
temporary outage or question choice can be inferred. Keep the search intact and offer the
[original Collection](discovery-public-links.ts) with its own access check, order and no search terms
or filters. The reader can inspect available Realm figures for individual works or editions there by
following the original entries. Back restores the search. Keep transient read recovery separate.

For a new Apply, the [shared Collection operand](../../../../docs/library/owner-search.md) is still
pending. Both Discovery and Subject search reject membership before ordering, including Global
and Relevance. [Keep Apply unavailable](search-scope-restart.ts) while that scope or a Collection
condition remains in the draft. Explain why next to the action and keep the selectors editable.
Do not replace the population, retire the current window or remove the filter on the reader's
behalf. A Collection result kind is independent of membership. Revisit this guard when Search
admits the operand and check each order against its producer.

## Native outcomes

The control preserves the selected population and explains each native outcome:

- **Ready:** the selected Realm’s standard-question order is available in one subject partition.
- **Preparing:** keep the current search basis and retry when the native index is ready.
- **Unavailable:** explain the failure and offer a fresh retry. Never substitute Global order or sort the loaded
  preview.
- **Refused:** keep the refusal useful by inviting a supported Realm choice, corrected search conditions, or
  Relevance. Do not reinterpret it as a Global request.
- **Generation change:** restart the same query, filters and population from a fresh first page. This is recovery, not
  an authored condition correction.

The control accepts only the native owner’s authorized population choices and outcome. It shows no Realm totals,
means, scores, readiness estimates or candidate counts. Private figures remain in the authorized native response
and do not enter public kind, card or index data. The Global standard-question and prior meaning remain unchanged.

The protected producer and its disclosure boundary are defined by
[the Realm rank source](../../../../services/kernel/src/rating/realm-rank.ts) and
[Rating’s protected Realm rank contract](../../../../services/kernel/src/rating/docs/realm-order.md).
The installed [Search rating contract](../../../../services/kernel/src/search/docs/rating-order.md) retains
query/filter integration and native cursor ownership.

Decision: Search uses the separate ratingPopulation field for the canonical Realm ID; blank or missing means
Global, and changing that basis clears the continuation.

Sort and population share the [GET choice field](get-choice-field.tsx). Apply submits both drafts together,
including changes made before hydration. Population help stays below the control and provides its accessible
description. Population and Realm-readiness copy uses the page locale, including when presenters in different
locales coexist.

Decision: a failed client-module load exposes a same-URL document reload beside the retained native server response;
pending operations keep their loading state, and rejected session or Search observations settle as unavailable.
The unhydrated inline filter form remains a native fallback. After hydration, phone filters open in the scrolling
sheet; an expanded fallback by itself does not establish that a result or session request is pending.
