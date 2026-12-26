# Instructions and documentation

Use one authoritative source for each decision. Put the rule where the person changing it
can also find the affected code. Other readers need a route to that rule and an example
appropriate to their task. [Engineering reference](../reference.md)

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

- **How do I use it?** Put a complete journey in [products](../products/index.md). Use a
  guide to connect steps that already have their own article. Keep interface labels, consequences,
  available alternatives and actual release limits close to the decision.
- **How does it fit together?** Use [How REZICS works](../README.md) and the
  [product model](../product-model.md). Explain what remains possible when one service
  goes away. For a new indexed domain name a comparison that works from existing data.
- **What is the contract?** Use the domain document or module README. Group a large family
  under its own directory with a short entry page, as in [Library](../library/README.md).
  Keep proposals separate from adopted behavior, as in [Search](../search/README.md).
  Refer to code for signatures. Preserve identifiers and anchors consumed by tooling.
- **How do I operate it?** Keep commands with the application, service or [release owner](../../tools/release/README.md).
  Share only safe examples. Keep machine state, credentials and recovery files off the site and out of Git.
- **Why this decision?** Link the evidence from the adopted rule. Keep research and measured
  observations identifiable as such. The [handbook](../../apps/handbook/README.md)
  publishes all tracked Markdown in `docs/`. Its reference directories also include workspace
  READMEs and their `docs/` articles. Use the dedicated research and performance directories to
  find studies. Default search favors current guides and contracts.

### Owner documents

Keep contracts, runbooks, module READMEs, skills and acceptance briefs tracked and current.
If a topic moves, update Markdown links, the registry, budgets, scripts and consumers together.
Retain independent evidence and the original meaning of a recorded observation.

After incident review, keep only lessons that change a future action. State the trigger, action and observable result
in the existing owner document. Preserve useful evidence separately and replace superseded instructions.

Use the [conversion README](../../packages/conversion/README.md) for source mapping and value fidelity. The [importer README](../../services/importer/README.md) owns acquisition, native
proposals, vocabulary publication, independent native reads and their costs. The capability owner document owns the
acceptance story and evidence limits. Link those contracts from adjacent owners.

### Research

- Record a report at `docs/research/<topic>-<researcher>.md` and register its path, topic, researcher, state
  (`open`, `adopted` or `rejected`) and owner section in `docs/research/registry.json`. Keep useful reports
  verbatim and out of default context. [When to commission](agent-conduct.md#research)
- Adopt a finding by recording the decision and linking its evidence in the owner document in the same change.
  Move decisions from any report used as a living specification into the owner document and update briefs.
- Delete obsolete reports when deciding the topic, preserving independent evidence. Compare existing research
  variants by their findings and evidence.
- Use structured files for bulk data. Existing reports keep their size. [Documentation budgets](../../docs/budgets.json)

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

`bun scripts/docs-check.ts [--changed <base>]` reports caps, registry validity, owner-document hygiene, relative
links, generated text and tracked `.temp/` files. It is advisory for documentation changes.
Owners decide which findings warrant a change. Baseline shrinkage, untracked reports and links unavailable in historical
reports are informational. Keep original research evidence intact.

Use [brief preflight](delivery.md#brief-preflight) for assignments. Keep temporary state,
absolute checkout paths and claims of authority derived solely from research out of briefs.

### Local operating state

Keep session identities, active worktrees, credentials and raw runs out of owner documents.
Start new assignments from current contracts and relevant evidence. Carry the next open
decision in the [existing handoff](ownership.md#continuation-after-a-checkpoint).

## Research behind this decision

- [GPT-6 Astra report](../research/prompt-and-docs-architecture-gpt-6-astra.md)
- [Claude Opus 5.5 report](../research/prompt-and-docs-architecture-opus-5-5.md)
