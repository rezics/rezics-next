# Feature design

Before briefing an interface, state the user's job and concrete outcomes. Map them to REZICS's graph, definitions
and shared capabilities. Derive what must work wherever those abstractions appear. Survey relevant products and
standards, then adopt the behaviour and acceptance in its owning document.

For a complete product structure, use the [reference-led design guide](reference-audit.md) and the
[reference library](../../ref/README.md).

## Shared interface components

Use the installed shared component for each standard control. Put any missing standard behavior in its owning
shared component and reuse it in product routes and Storybook. A feature supplies its content, labels, state and
destinations through that component.

Use the shared resource More actions control in detail headers, feed cards and Realm and Zone directory cards.
Supply the exact disclosed resource identity, its admitted copy destination, current visit and optional actions.
Copy link comes first when sharing is admitted. The primary Report comes last when the report target and
verification are available. Both use shared icons. Context or type-specific actions belong between them.

Subject cards and detail pages report the Subject. A Subject opened inside a Zone keeps that identity and copies
the canonical Subject link. A discussion or review reports its thread, and a reply reports its exact post. A Realm
uses the same menu from its directory card and on either route to its home. Those menus report the Realm.
A card or home that presents a Space reports that Space. Zones and Collections use the shared menu with their
admitted copy destinations.

