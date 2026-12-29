# Request-only Realm and Collection conditions

This editor implements the request-only resource operands owned by [universal search conditions](../../../../docs/capabilities/search/conditions.md). It does not define another filter grammar or evaluate authorization in the browser.

## Adopted resource journey

Search offers viewer-self Library and exact Collection, Realm or Zone resource conditions through the adopted
request-only grammar. Review an explicitly resolved identity before applying it. A refused selection remains for
correction or removal. Choice metadata grants neither membership nor read authority. The installed editor boundary
below admits Collection and Realm only; Zone remains an adopted requirement until its native interface is supplied.
Viewer-self Library uses the ordinary `owner.presence` condition under the
[Search session owner](scoped-search-session.md), without an account selector or another resource grammar.

## Installed editor boundary

The Search editor admits only the closed leaves `{collection:{id:UUID}}` and `{realm:{id:UUID}}`. The ID must be a lowercase canonical UUID. Each operand has exactly one `id` field. The existing condition constructor still checks the full Boolean tree, released saved-filter expansion and structural limits. Resource leaves are represented by a private structural stand-in during that check. That stand-in is never emitted. Saved/public-filter consumers use default construction and continue to reject resource leaves, including resource syntax hidden in a saved definition.

The non-embedded Search `ConditionEditor` uses the same named resource picker as publication. An explicit
visit opens a public directory or the current reader’s page of Realms or Collections.
The [picker](../resource-picker.tsx) replaces one page per action, including empty pages with a continuation.
Previous rereads up to eight prior addresses. First page remains available after that history rolls over or
a continuation fails or repeats. A local link, Realm
address or complete reference can look up a different target. Only confirmation puts its canonical ID into
the condition. Cancelling, editing a lookup or losing the reader discards unconfirmed results. Titles,
addresses and comparisons remain presentation data. An existing condition without a disclosed title keeps
a compact, copyable reference for correction. Embedded and saved editors keep the closed grammar.

Local operand errors point to `/filter/and/0/.../{collection|realm}/id`, following the authored `and`, `or`
and `not` path. Missing IDs use `required`, non-string IDs use `invalid_type`, noncanonical IDs use
`invalid_format` and extra selector keys use `unknown_field`. Native errors retain their returned pointer
and focus the resource choice. Unknown or inaccessible resources retain the native concealed outcome.
The editor leaves the entire tree intact for correction and delegates Boolean evaluation to Search.
