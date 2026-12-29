# Which links will a guide edit break?

[Current contract](../../capabilities/zones/configuration.md#rename-or-remove-a-path)

**Review local references in the Zone draft, then test the saved main paths as a guest.**
A walking club retires its station meeting point. The home page still sends walkers
to `/station`. The bus page opens, but the link to its former shelter heading no longer
lands on the instructions. Even if every remaining page opens, the directions are wrong.

## What other tools check

**GitBook.** I read the public [publishing walkthrough](https://www.gitbook.com/blog/new-introducing-docs-sites).
Its initial in-space checker surfaced problems after editing and warned about links
from other pages at deletion. The later [editor announcement](https://www.gitbook.com/blog/reusable-content)
describes a side panel for missing and unpublished pages. These are descriptions of
the feature at launch. I did not sign into a paid editor. A different problem appears
in the [quality monitoring announcement](https://www.gitbook.com/blog/new-quality-monitoring-layer).
Failed visits can identify a frequently used inbound URL even after every reference
inside the site has been fixed. A local author can inspect who links here in the draft.
They cannot infer visits from other sites or decide that an old alias is safe to discard.

**Docusaurus.** The [configuration reference](https://docusaurus.io/docs/api/docusaurus-config#onBrokenLinks)
separates broken paths from broken anchors and describes production build detection.
In the [3.8.1 checker](https://github.com/facebook/docusaurus/blob/v3.8.1/packages/docusaurus/src/server/brokenLinks.ts)
([MIT](https://github.com/facebook/docusaurus/blob/v3.8.1/LICENSE)), the helper uses
collected paths, routes and anchor sets. An empty hash gets special treatment. The
anchor lookup tries path variants including trailing slash changes. Use the distinction
between page and heading. Keep Zone’s exact path grammar and supported heading IDs.
A browser opening a page does not prove that it reached the intended section.

**MkDocs.** I opened [validation settings](https://www.mkdocs.org/user-guide/configuration/#validation)
and compared navigation omissions with missing destinations and anchors in authored links.
The [1.6.1 page implementation](https://github.com/mkdocs/mkdocs/blob/1.6.1/mkdocs/structure/pages.py)
([BSD-2-Clause](https://github.com/mkdocs/mkdocs/blob/1.6.1/LICENSE)) records target files,
anchor IDs and original link spellings. It skips a target whose anchor set was never
rendered and reports the referring document when an anchor is missing. This suggests
keeping the exact occurrence and admitting uncertainty for dynamic destinations.
The source versions were inspected independently of the documentation deployments.
I did not run either static site generator.

## Try the decision

Use the [walking club fixtures](../../../apps/web/src/stories/zones/settings/guide-impact.stories.tsx)
in the Web settings editor. These are local examples. The author owns the configuration,
the site publisher owns visibility and the reader checks access again.

1. In **Guide links**, follow the bus link from Home. Keep `/return` and choose
   **Market square**. Replace the station link with `/guide`. The same label also
   appears on a different page. Check the next window before changing that one.
2. Select `guide`. Inspect incoming links in the removal warning, cancel and rename
   it to `walk`. Compare references rewritten on save with the separate `trail` alias.
   Removing that alias affects outside readers even when every authored link is repaired.
3. Save and check as a guest. Review the destination from the reference and open its
   saved preview. In the interrupted example a primary path fails as a guest. A valid
   draft heading cannot override this. Making the site private applies to every saved
   page and leaves the unsaved corrections with the editor.

An index of one bounded configuration can answer the local question without requesting
each URL. A traffic service, crawler and mass replacement by label would all introduce
unnecessary data or work. The guest pass still costs one ordinary preview per admitted
primary path. It cannot certify a particular guest heading, alias or outside link.

**When to keep a separate publishing tool.** Suppose the club printed 500 maps with
a QR code for `/trail`. Every internal link now points to `/walk`, so removing the
alias yields no local warning about those maps. Keep the alias. If the job is deciding
which redirects to retire based on inbound demand across several editions, prefer
a service with traffic and redirect history. Revisit that decision only with a source
that can account for those visits and the lifetime of printed copies.
