# How communities divide responsibilities

[Current contract](../../products/community/realms.md)

Compare who can change a community, approve a member or act on a report. The [source inventory](sources.json) identifies the projects behind the comparison. REZICS ownership follows [the current scope](../../products/scope.md).

## What the forum comparisons add

| User problem | What the comparison shows |
| --- | --- |
| “Where was I in this discussion?” | Discourse stores a [last-read post number][discourse-position]. Zulip separates topic visibility policy and read flags. A bookmark is a deliberate selection a reader may keep even after finishing. |
| “This belongs elsewhere” or “we already answered it” | Flarum can close replies while preserving a discussion. Apache Answer records an accepted answer and a close reason. Misago tests conflicts in polls, votes and notifications when merging. |
| “May I join this group?” | Douban supports optional approval by group managers. HumHub distinguishes membership requests and invitations. Discord onboarding lets newcomers choose useful channels. |
| “Who is handling this?” | Discourse lets a reviewer [claim a topic][discourse] and reports conflicting claims. NodeBB stores a flag assignee and history. Reddit's community queue exposes reasons and review state. |
| “Can I prevent a harmful post without silencing everyone?” | phpBB has an approval queue for posts and edits. Discourse can [hold first contributions][discourse-admission] under configured conditions. These actions occur before publication. |
| “Did a reversal restore the right thing?” | Mastodon applies a successful appeal to the original strike and its action. Discuz! X distinguishes restoring recycled content and deleting it. |
| “How do I find or contribute the right information?” | Bangumi routes duplicate and erroneous records to wiki editors. GitHub Discussions and Apache Answer support an accepted answer. These are different from changing catalogue facts. |

## How a reader finds a private group

[Google Groups](https://support.google.com/groups/answer/2464926?hl=en) separates who can find a group,
join it and view conversations. [Discord's member applications](https://support.discord.com/hc/en-us/articles/29729107418519-Server-Member-Applications)
give a pending applicant a distinct state before joining. [Reddit's community types](https://support.reddithelp.com/hc/en-us/articles/360060416112-What-are-public-restricted-private-and-premium-only-communities)
illustrate why reading and contributing need separate decisions. For a [Realm](../../products/community/realms.md#choose-who-can-find-and-read-the-realm)
the decisive case is a private reading group that wants new readers to find it. A separate introduction
lets the group publish an invitation to apply while keeping its discussions and internal summary private.

## Sources, coverage and confidence

The [source manifest](sources.json) records the origin URL, full commit, local checkout name, licence, exact files inspected, one observation and its consequence for **each** project. The clones live under `.reference/community-platforms/<checkout>`. A cited file can be read offline with `git -C .reference/community-platforms/<checkout> show <revision>:<source_file>`. All checkouts were read as source. No upstream application was installed or run.

| Comparison set | Sources inspected | Decision these sources help resolve |
| --- | --- | --- |
| Forum engines and Q&A | Discourse, NodeBB, Flarum, phpBB, MyBB, Misago, SMF, Apache Answer, Lemmy, Discuz! X, Discuz! Q, Symphony, Vanilla historical core and official add-ons | Split user reading state from subscriptions. Distinguish approval, handling an existing report, locking replies, merging and administrative migration. |
| Community membership and social platforms | HumHub, Forem, Mastodon, Zulip, PeerTube | Membership requests, tags and local assignments, reversals, message read state and media complaints need different owners. |
| Cultural catalogues, reading and reconciliation | Bangumi Server, NeoDB, Open Library, BookWyrm, Calibre-Web, KOReader, Archive of Our Own, Wikibase, OpenRefine | Connect book discovery to private progress, edition identity, editorial repair, selective publication and source provenance. |
| Publishing and knowledge | BookStack, Wagtail, Ghost, Halo, WordPress | Compare hierarchy, actual reviewer eligibility, exact revisions, accountable staff authorship and privacy operations. |
| Administration, support, analytics and operations | Directus, React-admin, Django admin, RuoYi-Vue, Keycloak, Zammad, Matomo, Grafana, Metabase, Meilisearch | Separate task discovery, authority, case coordination, a minimal audit trail, aggregate reporting and tool-specific recovery. |
| Transactions and distribution | Saleor, Modrinth | Distinguish a requested remedy from financial settlement and a reviewed release from an installable file. |

Official product documentation supplements source for closed services and user-facing terminology. Reddit describes queue work, Douban describes joining and delegation, Discord describes newcomer orientation, GitHub documents discussion moderation and XenForo documents staff powers. Bangumi's wiki group illustrates how catalogue corrections reach editors. Vanilla's original core Git URL returned “Repository not found” in this study. I cloned the historical core from a mirror at tag `2021.009` and matched the commit across two mirrors. Its operation history distinguishes pending review, moderation and deletion. The separately cloned official add-on covers historical forum migration. [Vanilla core at the inspected tag](https://github.com/prosembler/vanilla/blob/d207ac11009c6661a88c9ca505ce8786ad039b7f/applications/dashboard/models/class.logmodel.php). The vendor announced the end of ongoing OSS development. Hosted plans, current commercial interiors, private operating playbooks and real interaction latency were outside the observed evidence. [Reddit](https://support.reddithelp.com/hc/en-us/articles/15484440494356-Moderation-Queue), [Douban](https://help.douban.com/group), [Discord](https://support.discord.com/hc/en-us/articles/11074987197975-Community-Onboarding-FAQ), [GitHub](https://docs.github.com/en/discussions/managing-discussions-for-your-community/moderating-discussions), [XenForo](https://docs.xenforo.com/manual/access-privileges/staff), [Bangumi](https://bgm.tv/group/wiki), [Vanilla announcement](https://open.vanillaforums.com/discussion/39624/an-update-on-vanilla-open-source).
[answer]: https://github.com/apache/answer/blob/9e6ca4a01d2462491323dbe04cd14ec34303e503/internal/service/question_common/question.go

[discourse]: https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/app/controllers/reviewable_claimed_topics_controller.rb
[discourse-admission]: https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/lib/new_post_manager.rb
[discourse-position]: https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/app/models/topic_user.rb

[discuzx-recycle]: https://github.com/DiscuzTeam/DiscuzX/blob/efae342e6a5bcfcc91d2ddb046804535fc73e2e8/upload/source/app/admin/child/recyclebin/list.php

[flarum-lock]: https://github.com/flarum/framework/blob/e3bb4f6fb6e59fcc903398aa3fbef493f9fa0e6e/extensions/lock/src/Access/DiscussionPolicy.php

[humhub]: https://github.com/humhub/humhub/blob/98876d09b3eb05a60886682845665969bfd1787c/protected/humhub/modules/space/controllers/MembershipController.php

[mastodon]: https://github.com/mastodon/mastodon/blob/9bd703117f9945f9a3ac657ba045e2549898bfcc/app/services/approve_appeal_service.rb

[misago-tests]: https://github.com/rafalp/Misago/blob/4a37d19d3d9f74064c75cdda6856350b2daea5df/misago/threads/tests/test_merge_threads.py

[nodebb]: https://github.com/NodeBB/NodeBB/blob/02180152d8928b779f06065ac19fa948666120d9/src/flags.js

[phpbb]: https://github.com/phpbb/phpbb/blob/0a2263d82c19dcb3b16ba42082cc772328e0835f/phpBB/includes/mcp/mcp_queue.php

[zulip-flags]: https://github.com/zulip/zulip/blob/5b8df403541cc74ff7c0861d8f735a53bef6ab21/zerver/views/message_flags.py
