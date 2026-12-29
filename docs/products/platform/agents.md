---
title: "Agent tools"
description: "Use an assistant to compare sources, look up a Subject or prepare a private draft."
---

An assistant can use REZICS through a local command-line tool or a compatible
Model Context Protocol (MCP) client. The host decides which tools to offer.
A connected assistant can act only within the access you give it. A bot that
needs its own identity uses an [automated account](automated-accounts.md).

## Decide what the assistant needs

| Task | Access to enable |
| --- | --- |
| Prepare text or inspect an exported conversation | Local tools can work without connecting to REZICS. |
| Find a Web start or open a Desktop workspace | Ask for the available destinations. Opening one still uses your ordinary sign-in. |
| Compare a Markdown draft with an external edit | Give [Local Editor](../applications/local-editor.md#headless-markdown-session) access to the original and one new copy. |
| Look up a model release or check a credit | Connect to REZICS for public [Catalogue](../knowledge/catalogue.md) reads. |
| Review your own notebook | Connect your account with read access. |
| Resume a book or export Library records | Choose Library explicitly. Approve the receiving host separately before exporting private records. |
| Save a private note | Allow draft changes and choose the notebook. |
| Publish an approved selection | Allow publishing and review the exact author, content and destination. |

Ask the assistant to list the tools available in this session. Start with read
access. Keep credentials in the trusted host and out of prompts. A model can see
what you supply and what its tools return, even when a tool works on local data.
Remove private details before sending an excerpt to a remote model.

The [host guide](../../../examples/agents/README.md) explains how to inspect an operation,
choose the account and restrict a session. Browser, [REZICS Library](../applications/library.md) and Vault have separate
approval steps. A general REZICS connection cannot unlock them.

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
