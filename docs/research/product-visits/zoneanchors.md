# Did the guest reach the bus instructions?

[Current contract](../../capabilities/zones/configuration.md#check-a-whole-guide)

**Keep a page result separate from every link to that page.** The Saturday walking
club moved its meeting point from a bus shelter to the market. In the original
editor, every saved page opened. On a phone the shelter link showed a missing
heading immediately above a successful main path check. A second link used the
old path to the walk. The owner could read both pages and still had no guest
evidence about either precise destination.

## What survives a rename

I followed the direct link beside [Heading IDs in Docusaurus](https://docusaurus.io/docs/markdown-features/toc#heading-ids).
It added `#heading-ids` to the address. Their guide explains why generated IDs
can change with wording and why explicit IDs need to stay unique. A translation
of “Market square” should preserve the Zone node ID. Replacing that node, or
changing a level-two heading to ordinary text, needs a fresh check. Comparing
translated titles would also confuse two stops with the same name.

I opened the [MkDocs validation examples](https://www.mkdocs.org/user-guide/configuration/#validation).
They distinguish an anchor missing on this page from one missing in another file.
The [1.6.1 implementation](https://github.com/mkdocs/mkdocs/blob/1.6.1/mkdocs/structure/pages.py#L250-L297)
([BSD-2-Clause](https://github.com/mkdocs/mkdocs/blob/1.6.1/LICENSE)) collects IDs
during Markdown rendering, keeps the original spelling of references and skips
validation when the destination lacks a rendered set. A guest read that is still
preparing cannot establish a missing heading either. A single set of IDs can answer
several questions about one path, but an owner still needs each referring block
and grid position to correct one occurrence.

I selected [Use relative links in GitBook](https://gitbook.com/docs/guides/docs-workflow-optimization/quick-tips-to-improve-your-technical-writing-workflow-in-gitbook#use-relative-links)
and saw the matching hash in the public address. The guide describes picking
an anchor or page by name and maintaining references across moves. That supports
choosing the replacement from the reader index. It gives no guarantee about an
old URL pasted into a grid or about guest permissions. These were public reading
visits and source inspection. I did not edit a hosted project or run a generator.

## The decision that changes

Suppose `/guide?focus=route` and `/guide#section-after` both target a page that
opens. If the admitted document contains the river heading and lacks the bus
section, one read establishes a hit and a miss. Repeating the read per link
would add cost and could compare different versions.

Now change just the first address to `/trail?focus=route`. The saved configuration
retains `trail` on that same page. A curator can withhold an individual alias.
Reusing the primary result would now turn a closed path into a confirmed link.
Check the actual retained path once and require its primary and alias to agree
with the saved page. A Section continuation is different again. Only navigation
primaries render there, so offer to replace its alias even when the grid link works.

One more reversal came from the mounted walking club example. A guest could
open the return page, but the section containing its inbound link was omitted
from the guest view of the walk. Certifying the destination alone made this
reference look usable. Require the same source occurrence too. Keep an
unrecognized query unconfirmed and leave the author in control of each repair.

The [earlier draft review](guideimpact.md) remains useful before saving. The
[guest pass](../../../apps/web/src/features/zones/editor/model.ts) adds evidence
about destinations in one locale and revision. It cannot prove a reader saw the
link, that the advice is still correct, or that access will hold tomorrow.
