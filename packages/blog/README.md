# Publisher Page and Blog contract

Use [Page](../../docs/products/community/pages.md) for publisher identity and [Blog](../../docs/products/creation/blog.md)
for writing, appearance and site delivery. The [acceptance cases](../../docs/areas/content.capabilities.md#pages-and-blogs)
cover Web, standalone readers, agents and the author CLI.

This package provides the shared types, schemas and pure rules. The [Kernel owner](../../services/kernel/src/content/pages/README.md)
checks current authority and publication state. The [typed client](../client/blog.md) connects those
operations to [Web](../../apps/web/src/blog/bridge/index.ts), [agents](../../apps/web/public/agents/skills/rezics-blog/SKILL.md),
[local writing](../blog-cli/README.md) and the [standalone Blog](../../apps/blog/README.md).

## Operations

Use `PageQueryFor<Op>` and `PageResultFor<Op>` for one [read](src/operations.ts) and its result.
Use `PageCommandFor<Op>` for an exact change. Keep the signed-in actor separate from the Page owner,
byline and draft editor. Delegate follows to Library through `BlogClient.setFollow`.

Page settings have a version, each article has its own version, and classification has a policy
revision. Apply the correct precondition for the change. A saved revision has immutable content.
Only a selected release can appear in a reader response. For a new edit after a conflict,
review the latest state and issue a new intent. Retry an uncertain write with its original
idempotency key and identical body.

Keep the viewer and filter scope while advancing `next`. A sparse page may have a continuation
and zero visible rows. Public exports read anonymously with `export: 'yes'` and retain one stamp.
Discard an incomplete traversal on a stamp change. The [feed serializer](src/feeds.ts) accepts a
public window and continuation links.

## Page classification

One Page owns up to eight [fields](src/classification.ts), sharing a budget of 64 options.
Each field permits one to eight direct choices and can be required at publication. The full filing
and each filter allow up to 32 direct choices. Field names and option labels use trimmed NFC text.
Field names are unique within a Page. Labels are unique within their field. Options form a forest
inside one field. A manager-only ancestor protects the entire branch.

The team edits one policy at a time. Submit `setFields` with the policy revision that was read.
Use temporary UUIDs for additions and read back the Page to get canonical identities. Renaming or
moving an option inside its own field preserves its ID. A removed choice disappears from current
presentation. Adding the same label again creates a distinct identity. Revalidate the complete
selection against current requirements and protected choices when releasing an older draft.

For `entries` pass a comma-separated list of option IDs in `filters`, `match` of `all` or `any` and
optional `descendants: 'yes'`. The same rules serve [Web controls](../../apps/web/src/blog/fields/README.md)
and local site filters. An unknown option invalidates the selection. A child satisfies its ancestors
only when descendant matching is requested.

## Appearance and images

The [theme contract](src/theme.ts) accepts settings and navigation data. Use the [theme SDK](../blog-theme/README.md)
for custom code on your own host. An article cover or image can carry a native Blog path or a public
HTTPS address. Keep the [native media reference](src/url.ts) in stored content. Resolve it against
REZICS Web when rendering independently. Page artwork and external links require HTTPS.
