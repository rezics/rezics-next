# Following kind navigation

The URL `kind` names all, subject, collection, realm, zone or realm_category. Omission means all. Unknown or malformed values are invalid.
Kind links start without a cursor. Browser history retains the kind and opaque cursor together. Read provenance,
query identity and visit retirement include the kind; changing the address retires inspection and late row callbacks.
The list remains bounded to twenty FULL rows with native order, locale and destination/action projections unchanged.

Decision: map URL kind to the native `targetType` selector on every read; all omits the selector.
Zone is a native target kind, with its own localized navigation label and no page-local filtering.

Decision: in-app Previous retains up to eight admitted cursor/kind predecessors; Next, Previous, First and kind changes commit only after an exact current-viewer read, and page movement waits for the existing removal command to settle.

The browser retains at most eight predecessor cursors of 2,048 JavaScript code units each, the current and one staged cursor/kind coordinate, two opaque source identity tokens, and the current FULL twenty-row page. Visit markers are numbers; no prior row, destination or read body is archived.

Commerce owns whole-population filtering, kind-bound cursors, disclosure and allowed actions. The native
`personalLibraryRoutes` producer accepts subject, collection, realm, zone and realm_category. It returns the unchanged follows/next
page. Initial reads, continuation, same-address retries and stale-cursor first-page recovery all keep the selector.
Do not filter mixed pages or reinterpret subject subtypes as target kinds. Failed reads remain unavailable rather
than establishing an empty population; only successful native exhaustion does that.

The earlier repository's `features/following/pages/following-page.tsx` sends an owner filter in its cursor query.
`legacy-final:apps/web/features/relationships/manager.tsx` sends kind and order through its relationship reader.
These establish whole-population navigation, not permission to reuse their author/concept/Realm vocabulary,
favorite writes, search or pinned sort. The rebuilt reader retains its native supplied ordering.
