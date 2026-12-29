# What belongs on the front page of a work encyclopedia?

[Current contract](../../capabilities/zones/README.md)

Compare coverage, navigation and contribution entry points. [Zones](../../capabilities/zones/README.md) owns configuration and visibility.

## Evidence and code

| Source | Established behavior | What it does not establish |
| --- | --- | --- |
| [Huiji site navigation help](https://huijiwiki.com/wiki/帮助:修改站点导航) | The farm navigation is separate from the subsite navigation. Administrators edit `MediaWiki:Subnav`; parent and child entries can have independent display names and persist across site pages. | Whether a particular role can edit the Toaru menu; that write operation was not attempted. |
| [Huiji Toaru homepage](https://toaru.huijiwiki.com/wiki/首页) and [series entry](https://toaru.huijiwiki.com/wiki/某魔法的禁书目录) | Public indexed material shows release and construction news, editorial guidance and cross-series reference content. This is a maintained information hub, not a category-themed splash page. | Not a live interactive verification. |
| [Huiji permissions](https://www.huijiwiki.com/wiki/帮助:用户权限), [workspace](https://huijiwiki.com/wiki/帮助:工作区) and [Cockpit platform notes](https://www.huijiwiki.com/wiki/帮助:AI支持框架) | Documented roles and site crew administration; a permission-controlled multi-page working area can collect pages by category, namespace, links and template dependencies, then save permitted edits. Huiji attributes the newer Cockpit member layer to a platform component separate from MediaWiki PHP. | The [Toaru Cockpit](https://club.huijiwiki.com/wiki/特殊:驾驶室#/site/toaru) role and configuration panels were not directly exercised. Do not infer owner-only capabilities from an anonymous render. |
| [Fandom navigation](https://community.fandom.com/wiki/Help:Navigation) and [mobile navigation](https://community.fandom.com/wiki/Help:FandomMobile) | The local community menu and global platform navigation have separate responsibilities. Local menu is administered via `MediaWiki:Wiki-navigation`; nesting is documented up to four levels, with explicit links and optional category-derived branches. Mobile has a visible local-menu entry and documents scoped search. | Help documentation alone does not establish the precise deployed menu or gesture behavior. |
| [Fandom Toaru homepage](https://toarumajutsunoindex.fandom.com/wiki/Toaru_Majutsu_no_Index_Wiki) | Public indexed material shows separate franchise discovery and contributor entry points, including community portal, policy, style guide, forums, spoilers and a featured article. | The content grids are not evidence for the exact local menu tree. |
| [MediaWiki Action API](https://www.mediawiki.org/wiki/API:Query), [MediaWiki navigation](https://www.mediawiki.org/wiki/Help:Navigation/en), [Wikia archive](https://github.com/Wikia/app) | Upstream exposes independent page/revision/category query data and reader/contributor tools. The archived Wikia code is historical custom MediaWiki 1.19, not a current deployment. | No private Cockpit source, current Fandom skin or production host internals were inferred. No third-party runtime code or content is adopted. |
