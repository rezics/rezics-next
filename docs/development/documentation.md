# Instructions and documentation

**REZICS documentation serves development first.** Design it for AI agents working in the
repository. The public handbook publishes the same material. A product guide explains a
user journey. Keep the rules that govern that journey with the code that implements them.

## Write for a change

An agent arriving at a section from search needs enough context to act. Name the behavior
and the owner. Link the implementation or public entry point. Explain what must hold, when
it can fail and which observation would expose a mistake. Keep one authority for each rule.
Link to the exact section instead of repeating the rule elsewhere.

Choose the subject of a sentence by who acts.

- **Contract.** Name the role or component. A contributor submits a report. Content checks
  each referenced release. The comparison includes only reports visible to the reader.
  Use `user` only when the distinction between roles has no effect on the rule.
- **Procedure.** Address the agent doing the work with a direct verb. For example, trace a
  withdrawn report from [disclosure](../../services/kernel/src/content/benchmark-reports/disclosure.ts)
  to the [comparison view](../../apps/web/src/benchmarks/README.md).
- **Product guide.** Address the person following the steps as `you` where it helps.
  Name other actors explicitly, especially when they control visibility, consent or spending.

Keep the [handbook entry](../README.md), navigation and default search focused on the product
model, owner contracts and development workflow. Generate links for agents from those same
documents. Keep public instructions for agents *using the product* with the
[product tools](../../examples/agents/README.md).

## Instruction layers

| Change | Owner | What belongs there |
| --- | --- | --- |
| Always applicable instruction | [AGENTS.md](../../AGENTS.md) | Short defaults and links |
| Procedure selected by task | [Workflow skill](../../.agents/skills/rezics-workflow/SKILL.md) and this directory | How to deliver, verify and release |
| Product intent and common meaning | [Product model](../product-model.md), [architecture](../architecture.md), [scope](../scope.md) | Boundaries, shared invariants and exposure |
| Area outcome | [Area brief](../areas/README.md) and its capabilities | Acceptance and dependencies |
| Open assignment | [Task index](tasks/README.md) | Current remaining outcome and next evidence |
| Temporary progress | Active conversation or local notes | Worktree, revision, observations and return path |

Use the maintainer’s current instruction first. Keep the opening context small. Load only
the relevant owner sections and examples. Retire obsolete rules and references in the same
change. Where a constraint has one deterministic remedy, enforce it once at the boundary.

## Documents

Choose a home by the question the reader needs answered. A single feature can have more
than one audience. Keep one copy of each rule.

- **How does it fit together?** Use [How REZICS works](../README.md) and the
  [product model](../product-model.md). Explain what remains possible when one service
  goes away. For a new indexed domain name a comparison that works from existing data.
- **What is the contract?** Use the domain document or module README. Group a large family
  under its own directory with a short entry page, as in [Library](../library/README.md).
  Separate open questions from adopted behavior. Remove superseded proposals.
  Refer to code for signatures. Preserve identifiers and anchors consumed by tooling.
- **How do I operate it?** Keep commands with the application, service or [release owner](../../tools/release/README.md).
  Share only safe examples. Keep machine state, credentials and recovery files off the site and out of Git.
- **How do I use it?** Put a complete journey in [products](../products/index.md). Use a
  guide to connect steps that already have their own article. Keep interface labels, consequences,
  available alternatives and actual release limits close to the decision.
- **Why this decision?** Link the evidence from the adopted rule. Keep research and measured
  observations identifiable as such. The [handbook](../../apps/handbook/README.md)
  publishes all tracked Markdown in `docs/`. Its reference directories also include workspace
  READMEs and their `docs/` articles. Use the dedicated research and performance directories to
  find studies.

### Owner documents

Keep contracts, runbooks, module READMEs, skills and acceptance briefs tracked and current.
If a topic moves, update Markdown links, budgets, scripts and consumers together.
Retain independent evidence and the original meaning of a recorded observation.

After incident review, keep only lessons that change a future action. State the trigger, action and observable result
in the existing owner document. Preserve useful evidence separately and replace superseded instructions.

Use the [conversion README](../../packages/conversion/README.md) for source mapping and value fidelity. The [importer README](../../services/importer/README.md) owns acquisition, native
proposals, vocabulary publication, independent native reads and their costs. The capability owner document owns the
acceptance story and evidence limits. Link those contracts from adjacent owners.

### Research

Keep a study when it supplies evidence that an owner cannot express as a rule alone. A useful study
might compare how two publications identify an edition, reproduce a query with missing results or
show a concurrent write that breaks a proposed invariant. [Research by question](../research/README.md)

Write `docs/research/<topic>/<question>.md`. Follow the title with a standalone
`[Current contract](../../owner.md#section)` link to the owning document. The directory reads
that same link. Describe the source, conditions and limits of what it demonstrates.
[When to commission research](agent-conduct.md#research)

Adopt the decision in the owner document. Keep independent examples or measurements that can
still change a future decision. Delete duplicate proposals, progress notes and obsolete cases,
and update everyone linking to them. Keep raw runs in `.temp/`.

### Task notes and state

Write reusable assignments in the [task index](tasks/README.md). Keep working notes, screenshots and raw runs untracked in `.temp/`.
Give workers the owning section or required facts in their brief. Store reusable decisions in the owner document.

### Budgets

File and directory caps come from [documentation budgets](../../docs/budgets.json). The baseline records over-cap
paths or globs. Use `bun scripts/docs-check.ts --update-baseline` to lower exceptions as files
shrink. Once an article fits its cap or is gone, remove its exception so the ordinary budget
applies. An increase requires a `Budget-Raise:` commit trailer explaining why.

Mark generated text with standalone `<!-- generated: path -->` and `<!-- /generated -->` lines outside examples.
The enclosed content must match its source bytes.

### The documentation check

`bun scripts/docs-check.ts [--changed <base>]` reports caps, owner links, relative targets,
headings, generated text and tracked `.temp/` files. The changed check includes incoming
links to edited documents. Research and measurement pages use the same link rules as other pages.
A smaller size exception is informational until the next baseline update.

Use [brief preflight](delivery.md#brief-preflight) for assignments. Keep temporary state,
absolute checkout paths and claims of authority derived solely from research out of briefs.

### Local operating state

Keep session identities, active worktrees, credentials and raw runs out of owner documents.
Start new assignments from current contracts and relevant evidence. Carry the next open
decision in the [existing handoff](ownership.md#continuation-after-a-checkpoint).
