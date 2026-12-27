# Instructions and documentation

Write for agents developing REZICS. The [handbook](../../apps/handbook/README.md) publishes
the same tracked Markdown. Keep each rule with the owner that can change it.

## Write for a change

Start with the action in the brief. A reader can enter halfway down a page from search.
Identify the actor, outcome and failure that would disprove it. Link the entry point and
the decisive example. Describe a contract in terms of who acts, a procedure with direct
verbs and a user journey with the actual choices and consequences.

For example, [guest Collection search](../search/sources.md#search-within-one-collection)
needs a way to finish after a [direct read runs out](../architecture.md#bounded-operations).
Keep the reader’s promise, [current gap](../areas/search.md#collection-search-at-scale)
and [test case](../areas/search.capabilities.md#guest-collection-search) distinct.
A limit in a plan cannot silently redefine the promise.

## Instruction layers

Follow the [maintainer’s instructions](../../AGENTS.md) first. Keep the entry small.

| Question | Owner |
| --- | --- |
| What always applies? | [Agent defaults](../../AGENTS.md) |
| How do I deliver this change? | [Workflow skill](../../.agents/skills/rezics-workflow/SKILL.md) and [development procedures](README.md) |
| How does the system fit together? | [Product model](../product-model.md), [architecture](../architecture.md) and [release scope](../scope.md) |
| What would establish the outcome? | [Area brief](../areas/README.md) and its capability cases |

## Documents

- **Use a product.** Connect the steps in [products](../products/index.md). Explain release
  limits where they affect a choice. Put agent-facing usage in [product tools](../../examples/agents/README.md).
- **Change behavior.** Keep cross-module decisions in the domain contract. Put the algorithm,
  cost, failure recovery and commands near the code. Link code for signatures and the
  [release owner](../../tools/release/README.md) for deployment.
- **Explain a decision.** Link the evidence from the adopted rule. Separate a measured result,
  a projection and a proposal. Retire superseded instructions in the same change.

### Owner documents

Keep one page when several sections answer the same task. Split when a different decision,
caller or owner needs an independent entry. A family such as [Library](../library/README.md)
uses a short task directory. Link the relevant section. Avoid a chain of indexes.

Place the product contract and acceptance links in the nearest module README introduction.
[Source lookup](../../scripts/guide.ts) surfaces `docs/` links in that introduction and
prioritizes links in the paragraph or table row that names the exact caller. Check the original task wording and source path. Fix the first misleading entry.
When moving a topic, preserve public paths and referenced anchors, update links, budgets,
scripts and consumers, and retain independent observations with their original meaning.

For example, [conversion](../../packages/conversion/README.md) owns value fidelity.
[Importer](../../services/importer/README.md) owns acquisition, proposals, publication,
independent native reads and costs. The [brief](../areas/imports.md) owns acceptance.

### Research

Keep evidence that could still change a decision. In `docs/research/<topic>/<question>.md`
follow the title with a standalone `[Current contract](../../owner.md#section)` link.
The [directory](../research/README.md) reads that link. Explain the source, conditions
and limits. [When to commission research](agent-conduct.md#research)

After an incident, keep the trigger, corrective action and observable result at the owner.
Enforce a deterministic remedy once at its boundary. Keep useful observations separate
and remove duplicate proposals and progress notes.

### Task notes and state

Put open work in the [task index](tasks/README.md). A [brief](delivery.md#brief-preflight)
links the rule and describes the evidence needed. Omit absolute paths and temporary state.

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

### Local operating state

Keep session identities, active worktrees, credentials and raw runs out of owner documents.
Start new assignments from current contracts and relevant evidence. Carry the next open
decision in the [existing handoff](ownership.md#continuation-after-a-checkpoint).
