# Wiki portal capability benchmark

[Zone contract](../zones.md) · [Current release scope](../scope.md) · [Knowledge workspaces](../knowledge-workspaces.md) · [Index views](zone-index-views.md)

The product target is the useful reader, contributor and maintainer capabilities of mature wiki portals,
not separate themes, copied wiki software, or identical release timing. Different Zones organize the shared
catalogue differently, using one visual theme. This report distinguishes documentation, site evidence,
implementation references and proposed acceptance. It grants no new exposure.

## Evidence and code

| Source | Established behavior | What it does not establish |
| --- | --- | --- |
| [Huiji site navigation help](https://huijiwiki.com/wiki/帮助:修改站点导航) | The farm navigation is separate from the subsite navigation. Administrators edit `MediaWiki:Subnav`; parent and child entries can have independent display names and persist across site pages. | Whether a particular role can edit the Toaru menu; that write operation was not attempted. |
| [Huiji Toaru homepage](https://toaru.huijiwiki.com/wiki/首页) and [series entry](https://toaru.huijiwiki.com/wiki/某魔法的禁书目录) | Public indexed material shows release and construction news, editorial guidance and cross-series reference content. This is a maintained information hub, not a category-themed splash page. | Not a live interactive verification. |
| [Huiji permissions](https://www.huijiwiki.com/wiki/帮助:用户权限), [workspace](https://huijiwiki.com/wiki/帮助:工作区) and [Cockpit platform notes](https://www.huijiwiki.com/wiki/帮助:AI支持框架) | Documented roles and site crew administration; a permission-controlled multi-page working area can collect pages by category, namespace, links and template dependencies, then save permitted edits. Huiji attributes the newer Cockpit member layer to a platform component separate from MediaWiki PHP. | The [Toaru Cockpit](https://club.huijiwiki.com/wiki/特殊:驾驶室#/site/toaru) role and configuration panels were not directly exercised. Do not infer owner-only capabilities from an anonymous render. |
| [Fandom navigation](https://community.fandom.com/wiki/Help:Navigation) and [mobile navigation](https://community.fandom.com/wiki/Help:FandomMobile) | The local community menu and global platform navigation have separate responsibilities. Local menu is administered via `MediaWiki:Wiki-navigation`; nesting is documented up to four levels, with explicit links and optional category-derived branches. Mobile has a visible local-menu entry and documents scoped search. | Help documentation alone does not establish the precise deployed menu or gesture behavior. |
| [Fandom Toaru homepage](https://toarumajutsunoindex.fandom.com/wiki/Toaru_Majutsu_no_Index_Wiki) | Public indexed material shows separate franchise discovery and contributor entry points, including community portal, policy, style guide, forums, spoilers and a featured article. | The content grids are not evidence for the exact local menu tree. |
| [MediaWiki Action API](https://www.mediawiki.org/wiki/API:Query), [MediaWiki navigation](https://www.mediawiki.org/wiki/Help:Navigation/en), [Wikia archive](https://github.com/Wikia/app) | Upstream exposes independent page/revision/category query data and reader/contributor tools. The archived Wikia code is historical custom MediaWiki 1.19, not a current deployment. | No private Cockpit source, current Fandom skin or production host internals were inferred. No third-party runtime code or content is adopted. |

The requested live instances initially returned a security check. After it cleared, BrowserOS rendered
the Huiji Toaru public homepage, including the separate site navigation, scoped search affordance, news,
article links and recently updated material, and read its public [Subnav source](https://toaru.huijiwiki.com/wiki/MediaWiki:Subnav?action=raw).
The source uses four expandable groups (world, series, media formats and wiki maintenance) plus separate
direct links for editing standards and reading order. World includes entity categories and a timeline.
Series includes franchise and adaptation links; some apparent third-level entries are actually indented
second-level lines. Media formats include novels, manga, anime, music, games and audio. Maintenance
links lead to help, terminology, templates, plans, a sandbox and review-needed categories. This confirms
the live site's authored navigation structure, not its private PHP or Cockpit source. The anonymous
[Action API](https://toaru.huijiwiki.com/api.php?action=query&prop=revisions&titles=MediaWiki%3ASubnav&rvprop=ids%7Ctimestamp%7Ccontent&rvslots=main&formatversion=2&format=json)
returned revision 135389, with six first-level entries, 44 second-level entries and no authored third
level. Separate siteinfo reported MediaWiki 1.38.4 and the site prefix. The 44 links illustrate why a
future navigational tree is not identical to the current 16 configured-document routes: several leaves
resolve to existing categories, series, media or reference pages, not newly authored Zone pages. For Rezics, the
requirements are explicitly typed grouping, labels distinct from destinations, and reader/contributor paths
within the same scope. Do not benchmark its indentation or inline HTML as architecture to copy. The homepage links a real
[news data table](https://toaru.huijiwiki.com/wiki/Data:News.tabx). Its visible instructions describe a dated
record, an explicit latest flag and refreshing the homepage cache after contributing. This is evidence of a
separate maintained data source and rendered view, not evidence of exactly how its PHP queries work.
A Rezics analogue should reuse typed records and native invalidation, not require manual cache purges.

BrowserOS also opened the live Fandom Toaru desktop page. Its community menu separates Explore, Universe,
Media and Community from the platform sidebar. Universe gives direct paths to characters, terminology,
places, timeline and story arcs. Media groups light novels, anime, manga, music and games; a real hover
through Media → Anime revealed a third tier with five work/adaptation links. Explore exposes page discovery,
discussion and community utilities. The Community tree can include recently updated pages rather than
only fixed links. The public [navigation configuration](https://toarumajutsunoindex.fandom.com/wiki/MediaWiki:Wiki-navigation)
and its History confirm that Universe and Media have landing pages and that latest changes is a dynamic entry.
The anonymous Action API returned revision [1105803](https://toarumajutsunoindex.fandom.com/wiki/MediaWiki:Wiki-navigation?oldid=1105803).
Its wikitext defines the curator's tree; Explore is supplied by the platform rather than written in that tree.
The [live version page](https://toarumajutsunoindex.fandom.com/wiki/Special:Version) reported MediaWiki 1.43.10,
FandomDesktop, VisualEditor, Parsoid and PortableInfobox during review. Use it over the archived app for
deployment evidence. This is an observed example, not a reason to force those names or four levels on every Zone.

The [FandomMobile skin](https://toarumajutsunoindex.fandom.com/wiki/Toaru_Majutsu_no_Index_Wiki?useskin=fandommobile)
was opened in a desktop browser: the community drawer opened, exposing the separate featured tools and site
menu, with controls to go up or close. Deep Media/Anime links existed in the document, but their final touch
activation at a phone viewport was not verified. The [Touma article](https://toarumajutsunoindex.fandom.com/wiki/Kamijou_Touma)
showed a tabbed infobox, table of contents, article subpages, categories, references, language links and
separate source/history/talk actions. Its article Talk is distinct from the community-wide Discuss surface.

The live Huiji Cockpit page exposed a separate visitor navigation surface for the same site: site home,
changes, site information, useful links, donation ranking and fuel pool. Changes opened a change list;
site information led to crew, permissions, gadgets and namespaces. The anonymous overview exposed aggregate
activity and role-based crew lists, not write permission. The public wiki's rating/share controls are
actions, not content sections. Cockpit is not the public wiki's content menu.
At 390 × 844 in BrowserOS, the Huiji visitor opened the mobile overlay, expanded World in place, and followed
Characters to its actual category page. The overlay put site navigation before the platform shortcuts.
This is stronger phone-viewport navigation evidence than the separate desktop-width FandomMobile inspection.

The Cockpit at the same width used a different pattern: its site tools stayed in a horizontal bar, and the
two tail entries moved into overflow. Its [maintenance area](https://club.huijiwiki.com/wiki/特殊:驾驶室#/site/toaru/specials)
grouped orphan/dead-end/redirect repair, people and permissions, recent changes/files/watchlist, and site
presentation or notices. The anonymous [rights matrix](https://club.huijiwiki.com/wiki/特殊:驾驶室#/site/toaru/rights)
describes local group capabilities, not a visitor's effective access or feature activation. For Rezics,
group maintenance by task and present an explanation when a capability is unavailable; use current owner
authorization and feature gates for each action. Keep important actions reachable in mobile overflow
without copying the observed wrapped KPI value and floating-control overlap. For Rezics this supports separate reader, contributor and owner entry points on one shared
platform, with gated controls rather than repackaging all tools into the Zone reader header.

## What to deliver and how to measure it

| Priority | User capability | Rezics ownership and next evidence |
| --- | --- | --- |
| P0, before calling Zones usable | One shared global header plus a visibly Zone-local, two-level menu. Curated entrances such as Works, Characters, World and Guides are examples, not mandatory fixed names. Parent overview and toggle are distinguishable; readers can also open a section from a direct URL. | Next already has nested relative routes and currently projects only admitted routes, sorted and flat. Use grouping of admitted paths first, without inferring hidden parents. Prove browser reload, active child and parent, keyboard/focus and mobile touch. |
| P0, first-public static QA and protected dynamic QA separately | Configured home, guide, section links, honest empty and unavailable states. When authorised, open a scoped list, use filters and continue, open one canonical Subject, then return to the exact local state; no silent Global fallback. | [Zone Membership](../zone-membership.md), [Filtered lists](../filtered-lists.md) and shared Subject renderer. Static route QA does not open `zone_sources`. Run the list and revocation journey using permitted native fixtures before wider exposure. |
| P0/P1, maintenance fundamentals | Create, name and preview a Zone; edit page composition; show scope, publish and withdraw explicitly; preserve dirty edits on conflicts. Add editable menu labels/order and decouple topical destinations from internal path spelling once the simple nested reader is proven. | Use the existing Zone configure/current-reader/visibility lifecycle and CAS, not a second menu backend by default. Old Rezics NavigationDocuments are reference evidence for groups and destination kinds, not code to port blindly. |
| P1, contributor workflow | Rich and source editing, reusable reference/infobox blocks, media/captions, internal links, citations, redirects and navigation/backlinks. Structured categories and lists complement editorial prose, rather than making users maintain duplicate lists. | [Editor](../editor.md), [Knowledge workspaces](../knowledge-workspaces.md), catalogue and collection ports. Prefer typed reuse and exact dependencies to unrestricted templates or scripts. Qualify lossless edit and identity/revision continuity separately. |
| P1, accountability | Page source/history, diff/rollback or review, recent changes, watch/notifications, help/contribution entry, permissions, moderation and protection. | Reuse proven shared revisions, subscriptions and content governance where applicable. Distinguish a Zone configuration revision from a Knowledge page revision and Realm moderation. History, operator links and source identifiers require their own current disclosure. |
| P2, advanced site operation | Separate owner workspace for members and operational status; bounded multi-page maintenance, reusable templates and structured modules, redirection/maintenance reports, optional specialist views and dashboards. | Implement workflow parity, not automatic compatibility with MediaWiki Lua, CSS/JS or permissions. Adapters may read explicit supported import formats; reference-only source code is not an implementation licence. Keep themes deferred. |

## Second-level navigation acceptance

1. On desktop and a 390 px phone, the reader can tell Rezics-wide navigation apart from the current Zone
   menu. A section with eligible children has a named disclosure, no hover-only dependency, and an ordinary
   overview link when that route is admitted.
2. A deep link reloads with the right branch and exact leaf marked current. Back, forward and return preserve
   the relevant scoped selection, cursor and filter intent; a stale cursor gets its existing honest recovery.
3. Withhold a parent, a child and a source separately. Show only currently admitted targets, never leak the
   title or existence of a hidden route through a generated label, and never substitute Global. No extra source
   read, custom theme, per-Zone catalogue or independent set of permissions is needed for the menu.
4. After the reader pass, have a permitted editor change navigation, preview as a reader and exercise a stale
   save and withdrawal. Distinguish tested behavior from protected design or Storybook-only fixtures.

The first reader slice landed as `e320e858f01`: six targeted checks and 235 assertions passed on the
equivalent frozen patch, including a 390 px Chromium test of SSR markup with JavaScript disabled
(Enter/Space/Tab and exact active route). One unrelated existing fake route-loader case failed identically
on the source baseline and was filtered from the scoped run. Exact originating-list return, an editable
navigation tree independent of URL spelling, real browser styling/layout and native dynamic acceptance
remain separate; this is not a deployed Storybook or a release gate pass.
