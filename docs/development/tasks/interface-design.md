# REZICS interface design renewal

[Web Goal](../../goals/web.md) · [Launch scope](../../scope.md) · [Feature design](../feature-design.md)

A reader can identify what they are looking at, choose an action, understand the effect and return to their
place across the site. A contributor can publish with the same confidence. Improve whole journeys, including
navigation, wording, interaction and the data needed to make a decision. Reconsider existing styles and page
boundaries. Keep authorization, disclosure and product semantics with their owners.

## Repository coverage

Use the [review workspace](../interface-review.md) across all product surfaces. Account for every app,
including native hosts, extensions, embedded pages and desktop tools. Examine all six Storybook catalogues
as products, including their information architecture, search, examples, controls, composition and deep links.
Trace problems through shared UI, editor and reader packages, data contracts, services, developer tooling and
documentation. Record coverage by journey and owner, including hosts that reuse Web pages. Inspect where
a host changes navigation, identity, available actions or input. Distinguish route declarations, overlays,
examples, shared presentations and actual reviewed journeys. Retain the status of gated capabilities.

## Coverage and ownership

Inventory actual routes, stories, overlays and destinations before treating any sample as site coverage.
Start with 30–50 different populated pages, including Web and Auth. Inspect desktop and phone at reading size.
Map gaps, repeated causes, inaccessible states and priorities. Review all remaining in-scope surfaces by family.
The manager owns the inventory, shared rules, design tooling, cross-journey review and final integration.
One owner follows each journey through its states and return, including stories, translations and local guidance.

| Journey | First observation | Stress case and next action |
| --- | --- | --- |
| Account and security | Find connected apps from the account overview | Distinguish unnamed apps, known and unknown access, review changes, cancel and return |
| Library | Find a saved work on a phone | Recover from chapter failure, filter, inspect progress, organize and return |
| Search | Find one of several similar titles | Change facets, read a long title, open details, go back |
| Home and discovery | Decide which work or conversation to open | Mixed feed, narrow layout, preserve context on return |
| Subject and reading | Distinguish versions, find a contributor, enter a chapter | Sparse metadata, long credits, resume and return |
| Creation | Start a draft and inspect a preview | Recover an edit and distinguish draft from published content |
| Organization | Identify a member and review responsibilities | Missing identity, restricted actions, return to roster |
| Storybook | Locate a named task without knowing its implementation | Compare direct and composed links, inspect a difficult state, return to the same story |
| Other hosts | Open a host-owned task and identify the active identity | Review host navigation, interruption, permissions and return with the host owner |
| Supporting systems | Trace missing or ambiguous information through its owner | Correct the producer or workflow and recheck every affected consumer |
| Site-wide follow-through | Follow every other in-scope entry and shared pattern | Map settings, messages, community, developer and other journeys to owners and observations |

## Acceptance

Compare distinct structures for the reference journeys above using the same content. Study relevant products,
record the tradeoffs, render alternatives and choose for task clarity, information density, accessibility,
identity and cost of return. Derive reusable rules from strong examples across different callers. Apply them
to the remaining inventory. Retain a reproducible reference and an adverse example wherever a pattern recurs.

Each owner keeps a local task record outside disposable worktrees with the source, entry, decision, destination,
return, visual observations, next change, evidence and unresolved gaps. Inspect the actual images before
and after each change. Repeat when the candidate still has a concrete issue. The journey owner walks the interaction and
owns acceptance. Ask an independent reader to challenge consequential or unsettled decisions. The manager
checks interactions between owners and follows up on contradictory evidence. Distinguish fixture evidence from native
state, persistence and release qualification. Reopen unresolved findings with the same owner.