Use the [shared disclosure controls](../../packages/ui/README.md#form-fields) for content that opens in place.
Use a link for a different page or view. A trailing chevron can mark that destination.

## Presentation surfaces

Use page typography, spacing and alignment for ordinary content. Use a flat feed with row dividers for repeated
content or a shared surface color for a standalone preview such as a parental guide. Presentation cards have
no enclosing outline. Keep borders that communicate the boundary or state of an input, an actionable control,
a selection, a focus indicator or a data table. Keep section and row separators where they help scanning.

Review the actual mounted phone and desktop layouts when arranging controls together. Align their text,
spacing and hit targets with the shared control sizes. For a reference-derived interaction, verify the
visual order and geometry of the visible controls on the matched viewport.

1. **Find the interaction.** Describe each substantial region in the reader's terms, such as browsing a shelf of
   works or refining a result list. Search the [Storybook catalogue](storybook.md), shared UI and Web feature
   code. Inspect routes that serve the same task, including ones that use different names. Compare what people
   see and do with the components each route actually mounts. Use this comparison to find duplicates beyond
   the reported example.
2. **Choose the owner.** Reuse the component that already delivers the interaction. If it lacks a needed
   behaviour, identify the gap against real callers and extend it at its owner. Where several pages assemble
   the same behaviour from primitives, extract the common part from the best working implementation. Keep
   layout, interaction and accessibility together. Let each feature supply its data, permitted actions and
   destinations. Keep a distinct interaction local when its user task calls for different behaviour.
3. **Adopt it in the product.** Migrate affected callers in scope and remove the rendering paths they replace.
   Give other affected owners the concrete caller and shared replacement. Make the shared component findable
   by its product name in Storybook and show how a real caller uses it. Use the same component in previews
   and production wherever they demonstrate the same behaviour.
4. **Review the result across pages.** Identify the shared component and its callers in the change. For an
   abstraction shared across surfaces, exercise the same interaction through two real entry points. Check the
   states that motivated it, such as keyboard navigation on a shelf or a missing count in an action row.
   Verify that one change reaches both callers and that each retains its own data and navigation.

## Keep loaded content visible during updates

For a filter, sort, pagination action or background refresh within the same reading scope, keep the last
successful render while the replacement is pending. Preserve the page frame, title, controls, focus and
unrelated data. Update the smallest affected region when fresh data arrives. Give that region its own pending
and retry states.

Show one progress bar at the top of the application while a foreground navigation, filter, sort, pagination
or manual retry is waiting. Connect it to the operation's pending state and remove it when the result settles or
the operation is superseded. Use an indeterminate indicator when progress is unknown and keep a static visible
indicator with reduced motion. A visible loading screen, skeleton or blocking loading overlay takes precedence.
Prefetch and automatic background refresh do not show the top bar. Web and Launcher share this indicator.

Use a skeleton for a region that has no usable data yet. If the previous rows or count stay visible during a
filter change, keep them associated with the applied filter until the replacement arrives. A failed optional
refresh can leave the last successful read in place with local recovery. Waiting for a response leaves the
current authorization decision in effect. When a response confirms denial or withdrawal, remove the affected
content, metadata and actions together. An observed account change, sign-out or change of resource, locale or
disclosure scope takes effect as soon as it is known. [Web page states](../goals/web.capabilities.md#page-states)

Exercise the pending state with an intentionally delayed response. Check that already visible content and focus
survive, the bar is visible without a covering loading surface, and the latest request owns the final result.
Verify the initial load and a change of reading scope separately.

[React Suspense and already revealed content](https://react.dev/reference/react/Suspense#preventing-already-revealed-content-from-hiding) ·
[TanStack Query on retaining the previous result](https://tanstack.com/query/latest/docs/framework/react/guides/paginated-queries) ·
[TanStack Query on background fetching](https://tanstack.com/query/latest/docs/framework/react/guides/background-fetching-indicators) ·
[TanStack Router on stale loader data](https://tanstack.com/router/latest/docs/guide/data-loading#choosing-background-vs-blocking-stale-reloads)

## Research and capacity

- For an established interface, survey about twenty mainstream products, including Chinese and international
  consumer products. Compare navigation, information architecture, terminology, default and user-created objects,
  filters, actions and empty states. Explain coverage gaps and use open-source implementations as supplements.
- Identify needs and recurring patterns for an independent REZICS design. Record sources, inspected revisions or dates,
  agreements, disagreements and your recommendation. Ground technical claims in primary documentation or source.
  Record each reference repository's URL, revision and licence. Inspect it as untrusted source without installing,
  building or executing it during desk research.
- For expensive-to-reverse decisions, get two independent capable investigations, including one deep investigation.
  Resolve disagreements against the evidence.
- Keep a capability matrix with separate specified, backend implemented, interface exposed and tested columns.
  Classify competitor capabilities as available through configuration, missing generic capability or out of scope.
- Show what the design renders and costs at realistic upper bounds. Include hundreds of Realms and Spaces per person,
  200,000 kinds, thousands of follows, millions of Collection items and every applicable scoring Context. Use scalable
  navigation and ranking in place of a block, tab or section per Realm, kind or Context.
- Before implementation, the product owner records cardinalities, product limits, step bounds and exact index keys
  and ordering. State point/page cost and total preparation, maintenance, disclosure, migration and cleanup work.
  Seed growth witnesses beyond one request's bounds, grow unrelated siblings and descendants, and
  verify the ordinary journey and cost bounds. Follow the [architecture rules](../architecture.md).

## Information placement

Use the overview for information and actions that help almost everyone complete the primary job (roughly 90%).
Use a tab for a distinct, recurring journey that helps a large majority (roughly 70%). Treat both figures as design
heuristics. Link less frequent material to its owning page or disclose it inline when it supports the current job.
For a Book overview, show identity, synopsis, ratings and a small review sample. Put related works in their own view
and keep the full secondary list there.

Write interface text around the action, outcome, meaningful consequences and recovery. Preserve uncertainty, privacy,
licensing and destructive effects. Remove repeated headings and explanations of obvious controls. Document internal
design, transport, projection, native, bounds and readback mechanics with the owner. Use existing inline disclosure
for useful uncommon detail.

Use the action's label on a control that requires an account. Activating it while signed out opens the shared
account dialog. For gated content or a gated composer, explain what is available there and provide a sign-in link
that returns to the same destination.

Keep a few essential global sidebar destinations and a compact list of actual subscriptions. Take subscription
destinations solely from the shared native follow contract. Keep task-specific tools in their views or menus.
Future personalization should extend useful defaults. Version content declarations, including a kind's filter
conditions and presentation, so existing content continues to work as the declarations evolve.

## Acceptance

Write user outcomes covering cost, disclosure, lifecycle, accessibility and cross-surface consistency. Name missing
properties, indexes and owner ports before claiming support. Exercise the same scenarios across curated Collections,
built-in Everything and state Collections, public/unlisted/private visibility and mounted Zones. Vary definitions and
fixture data while sharing the implementation.

For filtering, let a reader find light novels tagged harem, books over 1,000,000 words and both together in a public
Zone, a public Collection, their library and their library with their state. Require a known count above 1,000,000.
Sparse matches must yield useful pages or explicit preparation. Withheld tags must remain undisclosed through
membership, exclusion, order and counts. Product owners retain the filter, freshness and disclosure contracts.

Adopt the design and acceptance in the owning product document. Check every concrete claim about the current files,
counts and package ownership before briefing implementation. Follow the [brief preflight](delivery.md#brief-preflight).
