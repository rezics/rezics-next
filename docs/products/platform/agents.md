---
title: "Agent tools"
description: "Use an assistant to compare sources, look up a Subject or prepare a private draft."
---

An assistant can use REZICS through a local command-line tool or a compatible
Model Context Protocol (MCP) client. The host decides which tools to offer.
A connected assistant can act only within the access you give it. A bot that
needs its own identity uses an [automated account](automated-accounts.md).

## Start with one selection

In Web, [ask about a passage or selected entries](agent-handoff.md). Read the exact
prompt, send it to your assistant and paste the response back. You can revise, keep
or decline suggestions before applying them. Try [reordering part of a list](../personal/collections.md#ask-your-assistant-to-arrange-entries)
or [checking evidence](../knowledge/analytics.md#ask-an-assistant-about-the-evidence).
The assistant needs only the material you choose to share.

## Connect an assistant you use regularly

Open **Settings → Account → Connect my assistant**. Choose a task to see what the assistant
could read. For example, reviewing a year of completed reading can use progress alone.
Comparing your scores needs a separate rating permission. Each example requests one read
permission for a whole area of your account. You can [inspect the available tools offline](../../../examples/agents/audit.md#preview-a-read-only-connection)
before copying a command. Selecting a task on the Website leaves your connections unchanged.
[Name a connection](../../../examples/agents/personal.md) in a trusted host and check
its request in Account. Choose one request, eight hours, one day or up to ninety days.
Reading a page, changing a record and checking the result can take several requests.
Review [which tools and records](../../../examples/agents/approval.md) the host will
allow. The account grant limits the connection. The host can restrict a task further
to one notebook or one exact edit. Keep both approvals outside the assistant's reach.
For an interactive session, you can [review each call](../../../examples/agents/live-review.md)
in your own terminal. Check the proposed arguments and effect. Press Enter to decline a call.

If you enabled the local activity log, review recent tool calls on that host.
In **Account → Security → Devices and sessions**,
match the connection by its session ID to remove a permission or end the session.
Ending a connection cannot recall data you shared or undo work already submitted.

## Decide what the assistant needs

| Task | Access to enable |
| --- | --- |
| Prepare text or inspect an exported conversation | Local tools can work without connecting to REZICS. |
| Find a Web start or open a Desktop workspace | Ask for the available destinations. Opening one still uses your ordinary sign-in. |
| Compare a Markdown draft with an external edit | Give [Local Editor](../applications/local-editor.md#headless-markdown-session) access to the original and one new copy. |
| Look up a model release or check a credit | Connect to REZICS for public [Catalogue](../knowledge/catalogue.md) reads. |
| Review your own notebook | Connect your account with read access. |
| Find citations affected by a revision | Give the host read access to the [citing note and both versions](../../../apps/web/public/agents/skills/rezics-knowledge/SKILL.md). Review each repair separately. |
| Keep checked findings together | Approve the selected references and destination [research table](../../capabilities/knowledge/research-table.md#keep-findings-from-a-personal-agent). Creating or revising a table needs its own permission. |
| Suggest a status for several books | Choose a [numbered selection](agent-handoff.md#suggest-a-shelf-status) or share a private proposal made with read access. Preview the entries before confirming. |
| Resume a book or export Library records | Choose Library explicitly. Approve the receiving host separately before exporting private records. |
| Review [a year of reading](../../capabilities/library/reading-report.md#read-one-page-with-an-agent) | Allow progress reads. Add Library reads for plans or holdings and rating reads to compare scores. |
| Combine [private labels](../../../examples/agents/labels.md) | Allow Library reads and label changes. Check the selected books and both labels before moving any assignments. |
| Compare books on [your own criteria](../../../examples/agents/ratings.md) | Allow rating reads. Add rating writes to save personal questions and answers. Voting on shared questions needs separate approval. |
| Save a private note | Allow draft changes and choose the notebook. |
| Check a series for possible gaps | Approve the [series review](../personal/collections.md#review-a-series) and inspect each edition before adding it to Read next. |
| Review new work since the last visit | Choose a [watch list](../../../examples/agents/watch.md) and review each source separately. For a saved book, take the last completed revision number to **Catalogue changes** in Library. |
| Find the next volume after a finish | Start a [reading recipe](../../../examples/agents/workflows.md#find-the-next-volume-after-finishing-a-book) before the next finish. Check the suggested edition and confirm each addition to Read next. |
| Continue an interrupted cleanup | Use the [task desk](../../../examples/agents/task-desk.md) to check decisions, handle an item yourself or assign another assistant. |
| Publish an approved selection | Use a [separate publishing host](../../../examples/agents/README.md#publish-as-a-designated-author) and review the exact author, content and destination. |

Ask the assistant to list the tools available in this session. Start with read
access. Keep credentials in the trusted host and out of prompts. A model can see
what you supply and what its tools return, even when a tool works on local data.
Remove private details before sending an excerpt to a remote model.

The [host guide](../../../examples/agents/README.md) explains how to inspect an operation,
choose the account and restrict a session. Browser, [REZICS Library](../applications/library.md) and Vault have separate
approval steps. A general REZICS connection cannot unlock them.

## Choose a model

Use your own assistant or an available [browser model](../../capabilities/knowledge/ai.md#choose-a-provider).
Platform Agent requires individual early access. It can prepare a book plan, compare
matches, introduce a book, tune a feed or arrange selected List entries. Check the
prompt and maximum price before approving each paid request. A personal connection
cannot spend funds or read your Wallet. If an answer is interrupted, check the original
quote in [Wallet](../economy/wallet.md) under **Hosted AI usage** before starting another request.

## Compare two answers

> Compare the two replies in my selected exchange. Check which model release
> produced each one. If the export names only the app, leave the model unknown.
> Prepare a private note and show me the draft.

Check the original prompts and follow any proposed links to the model entries.
For a durable citation, choose the exact version and message in a published
[Conversation](../personal/conversations.md). Publishing a transcript and sharing
the [note](../personal/knowledge.md) that cites it are independent decisions.

These tools are in development. The connected service checks access for each
action. For a question about tabs you already have open, see
[REZICS Browser](../applications/browser.md).
