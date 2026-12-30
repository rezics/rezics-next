---
name: rezics-frontend-design
description: Design or review REZICS screens, interactions and Storybook journeys using actual rendered states. Use for frontend changes that affect what a person sees, chooses or does.
---

# REZICS interface design

Start with the [placement rule](../../../docs/design/README.md#information-placement),
the surface owner's contract and the current product. Use the [review workspace](../../../docs/design/interface-review.md)
to keep the journey, evidence and next observation available to the next session.

- Use the [product owner brief](../../../docs/design/interface-review.md#product-owner-brief) even when a ticket names one small defect.
- Identify the [promise of each list or choice](../../../docs/design/README.md#research-and-capacity).
  Keep previews compact. Trace the first omitted candidate that would change the user's decision through
  the full journey, including its return path. Find relevant examples with `bun run guide capacity`.
- Enter through the user's starting point. Identify what they must recognize, the decision, its effect and
  where they return. Compare the destination and other instances of the same interaction. A list of API fields
  tells you what is available. Choose what belongs here and what needs to change upstream.
- Audit each region against [information placement](../../../docs/design/README.md#information-placement).
  Trace repeated commands, counts and headings to their shared owner. Follow the
  [identifier guidance](../../../docs/design/components.md#comparing-identifiers) for long references
  and same-name choices through confirmation. Inspect an idle composer before editing and a list across a
  real read boundary. Check how much actual content fits on the phone. Keep test-only focus targets out of the representative story.
- Open the actual baseline images with your visual tools. Inspect the whole page, a normal first viewport and
  the densest region at reading size. Look for an existing strong example in REZICS and a counterexample.
  Use the [reference guide](../../../docs/design/reference-audit.md) for a substantial redesign.
- Describe the effect of the interaction before choosing a control. Run `bun run guide <task>` from the
  repository root, for example `bun run guide select` or `bun run guide pager`. Follow the
  [owner's guidance](../../../docs/design/README.md#shared-interface-components) and a real
  caller. Check what survives dismissal and what happens on activation. Change shared behavior once,
  revisit a different caller and correct misleading examples in the [inventory](../../../docs/development/storybook/preview.md#agent-access).
- Keep short facts and frequent actions visible. Use `bun run guide disclosure` before
  [expanding in place](../../../docs/design/components.md#expanding-in-place). Use the shared title,
  compact or excerpt control. Keep commands and player tools on their owning surface. Avoid raw
  `summary` and local copies of the disclosure marker. Check the next target after opening.
- For a consequential layout choice, render distinct structures with identical records. Explain which task
  gets easier or harder in each. Try removing a group or moving a decision to its own step. Keep important
  consequences and uncertain information visible. A new border or theme alone rarely resolves a hierarchy issue.
- Use [external or original media](../../../fixtures/storybook/README.md) in stories. Preserve the
  source dimensions and review the crop in the actual frame. Keep review inputs repeatable.
- Use the [catalogue](../../../docs/development/storybook.md) to revisit both a common case and the state
  most likely to disprove your choice. An unnamed app beside three others needs a trustworthy discriminator.
  For repeated unknown permissions, keep the exact codes and explain the uncertainty once per group. Evaluate
  whether a long warning or failed secondary read prevents a reader from getting to their work on a phone.
- Walk through the choice on the mounted interface. Check keyboard focus, narrow touch layout, cancellation,
  failure recovery and return as relevant. Reopen candidate images beside the same baseline. Record a specific
  observation, its consequence and the next decision. Fix remaining problems at the owner and repeat.
- Own the decision, visual acceptance and limitations of your journey. Choose a representative example
  that exposes its important choices. Populate long lists through a real page boundary. Use the shared
  Storybook view with simulated host capabilities when it answers the question. Check the native host
  when the uncertainty concerns a host boundary such as clipboard permission or window focus.
- Hand off the observed outcome, revision, evidence and limits once. Reuse owner decisions during
  integration. Follow [interface acceptance](../../../docs/design/interface-review.md#ownership-and-independent-critique)
  for cross-journey interactions, missing evidence and disputed decisions.
