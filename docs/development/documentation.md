# Instructions and documentation

Give each instruction one owner. Keep session openings small and load the owner section needed for the current decision.

## Instruction layers

| Layer       | Content and authority                                                                       | When used                                        |
| ----------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Global      | Repository-wide rules in [AGENTS.md](../../AGENTS.md)                                       | Loaded natively by Codex, Claude Code and Cursor |
| Role        | Role templates and [direct ownership](ownership.md)                                         | Only the assigned role                           |
| Condition   | One mode per fragment under `tools/goal/prompts/conditions/`                                | Only when the condition holds                    |
| Goal        | Outcome, Done when, scope, owner and decisions in `docs/goals/<goal>.md`                    | Goal authoring and native units                  |
| Goal state  | Progress and next actions in the active session, remaining outcomes in the task index       | Active work and handoff                                  |
| Task        | Outcome, paths, acceptance, task decisions and owner sections in the brief                  | Worker opening                                   |
| Reference   | Tracked owner documents, module READMEs, runbooks and skills                                | On demand, by section                            |
| Local state | Private runtime configuration and operating facts                                           | Only for the assigned operation                  |

Use the rendered limits in [Goal defaults](../../tools/goal/defaults.json) and the checked-in [documentation budgets](../../docs/budgets.json).
[Prompt policy](../../tools/goal/README.md#prompts)

### Rules

- Link the instruction owner. Keep durable rules separate from assignment data so the prompt prefix stays reusable.
  Specify the outcome, constraints and evidence. Leave the approach to the owner.
- When models change, test removing one general instruction at a time on [matched work](#measuring-instruction-changes).
  Keep guidance for recurring failures only where it improves results. Preserve project contracts, permissions,
  resource limits and acceptance criteria across models. [OpenAI prompting guidance](https://developers.openai.com/api/docs/guides/latest-model#prompting-best-practices)
- Resolve instruction conflicts before dispatch. The typed task check plan owns required and deferred checks and their
  placement. Condition fragments follow the brief.
- Replace obsolete rules and references in the same change. Keep Done when in the Goal and live progress in the
  native session or short continuation. A unit reads its Goal and linked owner sections on demand.
- When the violation and recovery are deterministic, enforce the rule at dispatch, launch or landing and remove duplicate
  prose. An optional hook can provide earlier feedback.
- A long-lived process reports its active prompt and configuration revisions. Verify rollout separately from editing files.

### Measuring instruction changes

Record each layer's source path, hash and rendered size, plus model, effort and tier in the attempt manifest. Test
rendered prompts. Compare old and new on matched work using the same profile:

- Accepted attempts per attempt, time to first useful source and landed product lines per allowance.
- Opening bytes, on-demand reads and total model usage.
- Questions answered by supplied context and failures involving stale authority, conflicting check plans, lost
  requirements or false completion.

Roll back when acceptance falls by more than five percentage points or landed lines per allowance fall by more than 10%.

## Documents

### Owner documents

Owner documents are `AGENTS.md`, architecture and scope, product and development contracts, Goal definitions, role
prompts, the Goal runbook, module READMEs and the workflow skill. Keep them tracked, budgeted and current. Keep dated
history, private working state and live task identities outside them. Research and reports are evidence. A brief
cites the owner as authority. Runbooks may use temporary paths in command examples.

After incident review, keep only lessons that change a future action. State the trigger, action and observable result
in the existing owner document. Preserve useful evidence separately and replace superseded instructions.

Use the conversion README for source mapping and value fidelity. The importer README owns acquisition, native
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
paths or globs. Lower the baseline as files shrink. A baseline increase requires a `Budget-Raise:` commit trailer giving
the reason. The combined condition limit applies to each rendered prompt and is covered by prompt tests.

Mark generated text with standalone `<!-- generated: path -->` and `<!-- /generated -->` lines outside examples.
The enclosed content must match its source bytes.

### The documentation check

`bun scripts/docs-check.ts [--changed <base>]` reports caps, registry validity, owner-document hygiene, relative
links, generated text and tracked `.temp/` files. It is advisory for Markdown, prompt and Goal-default changes.
Owners decide which findings warrant a change. Baseline shrinkage, untracked reports and links unavailable in historical
reports are informational. Keep original research evidence intact.

Dispatch uses the same policy to check brief size, references to private Goal state or absolute main-checkout paths,
and research presented as authority.

### Local operating state

Keep sessions, panes, worktrees, allowance and account configuration in untracked controller state. Native unit
identities and managed tasks are distinct. Keep only facts needed for the current operation. Start new assignments
from current contracts and selected evidence. Put durable policy and decisions in their existing owner documents.

## Research behind this decision

- [GPT-6 Astra report](../research/prompt-and-docs-architecture-gpt-6-astra.md)
- [Claude Opus 5.5 report](../research/prompt-and-docs-architecture-opus-5-5.md)
