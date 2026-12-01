# UI SDK adoption for REZICS

The 2026-11-19 research snapshot uses REZICS revision `0556afc8d696` and the relevant files in the current
checkout. The assumption is a frontend rebuild with freedom to change component APIs, markup and CSS. The scope
includes the Web, Auth and Editor user journeys and their product and server contracts.
This report is a proposal for the [Web and Auth Goal](../goals/web.md) and the [Editor Goal](../goals/editor.md).

## Recommendation

Make `@rezics/ui` the design system for the rebuild. Use native HTML for ordinary links, buttons, forms and reading
surfaces. Use Base UI as the production interaction baseline for shared overlays, selectors and controls. Treat
shadcn as a source and distribution workflow. Use UI SDK first in materially differentiated interactions, starting
with a bounded asynchronous picker and a Studio outline. Evaluate it as a candidate to replace the shared
interaction baseline after those trials and a complete responsive overlay trial. If rich accessible collections
and editable grids dominate the rebuild, compare the same representative surface against React Aria before
choosing the common engine.

Base UI provides stable composition for the common interaction set. UI SDK's strongest case is reuse of smaller
behaviors across custom widgets and a structured interface for assistants acting in the browser. A common beta
engine would bring upgrade and verification costs to every form and popup. An agent that writes code can use
versioned documentation, component examples and role-based tests with every production candidate.
[Base UI releases](https://base-ui.com/react/overview/releases),
[UI SDK behaviors](https://ui-sdk.dev/docs/core/behaviors), [UI SDK agent API](https://ui-sdk.dev/docs/agents/connect-an-agent),
[React Aria AI tools](https://react-aria.adobe.com/ai.html), [shadcn MCP](https://ui.shadcn.com/docs/mcp).

Confidence is high in the package, source and ownership findings, and moderate in the engine recommendation.
This is desk research. REZICS integration, measured route cost, browser and assistive technology behavior,
and agent task success require the trials below.

## What upstream ships

- The inspected release is `0.1.0-beta.13` at `f01f1739644ce83a0ba09fafc591d4050a2bbe83`. At retrieval, npm's
  `beta` tag pointed to that version and `latest` pointed to `0.1.0-beta.12` for both packages. The React adapter
  needs React and React DOM 19 or newer, React types 19.2.10 or newer for TypeScript, and a shared core instance.
  REZICS declares React/DOM 19.3.1 and React types 19.3.0 in the relevant workspaces. The trial should pin both
  SDK packages to the same exact vetted release. [React registry](https://registry.npmjs.org/@ui-sdk%2Freact),
  [core registry](https://registry.npmjs.org/@ui-sdk%2Fcore), [release](https://github.com/vercel-labs/ui/releases/tag/%40ui-sdk%2Freact%400.1.0-beta.13),
  [React installation](https://ui-sdk.dev/docs/react/installation).
- The framework-independent core provides focus, typeahead, selection, layers, gestures, tree and grid navigation,
  reorder and virtualization behaviors. Use a ready-made React part when it fits. Compose with
  `definePrimitive` and render through `createParts` when the interaction is genuinely shared and missing from the
  component set. Use public subpath imports. The inspected React export list includes Tree, Combobox, Command,
  Rating, Date Picker, Drawer, Timeline and Waterfall. A complete Table or Grid widget is absent despite the
  availability of supporting behaviors. [Tagged React manifest](https://github.com/vercel-labs/ui/blob/f01f1739644ce83a0ba09fafc591d4050a2bbe83/packages/react/package.json),
  [behaviors](https://ui-sdk.dev/docs/core/behaviors), [custom primitive rendering](https://ui-sdk.dev/docs/core/kernel/render-a-primitive).
- The React parts render initial HTML and connect interactions on hydration. The documented default popup
  renders in place and uses the browser top layer, with a body fallback in the adapter. Several popup types offer
  `presentation="auto"` for touch sheets. DOM ancestry still matters for events, and nested forms require deliberate
  placement. Test this against REZICS's responsive continuity and routing since the upstream behavior is different
  from the current Base UI portal composition. [Server rendering](https://ui-sdk.dev/docs/react/server-rendering),
  [popups](https://ui-sdk.dev/docs/react/popups),
  [tagged popup implementation](https://github.com/vercel-labs/ui/blob/f01f1739644ce83a0ba09fafc591d4050a2bbe83/packages/react/src/popup.tsx).
- The code is Apache-2.0. The README also links the Vercel public beta terms, whose open-source provision
  distinguishes open-source licenses from the beta agreement. Establish which conditions apply to anything used
  beyond the published open-source packages before adopting it. The published npm manifests have no runtime
  dependencies beyond the React adapter's peers. The sample CSS is optional. Per-entry upstream size budgets
  describe upstream builds and cannot predict REZICS route bytes or duplicate engines. [License](https://github.com/vercel-labs/ui/blob/f01f1739644ce83a0ba09fafc591d4050a2bbe83/LICENSE),
  [upstream README](https://github.com/vercel-labs/ui/blob/f01f1739644ce83a0ba09fafc591d4050a2bbe83/README.md),
  [beta agreement](https://vercel.com/docs/release-phases/public-beta-agreement),
  [size measurement source](https://github.com/vercel-labs/ui/blob/f01f1739644ce83a0ba09fafc591d4050a2bbe83/scripts/size.mjs).

## Alternatives

| Option                         | Choose it when                                                                                                                                                          | Fit for this rebuild                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Semantic HTML and CSS          | Native links, forms, heading hierarchy, disclosure, reading and ordinary data tables cover the task.                                                                    | Default for simple and server-rendered interaction. This gives working browser affordances with minimal client code. [WAI-ARIA APG](https://www.w3.org/WAI/ARIA/apg/practices/read-me-first/)                                                                                                                                                                                                     |
| Base UI and shadcn             | React needs mature composable overlays, field controls and selectors. Styling lives in project-owned source.                                                            | First production baseline. Base UI 1.9 covers Drawer, Select and Combobox, and shadcn made Base UI its default for new projects in July 2026. [Base UI releases](https://base-ui.com/react/overview/releases), [shadcn default](https://ui.shadcn.com/docs/changelog/2026-07-base-ui-default), [registry](https://ui.shadcn.com/docs/registry)                                                    |
| Vercel UI SDK                  | Several features share custom keyboard, selection or reorder behavior, or a browser assistant benefits from typed component actions.                                    | Strong candidate for custom interaction and an optional bridge. The beta change history includes focus, lifecycle and hydration fixes. Measure what it removes from production code and what it costs per route. [Core concepts](https://ui-sdk.dev/docs/core), [tagged core changes](https://github.com/vercel-labs/ui/blob/f01f1739644ce83a0ba09fafc591d4050a2bbe83/packages/core/CHANGELOG.md) |
| React Aria Components          | Accessible collections are the main workload, including editable Table/GridList, internationalized date and number fields, virtualized Tree and keyboard drag and drop. | Strongest alternative common baseline for collection-heavy workbenches. Trial a complete widget with shared tokens and measure focus and overlay boundaries against Base UI. [Quality](https://react-aria.adobe.com/quality), [Table](https://react-aria.adobe.com/Table), [Virtualizer](https://react-aria.adobe.com/Virtualizer), [releases](https://react-aria.adobe.com/releases/)            |
| Zag and Ark UI                 | Several frameworks need widget-level state machines, or their specialized widget set fits the product closely.                                                          | Credible cross-framework option. REZICS's current targets are React. Avoid a new general machine layer unless a trial proves a specific maintenance or behavior advantage. [Zag architecture](https://zagjs.com/overview/introduction), [Ark releases](https://github.com/chakra-ui/ark/releases)                                                                                                 |
| Radix, Ariakit and Headless UI | A particular primitive, programmatic store or small React/Tailwind toolkit makes a target workflow simpler.                                                             | Review as focused alternatives. Ariakit's stores already support programmatic state. UI SDK adds a different granularity of behavior and structured page discovery. [Radix](https://www.radix-ui.com/primitives/docs/overview/introduction), [Ariakit stores](https://ariakit.com/guide/component-stores), [Headless UI](https://headlessui.com/)                                                 |

## REZICS architecture

In the inspected checkout, `packages/ui/src/shadcn` contains 63 tracked files. A text scan for the shadcn import
prefix found 821 TypeScript or TSX files under Web source, 30 under Auth source and 29 under Editor source,
including stories. Many of these files consume the same shared component. Web and Auth share
the UI stylesheet, and Web also loads Editor styles. The public package already has component subpaths. Use that
boundary for the new API. The present UI owner assigns Base UI and unedited generated Mira sources to shadcn.
Formally change that owner contract before changing the baseline or changing what the shadcn sync can overwrite.
[UI owner](../../packages/ui/README.md), [UI package](../../packages/ui/package.json),
[Web styles](../../apps/web/src/styles.css), [Auth styles](../../apps/auth/src/styles.css).

| Layer                | Owner and responsibilities                                                                                                                                                                                                                                                                                                                                                                           |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Design               | UI owns semantic colors, focus, density, typography, motion, native states and responsive behavior. Keep one Tailwind 4 theme. Adopt the SDK's public slots and CSS state attributes inside its components. A Storybook prototype can preview the optional sample theme in isolation. Production styling uses project tokens, so dark mode and CJK typography agree across both apps and the editor. |
| Shared components    | Export REZICS UI components by meaningful subpaths. Expose styling, labels, semantic interaction events and controlled values the callers actually need. Let compound parts remain compound. Keep engine-specific types and imports within their shared owner, and give each overlay stack one focus, dismissal and scroll owner. Build custom primitives for demonstrated gaps.                     |
| Product and data     | Web and Auth own Router and Query integration, Paraglide labels, session and route scope, typed BFF operations, loading, denial, retries and exact HTTP/URL effects. Kernel still authorizes, validates and persists. The UI library manages local interaction state and sends intent to those owners.                                                                                               |
| Editor and documents | Editor owns Tiptap/ProseMirror schema adaptation, history, selection, IME, paste, mounted writing state and the static reader. UI SDK can serve an outline, slash palette, toolbar or gesture outside the editing engine where evidence supports it. Keep reader and static SSR dependency paths separate from editing and agent code. [Editor owner](../../packages/editor/README.md)               |
| Distribution         | Bun workspace imports and Storybook are enough for this monorepo. Use the shadcn registry as an upstream source where it fits. A private distribution registry has a separate case when consumers need to copy approved source across repositories.                                                                                                                                                  |

Design component state around the interaction. A picker can own focus, query text and a highlighted row. Its
host owns a selected subject and the result window admitted by the current route/session. Feed that window through
controlled components where appropriate. Translate meaningful event reasons at the boundary. Invalidate pending
work on subject, session or route replacement even if the previous identifier returns. Async signals help cancel
work, while the accepting owner still rejects stale responses. Capture stable keys, and keep data fetching and
selection independent of display names. Duplicate labels and multiple occurrences can be legitimate.

## Adoption sequence

| Order                           | Deliverable                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Evidence that permits expansion                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Foundation                   | Establish the REZICS component catalogue, token source, native/complex control policy and interaction baselines. Inventory generated components, direct engine imports and the slots styled by app CSS. Build new components at the shared owner with final names and no temporary compatibility layer. Record Web and Auth SSR and JS/CSS baselines on actual entry routes.                                                                                                                                  | Both apps and Storybook consume the same styles, package exports and translations. A declared owner exists for each form and popup behavior.                                                                                                                                                                                                                                                                                                         |
| 2. Picker                       | Trial SDK `Combobox` or `Autocomplete` with the existing `EntityPicker` data contract and one real low-risk catalogue consumer. Exercise cancellation, delayed and stale data, duplicate labels and stable selection, loading/empty/error, disabled old results, keyboard and IME. Keep explicit application pagination and bounds. Evaluate header Search after passing the picker trial, because selecting an entity and submitting a full search are distinct outcomes.                                    | The mounted picker has equivalent outcomes and removes meaningful custom keyboard/focus work. Request counts stay within their product bounds, and only current responses reach the displayed result window. [Entity picker source](../../packages/ui/src/components/entity-picker.tsx), [header Search source](../../apps/web/src/search/header-search/header-search.tsx), [SDK async options](https://ui-sdk.dev/docs/react/hooks/async-options)   |
| 3. Studio outline               | Trial Tree, focus recovery and keyboard reorder on one controlled author outline. Start with in-memory interaction and prove the mounted journey with actual native move/review when it is ready. Render a public reader's chapter navigation as ordinary nested links where they suffice.                                                                                                                                                                                                                    | Keyboard and pointer users can review the exact chapter or part move. Focus and expansion survive accepted reordering, and denial, pending edits and uncertain requests preserve existing custody. The client never invents targets or scans unloaded branches to move them. [Studio owner](../../apps/web/src/studio/README.md), [SDK Tree](https://ui-sdk.dev/docs/react/components/tree), [SDK behaviors](https://ui-sdk.dev/docs/core/behaviors) |
| 4. Overlay and form proof       | Compare one end-to-end menu → confirmation → selector family, including phone sheet, against the baseline. Include public search or preferences, then the Shell. Use an SDK-owned complete overlay family if the SDK wins. Within a flow, keep nested modal/non-modal overlays, focus recovery and dismissal in the same engine. Review click bubbling, outside press, Back and routing separately.                                                                                                           | Desktop and touch, real Safari, backstack, virtual keyboard, focus restoration, slow frames, no-JS entry and hydrated forms all meet the same criteria. One shared implementation covers the important user journeys. [Menu and sheets](../../packages/ui/README.md#menu), [Shell owner](../../apps/web/src/shell/README.md), [SDK popups](https://ui-sdk.dev/docs/react/popups)                                                                     |
| 5. Default decision and rollout | If the trial justifies a common SDK baseline, migrate Menu, Popover, Dialog, Alert Dialog, Drawer, Select, Combobox and their nested callers as a coherent family. Move compound fields and form validation next, followed by tabs, disclosure, segmented actions, slider/rating, toolbar and command controls where the SDK earns its cost. Adopt the new shared components in catalogue and Library, then moderation, editor hosts and Auth. Give Web and Auth release snapshots separate route acceptance. | Each release has one production implementation per primitive family and removes the old implementation and imports that lost their purpose. Leave simple HTML and specialized rendering with their own owners. If the SDK's gain is limited to the picker and outline, retain Base UI as the shared overlay and field engine and keep SDK use bounded.                                                                                               |

The numbered stages are complete user-journey slices. They can land independently. Group each delivered family
and its dependency changes into one revertible change. Collect route-level evidence before taking on the next
family. The existing Storybook remains the review catalogue across UI, Web, Auth and Editor.
[Storybook guidance](../development/storybook.md).

For the trial, add the paired exact versions to `packages/ui/package.json` and the root Bun lockfile. Build them
with the existing TanStack Start and Vite setup in Web and Auth. Import React components from their public
subpaths and use core directly for the behavior trial. Review the install and build diff, including the number
of resolved core copies and client chunks. Keep agent imports in the optional experiment's entry.

### Coverage outside a direct component swap

- Use native markup and shared styles for buttons, links, labels, form controls where appropriate, breadcrumbs,
  prose and HTML tables. Make callouts, cards, badges, empty/loading frames, lists, media, cover cards, chat items
  and brand visuals REZICS compositions. Use one visual and accessible state contract for each.
- Preserve domain-specific behavior such as rating scales, anonymous or missing values, current-entity disclosure,
  responsive navigation and keyboard access to disabled or unavailable items where the pattern calls for it.
  The Ratings owner determines allowed values and saved state. Changing a rating slider to SDK Rating is a UX
  decision that requires proving equivalent meaning and semantics.
- Use an actual ARIA composite tree or grid only when the user needs its interaction contract. A read-only table
  can remain an HTML table. A virtualized workbench still needs collection identity, a consistent focus strategy
  and rules for what is loaded, focused, selected or included in a server-side bulk selection. UI SDK's grid
  behaviors are possible building blocks, while React Aria ships the composed widget.
- Charting, code highlighting, carousel media behavior where specialized, dynamic saved filters, navigation Shell,
  design layout, editorial content and the Tiptap document engine have independent jobs. Decide whether their
  present owners and packages meet those jobs using their own contracts. [Editor owner](../../packages/editor/README.md),
  [UI owner](../../packages/ui/README.md), [React Aria Table](https://react-aria.adobe.com/Table).

## Agent integration

Treat code authoring and live user assistance as separate features. For SDK code authoring, prefer the skill and
Markdown docs that ship with the exact installed package. Link them from the UI owner documentation for relevant
work. Read the component-specific pages before sending global guidance to every agent. [SDK skills](https://ui-sdk.dev/docs/agents/skills).

The optional runtime API discovers SDK components and supports `snapshot`, `query` and `act`, and a custom
primitive can publish actions. A snapshot can remember off-page components. An action guard does not limit what
the read tools can observe. A multi-step action stops on refusal while earlier changes can remain applied.
These properties make raw page snapshots and generic clicks a broad interface. Chromium currently documents
WebMCP as an early preview with an origin trial. [Agent API](https://ui-sdk.dev/docs/agents/connect-an-agent),
[permissions](https://ui-sdk.dev/docs/agents/connect-an-agent/permissions),
[WebMCP adapter](https://ui-sdk.dev/docs/agents/connect-an-agent/webmcp),
[Chrome origin trial](https://developer.chrome.com/blog/ai-webmcp-origin-trial).

For an assistant experiment, start with public catalogue search and local draft filter changes in a fixture or
staging route. Expose an explicit feature schema and a bounded sanitized projection. Validate arguments and
current page/session scope before acting, and expire pending intents when the scope changes. Call the ordinary
authorized feature handlers for real operations. Keep credentials, recovery, staff moderation, private data
and persistent writes outside this initial surface. When using the bridge internally, choose actions explicitly,
sanitize the returned state and clean up subscriptions and registrations. Treat labels and user-authored strings
as content. Compare a role-based browser agent with the feature tools on the same fixture. Compare SDK against
Base UI with the same tool interface when evaluating the UI engine separately.

Upstream's agent comparison reports medians of three runs per column for a task. The SDK bridge and browser
tools are different inputs in that experiment. Use it as evidence that typed tools may help, and measure task
success, wrong actions, user confirmations, state exposure, calls, cost and time on REZICS journeys before
expanding access. Storybook MCP serves development discovery and review. The staged public search assistant
would have its own product contract. [Upstream comparison](https://ui-sdk.dev/docs/agents#benchmark),
[Chrome secure tools](https://developer.chrome.com/docs/ai/webmcp/secure-tools).

## Acceptance and decision gates

1. **Interaction and accessibility.** Pass role/name and state assertions plus actual keyboard travel, Escape,
   focus containment and return, pointer and touch, 200% zoom/reflow, visible focus, contrast and touch targets.
   For reorder, provide a keyboard operation and a single-pointer move path independent of dragging. Include CJK
   IME composition, translated labels, screen-reader announcements, reduced motion and appropriate RTL behavior.
   Test Chromium, Firefox and WebKit; include real iOS Safari/VoiceOver and a desktop screen-reader pairing on the
   critical slices. Cover both themes and the eight product locales with representative browser cases.
   [WCAG 2.2](https://www.w3.org/TR/WCAG22/), [WAI-ARIA APG](https://www.w3.org/WAI/ARIA/apg/practices/read-me-first/).
2. **Server and browser.** Use the real TanStack Start build and Worker serving path for Web and Auth. Test first
   HTML, names and IDs across hydration and Suspense, document direction, unique IDs in repeated components and
   form names, empty/disabled values, required fields, submit/reset and retry. Keep the CSS and server class theme
   path. Check representative links and forms before hydration and with JavaScript disabled where their job
   requires it. Test long content, soft keyboard, one scroll owner, safe-area insets and 400 ms animation frames.
   Resize an open interaction across the desktop and phone breakpoint and verify the draft, caret, focus, scroll
   and Back behavior. Check that programmatic dismissal for navigation gives focus to the destination.
3. **Product boundary.** Mount real routes and check denied, stale, unavailable and lost-response outcomes where
   relevant. Account and route replacement retire previous results. Keep requests, disclosure, replay and
   server authorization within current owner contracts. Validate reordered or saved results through the real
   producer, alongside recorded-response stories for visual and interaction review.
4. **Cost and ownership.** Compare entry and async JS/CSS compressed sizes per route, first render, hydration,
   interaction timing on the same device and large-list behavior. Verify the static reader and Auth entry
   dependency graphs using the built chunks and the project check paths. Define acceptable route budgets before
   evaluating candidates. Compare code and maintenance obligations at the shared owner, including upstream patches
   and release churn. Rehearse an upgrade across two vetted SDK releases using its public APIs.
   SDK `checkPattern` and `checkServer` can supplement Storybook, Playwright and manual AT checks.
   [SDK testing](https://ui-sdk.dev/docs/core/testing), [Playwright locators](https://playwright.dev/docs/locators).
5. **Expansion.** Prefer the SDK as a common production engine only after a vetted release passes the picker,
   outline, nested responsive overlay, SSR and form trials, delivers a measurable maintenance or product gain
   against the production baseline, and shows an upstream support and upgrade path that the UI owner can sustain.
   Keep core and React coupled in one reviewed dependency change, record the tested version, and repeat the
   acceptance for each relevant upgrade. If the gain comes solely from feature tools, keep them at the feature
   boundary. If collection widgets dominate and React Aria passes the same tests with less local behavior,
   select React Aria for that workload or reassess the shared baseline.
