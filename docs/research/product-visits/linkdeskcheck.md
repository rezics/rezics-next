# Which trip needs the new stop?

[Current contract](../../capabilities/zones/configuration.md#rename-or-remove-a-path)

**Start with the author’s direction of travel.** Before retiring a stop, look
for links **to** its page. While correcting a walk, start **from** the day’s
route. In the trail handbook, twenty links say “Meet at Pier”. Rewriting all
twenty would send some passengers to the wrong bus.

## What the public tools offer

On [MediaWiki’s incoming links for Help:Links](https://www.mediawiki.org/wiki/Special:WhatLinksHere/Help:Links)
I could choose a namespace, hide transclusions or hide redirects. Wikilinks
pointed to the Internal links section. **Next 50** moved on to a group including
Interwiki translations. The [manual](https://www.mediawiki.org/wiki/Help:What_links_here)
explains how indirect references appear under redirects. This is a useful
starting point when another editor may have linked through an older name.
If the question were which articles across a wiki depend on that name,
I would use MediaWiki. A Zone author can review only the admitted guide
documents. Counting each alias as a separate page would also obscure the
impact of retiring its destination.

[VS Code’s Problems panel](https://code.visualstudio.com/updates/v1_41#_problems-panel)
lets a writer narrow a diagnostic list to the active file and a problem type.
In the [1.96.0 markers view](https://github.com/microsoft/vscode/blob/1.96.0/src/vs/workbench/contrib/markers/browser/markersView.ts)
([MIT](https://github.com/microsoft/vscode/blob/1.96.0/LICENSE.txt)), I traced
the active file, text filter, cached total and filtered counts, and their
invalidation. This was a source and manual review. I did not run VS Code.
Here the selected page can be either end of a link. Making it the automatic
source would hide every incoming link on a destination with no outgoing grid.

## One occurrence, two audiences

In the earlier Web editor a 20-link guide took four windows to scan. Three
complete rows fit at a width of 390 CSS pixels. The problem was
finding the exact grid position again after an edit changed the order.

In the [controlled Web handbook](../../../apps/web/src/stories/zones/owner-workspace/guide-triage.stories.tsx)
I selected the transfers page in a 40-link guide. Choosing it as the destination
found 25 occurrences. In the longer guide, 12 of 100 links needed local work.
Ten were on the quarry walk and pointed at old transfer headings. On desktop,
End then Up reached the ninth match. In the narrow view I could see the block,
slot and exact address together. Changing inbound slot four to Station left
nine issues on that walk and put focus on inbound slot five, West gate.

Changing the Station label as well kept it out of **Text changed only**.
Changing just Home’s return instructions kept the alias and `?focus=market`.
After saving, I checked the guest view. Five uses of the jetty alias could
not open, nine Pier links reached their heading with uncertain wording, and
a seasonal query remained unconfirmed. The source and destination could be
inspected separately for Pier. Correcting the only local issue in the two-link
guide emptied that filter. Both addresses then checked successfully after Save.

The [review](../../../apps/web/src/features/zones/editor/guide-triage.ts)
counts occurrences across the submitted pages before displaying a window.
A page, block and grid position identify a slot. Reordering a grid can
change what occupies that slot. The comparison cannot reconstruct a move.
Guest results belong to the saved version and its readers. Keep local
navigation, heading checks and guest uncertainty separate, and request a
fresh guest check explicitly. Filtering never follows an address.
