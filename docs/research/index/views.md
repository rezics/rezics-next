# Comparing views of the same index

[Current contract](../../capabilities/catalogue/entity-analysis.md)

A catalogue can show a directory, a summary and a record-level view of one admitted population. These examples informed [Index & Analytics](../../capabilities/catalogue/entity-analysis.md). The source and the way back matter in every view.

## Reviewed Cockpit surfaces

| Surface | Browser observation | Pattern worth adapting |
| --- | --- | --- |
| [Site directory](https://club.huijiwiki.com/wiki/特殊:驾驶室#/site/@home) | Grouped site links with bounded More entries and a search field for prefix, name, category or tag. Entering `toaru` exposed a matching result. Following that result opened the site overview. | Browse across scopes, use the same identity when switching from a group/card to detailed navigation. |
| [Toaru site overview](https://club.huijiwiki.com/wiki/特殊:驾驶室#/site/toaru) | Site metadata and categories, distinct page/article/edit/file/follower measures, activity charts and crew lists. Browser observations and documented [site statistics](https://huijiwiki.com/wiki/帮助:API) establish exposed summaries, not how all charts are computed. | Learn what a scope contains and what has changed recently before choosing a drill-down. |
| [Recent changes](https://club.huijiwiki.com/wiki/特殊:驾驶室#/site/toaru/recentchange) | A visited and rendered route, not just a navigation link. It describes a recent window of 30 changes/log entries with repeat edits to one page collapsed to the latest. Rows show type/target, time, summary and size change where available. A separate watched-changes section is present; personalized contents were not verified as an anonymous visitor. | Activity is a dated projection with explicit deduplication. Do not describe it as an edit total or a complete audit log. |
| [Maintenance links](https://club.huijiwiki.com/wiki/特殊:驾驶室#/site/toaru/specials) | A separate capability surface with links for orphan and dead-end pages, redirects, people, activity and presentation. Link visibility did not prove access to an action or every report. | An actionable view should say why each row is present, and send people to the read or repair workflow that owns it. |

Huiji's [Cockpit 2.0 notes](https://www.huijiwiki.com/wiki/博客:HuijiAgent2.0及Cockpit2.0升级公告) separately
describe SiteMgr as the input for site discovery. That supports a catalogue/discovery seam, not a claim that
site metadata, charts and changes all come from one physical datastore.

## Reddit: separate discovery, participation and information

- The [community directory](https://www.reddit.com/subreddits/) links community names and descriptions
  to their own destinations. Discovery is a route across communities, not the detail page of any one.
- [r/worldbuilding Feed](https://www.reddit.com/r/worldbuilding/) opens with sort, card/compact view,
  pinned highlights and the post stream. Its [About route](https://www.reddit.com/r/worldbuilding/about/)
  is separately addressable under the same community; [Wiki](https://www.reddit.com/r/worldbuilding/wiki/index/)
  opens a separate resource view. Use this separation for Realm discussion and related views.
- [Reddit's sidebar documentation](https://support.reddithelp.com/hc/en-us/articles/28621482218260-What-is-the-community-sidebar)
  describes the secondary details on desktop and the explicit About entry on mobile. For Rezics, expose
  Analysis as a deliberate navigation destination, not as a desktop-only sidebar, and do not equate About
  or source links with measured analytics.
