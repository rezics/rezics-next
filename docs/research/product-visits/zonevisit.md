# Which link opens the guide again?

[Current contract](../../capabilities/zones/README.md#public-directory)

Keep two destinations on a Zone card. Its title opens the site. The guide link opens
a page inside it. After visiting that page, a reader pressing Back and Enter should
be able to read the same guide again.

## A second page exposed the difference

On the second public window I opened the field note about jumping in a game.
The card said **遊戲手感**, its link said **觀察一次跳躍** and the destination
had that same heading. The current navigation item said **Guide**, derived from
the path. Back focused **遊戲手感**. Even though the reader had the right row,
the next Enter would open the site's home. At phone width the Simplified Chinese
card also returned to the site link. Losing the particular link is easy to miss
when checking only the list of results.

I selected English as the primary language, turned to the next twelve results
and tried the same guide again. With the section address tied to the originating
history entry, Back restored the link at the same height on both screens.
On desktop, Enter reopened the field note. **Discover** from the list brought
back all languages. A second visit through the Products directory reached a
different guide, about reading the space between panels, with the same distinction
between the site's name and the current page.

The language of the interface, a site's primary language and the name displayed
on its card can all differ. An English-language site can supply a Chinese name.
Use one localized noun for a Zone from discovery through ownership. Keep the
author's name and the guide heading intact. In particular, a guide about a
series is still a page, and following the site is separate from joining a community.

## Which navigation belongs to the site?

[Docusaurus sidebar items](https://docusaurus.io/docs/sidebar/items) distinguish
a document in the navigation tree from a reference to it. In the
[3.8.1 breadcrumb component](https://github.com/facebook/docusaurus/blob/v3.8.1/packages/docusaurus-theme-classic/src/theme/DocBreadcrumbs/index.tsx)
([MIT](https://github.com/facebook/docusaurus/blob/v3.8.1/LICENSE)), the current
item uses its label and an unlisted category can lose its link. That distinction
matters when a directory sends a visitor to a subpage. The directory is one way
to arrive. It cannot assert that the author supplied a parent page.

[Read the Docs' flyout](https://docs.readthedocs.com/platform/stable/flyout-menu.html)
offers versions available to the reader and the documentation's available
translations. A reader comparing two versions of the same manual benefits from
that switcher. A Zone directory's language filter tells us only which sites have
a particular primary language. It cannot promise a translation of this page.
Keep the filter on the listing. Show the current [page title](../../capabilities/zones/reading.md#reading-a-site)
from the admitted document and retain path labels for other pages.

## When repeating the link would be wrong

Suppose the owner removes a section but leaves the site listed. The next row might
use exactly the same words for its guide. Focus the surviving site title, even if
the other row occupies the old position. If the whole site disappears, use the
directory heading. Reuse the current window and its links. No additional site
reads, saved filters or title cache are needed. During an interruption a reader
can retry the same page or open **All Zones**. A missing page must never reuse
a previous site name as a breadcrumb.

The comparison used public documentation and source, with synthetic public and
owner states in the Web preview. It gives no evidence about live publishers,
production availability or assistive technology announcements.
