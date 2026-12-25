# Which questions can product owners investigate in parallel?

Open proposal for [Before assigning work](../development/delivery.md#before-assigning-work)
at `d414dea790836`. The existing rule already separates discussion from implementation.
The decision here is how early a manager can open several discussions and what each owner needs.

## Recommendation

Start independent questions together as soon as the owner can investigate the actual case and
recommend a course of action without waiting for another answer. Preserve the observation, the
tension behind it and any uncertainty in the original suggestion. Give the owner the relevant
example or entry point. Let them discover where the cause lives. Read each complete answer as
it arrives and continue with that owner while unrelated investigations run.

A useful test for a fresh conversation is whether someone with the project and this message
could explain **what decision their answer would change**. A link may supply the missing case.
A correction to a previous choice belongs with the person who made it. If two questions turn on
the same decision, keep one owner and put both cases in front of them. For example, hiding the
heart icon and removing the ability to revisit liked works have different consequences. Ask
which actions need to remain possible before assigning changes to individual screens.

## Two examples from the project

**File generation.** A proposed move to browser-side EPUB creation raised a wider question.
Which work does the server perform even when nobody downloads a book? At the time, the OPDS
directory built an archive to check eligibility. Moving the download button alone would have
left that work intact. Commit `47aba4a4bcf17` separated directory admission from packaging and
added browser generation. External readers still needed a direct download. See
[where to generate files](../architecture.md#where-to-generate-files).

The manager could have opened the discussion this way.

> A reader browses a shelf and might export one book. I suspect packaging costs us CPU.
> Could we send the ingredients to the browser? Follow what happens before and after the
> click, including an external reader. What would you change first and why? Discuss only.

**Search.** Eight independent UX investigations started within about 16 seconds of each other.
Their first turns ran for about 32 minutes in aggregate over 5 minutes 21 seconds of wall time.
This measures overlap. There was no serial control. Each returned fewer than 800 characters
in chat and left over 4,000 characters in its own evidence journal. The final chat message
alone would miss most of the investigation.

One owner found that a person could filter private drafts, switch to global search and press
Escape. The list stayed filtered while the next keystrokes went to global suggestions in the
fixture. The original private query had not been automatically forwarded. That distinction
changed the repair. Commit `6f42eb0629ba5`, integrated in `f9fc618f97019`, restored the
committed list query and scope together on dismissal. See the
[search contract](../../apps/web/src/search/README.md). The observation concerns a fixture,
with no claim about live traffic.

## Scheduling and tradeoffs

The manager can ask about file generation and search concurrently. Within search, cancellation,
the active scope and the next keystroke belong together. An independent investigation needs
no implementation checkout or continuing Goal just to return an opinion. Use the
[existing dispatch routes](../development/delivery.md#visible-dispatch-and-continuity).
When a journal already contains the answer, read it there. A second full report adds little.

[OpenAI's subagent guidance](https://learn.chatgpt.com/docs/agent-configuration/subagents)
identifies read-heavy exploration as a good starting point and notes the extra token cost.
[Worktrees](https://learn.chatgpt.com/docs/environments/git-worktrees) isolate concurrent edits.
They cannot decide a shared product contract. Keep the existing owner for that decision.

Confidence is high that these investigations overlapped and that a short handoff can carry a
substantial finding. Whether preserving the opening question improves decisions over current
briefs remains open. Compare similar upcoming decisions at the same model and effort. Look at
time to a usable decision, missing-context follow-ups, duplicated investigation and rework after
integration. Count a well-supported decision to leave the product alone. If owners repeatedly
need each other's answers or the manager cannot read the results before work starts, combine
the dependent questions or narrow the batch. Neither answer length nor agent count measures
success.
