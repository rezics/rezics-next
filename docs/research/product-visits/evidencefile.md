# Which estimate supported the claim?

[Current contract](../../../apps/web/src/knowledge/public-reading.md#research-a-claim)

Two editions give the result as 12% and 2%. The title is unchanged. Both
passages are called `result`. A reader who checks whether the estimate cleared
10% needs to keep two opposite assessments. A quotation alone could look
like a transcription error. A link to today's paper could make the first
assessment look wrong.

In Research, add the current passage alongside the original and assess it
separately. Select the two citations and choose **Preview report**. Include
the two observations. Each belongs beside its own publication date, version
status and exact address. The report records when those checks finished.
A reader can revisit both addresses even if the current selection changes
again, subject to public access.

## What survives the trip

I read the public manuals and inspected Zotero's editor source. The comparison
covers documented behavior. I did not use third-party accounts.

| Operation | Useful precedent | Where the analogy stops |
| --- | --- | --- |
| [Zotero notes and Markdown export](https://www.zotero.org/blog/zotero-6/) | A dragged annotation can retain a citation and a way back to the passage. The route back matters after the words leave the library. | A PDF page link assumes a reader with access to that attachment. Here the route needs the exact public revision, publication, digest and optional block. Matching titles and page labels cannot substitute for them. |
| [Hypothesis annotation export](https://web.hypothes.is/help/exporting-and-importing-annotations/) | Choose whose annotations to take, see the count and download or copy the result. Plain text travels independently of the application. | Hypothesis needs JSON to import annotations back. A Notes memo cannot recreate annotation identity, replies or a public discussion. |
| [Obsidian Web Clipper highlights](https://obsidian.md/help/web-clipper/highlight) | A template can use just the highlights. The whole article need never become the note. | Even a highlight can contain a concealed answer. Keep only the locator and writing the researcher explicitly chose. |

Zotero [7.0.15, AGPL-3.0-or-later](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/editorInstance.js#L1-L23)
[formats notes through a Markdown translator for the clipboard](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/editorInstance.js#L92-L108).
The [annotation template](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/editorInstance.js#L1508-L1540)
works with separate fields for the highlight, comment and citation. That
separation lets us ask a narrower question. Should the observation about
the correction travel with this particular citation? The public source
link never depends on the answer.

## A smaller report can change the meaning

The [existing public list](claimbook.md) can select the index and errata
from three entries called *Translation notes*. The third cites an imprint
in the same revision as the errata. Suppose a conclusion refers to the
imprint and the researcher chooses just the first two. Attaching the full
conclusion would imply it rested on those two readings. Offer it only with
all sources checked and selected. Even then, let the reader omit it.
The claim and each observation have separate choices, initially off.
Review free text for references to omitted material.

Keep sharing and drafting separate. The existing public Markdown carries
addresses and no interpretation. [Notes import](../../../apps/web/src/knowledge/memo-import.md#reading-untrusted-sources)
keeps Markdown with link targets literal. The new plain report puts each
address on its own line and includes version outcomes. A failed current
lookup is recorded as unknown. A failed exact reading leaves only its
number and the reason for exclusion. Neither failure establishes retraction.
A separate editorial notice needs its own checked citation.

For a writer ready to save all sources with managed references, **Continue
in a private note** is the better choice. A [visitor copy](visitorfile.md)
provides the delivery model for a portable report. One UTF-8 file can become
one private memo after review and a separate save. Its addresses are text.
The comparison address can open the selected publications again. It cannot
reconstruct the private writing, and the local copy can persist after a
withdrawal.

## Returning to the memo

In the mounted Web example I downloaded the index and errata with only
the second observation. On desktop and phone I imported the file into
Notes, saved it, checked the receipt and found it under **Recent memos**.
Both exact addresses and the comparison address survived. The public
Markdown stayed identical. A simulated clipboard refusal and blocked
download each selected the whole report for manual recovery. The visits
used synthetic publications and an in-memory Notes account.

Research already checks up to four sources. Preparing the report adds no
lookups. It makes a bounded pass over the choices and checks the resulting
text through the same memo reader used for visitor files. Long addresses
make a phone preview harder to scan. Placing the delivery controls first
pushed the disputed observation below the fold on a 390 px screen. Showing
the revision and locator beside each choice kept the two readings visible. When a combined address
does not fit, retain the individual links. An interrupted copy or blocked
download leaves the reviewed text available for manual selection.
