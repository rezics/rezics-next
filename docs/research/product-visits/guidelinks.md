# Which landing should a visitor open?

[Current contract](../../../apps/web/src/settings/profile.md#recommend-a-guide-page-or-section)

A field school tells visitors where to collect a bicycle after the ferry. In the
[routed guide](../../../apps/web/src/stories/zones/reader/guidebook.stories.tsx),
both *Island ferry* pages have an *After landing* heading. Only the western
route points to the red boathouse. A curator can find that instruction on the
sixteenth page, expand the match and copy its link. Profile Links used to reject
that link. Removing the section let the address through as a website without
checking whether anyone could reach it.

## What makes a section link trustworthy?

[GitHub’s section links](https://docs.github.com/en/get-started/writing-on-github/getting-started-with-writing-and-formatting-on-github/basic-writing-and-formatting-syntax#section-links)
let a reader obtain the anchor from a rendered heading. GitHub documents how
identical anchors acquire a numbered suffix and why editing or reordering
headings can break old links. Keep the convenience of copying at the result.
Inferring the destination from translated heading text would be especially
misleading here. Both ferry headings would match.

In [MkDocs 1.6.1](https://github.com/mkdocs/mkdocs/blob/1.6.1/mkdocs/structure/pages.py),
the page code records outgoing anchors by destination file. It checks them
against the anchors found on that page and logs missing targets. A page that
has no rendered anchor inventory can be skipped. I read the code under its
[BSD two-clause license](https://github.com/mkdocs/mkdocs/blob/1.6.1/LICENSE).
Apply the page and anchor check at the moment a recommendation will appear.
When the destination cannot be checked, a profile can withhold the link and
let a reader retry. These observations come from the published manual and
source. The ferry example uses fictional REZICS data.

## What should survive a change?

Use the localized primary path from [Find in guide](../../capabilities/zones/reading.md#find-a-passage-in-a-guide).
Show the path beside the heading, page title and guide name. Someone checking
the same two titles can see which branch to choose before opening it. A profile
editor confirms one of five public links. The recommendation follows changes
to that page and section ID. It does not capture the text or freeze a revision.
If a replacement uses a different ID, even with the same heading, the saved
link disappears from the visitor list until the curator repairs it. A retained
alias, a readable unlisted guide or a different heading cannot supply the answer.

**When to link the page instead.** A volunteer sends new students to a workshop
schedule. Each week has fresh headings. If the promise is the current schedule,
choose the whole page so removing last week’s heading leaves the link useful.
For a specific historical statement choose an [exact publication](onepublication.md).
A guide owner could rewrite the passage without changing its ID.
