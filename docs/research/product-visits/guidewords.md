# What does the link promise?

[Current contract](../../capabilities/zones/configuration.md#rename-or-remove-a-path)

**Review the words and the destination together. Let the author decide whether
to change either.** A walking club replaced a bus shelter stop with Market
square. In the mounted guide I repaired the old heading, saved and checked as a
guest. Home still offered “Bus shelter”. A fresh signed-out visit followed those
words to Market square. The [anchor check](zoneanchors.md) was correct about
the address. It could not tell a walker where to wait.

## What a reader can tell before following a link

[W3C’s explanation of WCAG 2.4.4](https://www.w3.org/WAI/WCAG22/Understanding/link-purpose-in-context.html)
allows purpose to come from the link or its programmatically associated context.
A walker tabbing through our grid hears the individual links. The block ID, URL
and destination heading visible to the editor do little for someone deciding
what to open. Check the actual source page. A matching string alone would be
poor evidence of accessible wording.

In [Obsidian’s help on link display text](https://obsidian.md/help/links#Change%20the%20link%20display%20text)
I selected the section on changing display text and compared its two rendered
examples. It separates wording for one occurrence from an alias reusable for
a note. This is the useful distinction for a guide owner. Changing “Bus shelter”
on Home should leave the other links and the destination’s own name untouched.
I visited the public manual, without editing a vault.

## What a path transformation preserves

[Docusaurus’s Markdown guide](https://docusaurus.io/docs/markdown-features/links)
distinguishes a URL from a file reference resolved by its loader. In the narrower
[3.8.1 asset-link transformation](https://github.com/facebook/docusaurus/blob/v3.8.1/packages/docusaurus-mdx-loader/src/remark/transformLinks/index.ts#L94-L116)
([MIT](https://github.com/facebook/docusaurus/blob/v3.8.1/LICENSE)), the replacement
anchor keeps the child nodes while constructing its address. In
[MkDocs 1.6.1](https://github.com/mkdocs/mkdocs/blob/1.6.1/mkdocs/structure/pages.py#L321-L337)
([BSD-2-Clause](https://github.com/mkdocs/mkdocs/blob/1.6.1/LICENSE)), a tree pass
updates the address attribute on an existing link. The [URL parser](https://github.com/mkdocs/mkdocs/blob/1.6.1/mkdocs/structure/pages.py#L382-L400)
records a self-reference to an anchor only when a fragment has content. I read
the versioned sources without running either generator. For a Zone, a trailing
`#` addresses the page top. An empty `?focus=` cannot confirm a heading.
Preserve the original spelling when editing only the words.

## When renaming would make the guide worse

On the first guide, I chose **Use destination name**. A fresh visit now offered
“Market square” and opened that heading. In a second guide, two occurrences
say “Where to catch the last bus”. One should reach a particular stop and
the other opens the full return page. For the first I **kept** the question
because it explains why to visit that same heading.
Changing both to the heading would erase the reason to open the guide and could
misdescribe the second link. Compare positions and destinations before changing
one. Duplicate wording is a cue to read in context.

The [editor](../../../apps/web/src/features/zones/editor/guide-review.tsx) offers a
one-time copy of a suitable name or a manual edit. The guest comparison asks
whether each reader receives the same text for a given occurrence and target.
It does not grade the relationship between those two strings or certify the
author’s advice. The reader’s own session still controls what opens.

## Read the result in context

In **Guide links**, change one grid entry in the draft, save, check all pages
as a guest and return to the repaired row. Open its source page, follow the link
and go Back. On the phone I could read the two identical links together here.
I changed only the second to “Directions for the trip home”, retaining its French
translation and exact address. The editor stayed open in its original tab.

The guest check compares localized wording within the two reads it already
makes per admitted path. Even when the heading exists, an alias can expose
a different heading name to guests. In that case the address still opens and
the wording stays unconfirmed. A changed revision retires the whole review.
Reload before relying on it. For a guide that cannot run this check, a draft
comparison alone gives no evidence of guest access.
