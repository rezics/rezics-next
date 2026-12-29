# Conversation archives and portable files

Use the same package in a browser worker and in a local CLI. These functions operate on supplied data. They use no account, filesystem or network access.

- `readConversations(files)` accepts local File objects. Inspect global warnings for skipped files and records, then each item's warnings before selecting a branch. The optional currentId points to the visible message for ChatGPT's current node. The optional media array is separate from the [native record](../../docs/capabilities/knowledge/conversations.md). A retry starts a fresh read.
- `findArchiveTurns(items, { query, phrase, day })` takes one read's items. Use empty strings for unused fields. Query matches a title or source. Phrase matches literal visible words on any branch with whitespace collapsed and case ignored. Day matches the message timestamp in the runtime's local time zone as `YYYY-MM-DD`. Undated turns require a blank day. Results give a zero-based item index and, when phrase or day is set, a zero-based turn index.
- `archiveOccurrences(message, phrase)` returns normalized visible text, match length and non-overlapping UTF-16 offsets, or undefined for no match. Resolve only the opened turn. Keep these positions local to the read.
- `writeConversation(record, format)` validates one reviewed record and returns bytes. Use projectConversation to select and anonymize first. The writer has no access to the archive or media. Callers decide which separate files to include. Never add original media to an anonymized or redacted copy.

## What the reader recognizes

Standalone files use the [Document importer](../document/src/conversation-import.ts), including speaker Markdown, Codex JSONL, ChatGPT, Claude, Gemini contents, chat completions, Telegram, Discord and native JSON. Array members are processed individually. Standalone filenames need no provider prefix.

The [ChatGPT ZIP](https://help.openai.com/en/articles/7260999-exporting-your-chatgpt-history-and-data) can contain conversations.json or [numbered shards](https://github.com/daugaard47/ChatGPT_Conversations_To_Markdown/issues/14) such as conversations-000.json. Read these in numeric order. Ignore the HTML viewer and unrelated files. Hidden nodes transmit ancestry without their text, tool payloads or attachments.

For visible ChatGPT assistant replies with text or multimodal text, keep the message from `content.parts`. Warn once per conversation if any branch supplies a nonblank string in `metadata.writing_blocks.content` or `metadata.writing_blocks[].content`. Keep that separate text out of the transcript and diagnostics. Empty, missing and unrecognized fields tell us nothing about revisions. [One export comparison](https://community.openai.com/t/data-export-regression-edited-writing-block-content-and-branch-ordering-metadata-missing-from-new-exports/1440692) reports the first path and a later file without it. The array form is a defensive case. Neither form establishes that the text changed or which draft someone used.

[DeepSeek conversations.json](https://github.com/Tsunamistr/deepseek-viewer) uses parent links and typed fragments. Keep REQUEST and RESPONSE fragments from each node in order. Omit THINK and other internal content. A child continues the last visible turn in its parent node.

A [Grok export](https://github.com/NinZine/chat-converter#inputs) stores conversations in prod-grok-backend.json. Only the top-level conversation list enters the reader. The [response IDs and selected leaf](https://docs.rs/majestic/latest/src/majestic/schema.rs.html) restore parent links. Keep human and assistant messages, available model labels, times and web references. Skip reasoning traces, tools and separate account records.

Pass `{ provider: 'perplexity' }` as the second argument to `readConversations` to attribute each selected Markdown or text file to Perplexity as a single answer. Its headings remain in the answer. This explicit choice does not identify a particular model. Use automatic detection for speaker transcripts and archives.

In Google Takeout, select [My Activity and Gemini Apps](https://support.google.com/gemini/answer/16920332?hl=en). The archive reader recognizes MyActivity.json and MyActivity.html in the Gemini or Bard folder or ZIP root, including [Traditional](https://support.google.com/gemini/answer/16920332?hl=zh-Hant) and [Simplified Chinese](https://support.google.com/gemini/answer/16920332?hl=zh-Hans) product and activity labels. For a different archive filename, extract and choose the activity file directly.

Each [prompt with an HTML answer](https://support.google.com/gemini/thread/445018799) is one exchange. The [HTML activity layout](https://github.com/kenn-io/agentsview/issues/2947) uses a timestamp between prompt and reply. Only group exchanges within a file when an explicit Gemini chat URL and unambiguous timestamps establish the thread and order. Keep unlinked activities separate. Skip unrelated services and empty events. Keep an unfamiliar activity title with a recorded answer for review under an unknown speaker. Date formats without clear time zones can lose timestamps. An activity log may lack some replies or branches.

## Bounds and recovery

| Input                                             | Per read                                                                                  |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Selected files and conversation files inside them | 128 selections, 512 conversation files                                                    |
| ZIP directory                                     | 20,000 entries and 8 MiB per ZIP, UTF-8 paths, ZIP32 stored or deflated                   |
| Conversation file data                            | 32 MiB per file, 128 MiB combined, measured at the larger of compressed and expanded size |
| Records                                           | 10,000 source records, 8 MiB per conversation import, 64 MiB of retained native records   |
| HTML                                              | 500,000 opening angle brackets and 80 levels of elements per parsed fragment              |
| Local media                                       | 128 references per conversation, 8 MiB per file, 32 MiB combined                          |

A corrupt member, wrong checksum, encrypted entry, unsafe path or duplicate path cannot select another member. No files are unpacked to disk. For large or multipart archives, extract the individual data files and select smaller batches. Media must be explicitly linked to visible turns and present in the same ZIP. Missing or ambiguous files leave the text available for review.

## Output fidelity

Native JSON preserves the exact record. JSON Lines starts with the record fields other than messages and continues with one native message per line. In a batch ZIP, each conversation folder may hold conversation.json or conversation.jsonl plus a media.json array of messageId, name and type entries up to 64 KiB. Each must match a retained message and a direct sibling named media-1.png through media-128 with a matching file signature and MIME type. Recognized extensions are png, jpg, gif, webp, wav, ogg, mp3 and mp4. File signatures identify types only. Retained media can contain personal metadata.

HTML, Word, Markdown and plain text are reading copies. They show message IDs, parent and reply edges, generation details and citations. HTML uses inert text, explicit HTTP(S) links and print styles. The Word package stores URLs as text without external relationships. Code, lists and tables use the target format's available structure. Formulas retain TeX source. Complex cell spans, text styles, footnotes and spoiler visibility may differ. Use JSON or JSON Lines to reopen a selection without losing structure.

### Reading the standalone HTML

Open the file offline. It follows the system light or dark setting and uses installed Manrope and Geist Mono faces when available, with system fallbacks. The embedded stylesheet mirrors [REZICS colors and fonts](../ui/src/styles.css) and [reading typography](../editor/src/prose.css) without loading scripts, web fonts or images. Code wraps visually. Scroll wide tables sideways to compare the remaining columns.

Hover or focus a spoiler to read it. Its text remains in the file, in copied text and in print. Remove sensitive text before export. Printing uses a light page and gives tables the full printable width.

[Pandoc 3.6.4’s HTML stylesheet](https://github.com/jgm/pandoc/blob/3.6.4/data/templates/styles.html) ([GPL v2 or later](https://github.com/jgm/pandoc/blob/3.6.4/README.md#license)) scrolls tables horizontally, reduces body type on narrow screens and sets separate print rules. Keep scrolling local to each table on screen. Retain the REZICS reading size on phones and narrow the margins instead.
