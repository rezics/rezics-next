# What should a new question inherit from an empty forum search?

[Current contract](../../capabilities/community/realm-classification.md#start-from-an-empty-selection)

**Keep the selected Subject and Realm together.** A reader looking for a missing map in a
Japanese paperback has already identified both the edition and the club. Asking for the
title again risks switching to a different printing. Opening a draft should still leave
the wording and the decision to publish with the reader.

## From a category or tag in Discourse

The public [Feature category](https://meta.discourse.org/c/contribute/feature/2)
places proposals under Contribute. The [composer tag](https://meta.discourse.org/tag/composer)
lists discussions from Feature, Bug and Support. A tag alone leaves the destination
ambiguous. These are observations of public listings. The signed-in actions below come
from [Discourse 0251c030a](https://github.com/discourse/discourse/tree/0251c030af58829c98771eb4434427f2b7f71fde)
under [GPL 2.0 or later](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/README.md#copyright--license).
Site settings and plugins can change the result.

1. [Discovery navigation](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/frontend/discourse/app/components/discovery/navigation.gjs#L42-L58)
   starts with the current user's ability to create topics. A guest defaults to no button.
   A site can hide a disabled action. [Category permissions](https://meta.discourse.org/t/understanding-groups-and-category-permissions/87678)
   separate seeing, replying and starting a topic. The [list controller](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/frontend/discourse/app/controllers/discovery/list.js#L106-L127)
   can target a writable subcategory of a read-only parent when configured.
2. [New Topic](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/frontend/discourse/app/controllers/discovery/list.js#L208-L216)
   passes the category and the actual tag names, dropping the special all and none
   selections. The [tag route](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/frontend/discourse/app/routes/tag/show.js#L218-L242)
   resolves additional tag names and distinguishes staff tags. The [composer](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/frontend/discourse/app/services/composer.js#L1827-L1888)
   distinguishes shared drafts and read-only destinations and filters staff tags for
   ordinary writers. [Resuming a draft](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/frontend/discourse/app/components/topic-drafts-dropdown.gjs#L69-L103)
   uses the saved draft key, sequence and data.
3. At creation [TopicCreator](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/lib/topic_creator.rb#L198-L205)
   checks the category again through [Guardian](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/lib/guardian/topic_guardian.rb#L47-L61).
   The server also [validates category tags](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/lib/topic_creator.rb#L29-L53).
   Losing permission between browsing and sending can invalidate an earlier suggestion.

When the [mobile tab bar](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/frontend/discourse/app/components/d-navigation.gjs#L498-L513)
owns creation, the list omits its duplicate button. The mounted list [registers a
creator](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/frontend/discourse/app/components/d-navigation.gjs#L40-L57)
and removes only its own registration on departure. A global create action needs to
know which list is still current. The REZICS question action can stay local to its
result and leave the site-wide Create menu alone.

## Try the same decision in REZICS

In the local Readers Across Languages example, select **Bugs**, the opening Subject
**Japanese paperback**, **Questions only**, **No visible replies** and latest activity.
Search openings for `missing map 9861`. On a phone the Realm header can be out of view by
the time the reader reaches the result. Keep the action next to the result and identify
the destination. On desktop keep the field directory available to change the search.

- With complete empty results, **Ask about Japanese paperback** opens the
  [Subject publication route](../../../apps/web/src/routes/subjects/$id_.publish.$placeId.$kind.tsx).
  The selected original is the question's primary Subject. A direct section without
  an original can instead start a discussion. The [posting form](../../../apps/web/src/threads/discussion-form.tsx)
  reads the current rules. Search text, reply state and order belong to the return.
- A guest can inspect the sign-in destination and cancel. A reader whose posting
  access has changed can return from a refused start to the same list. Check the
  destination and the filing again after restoring [browser writing](../../../apps/web/src/threads/publication-writing-scope.ts).
  The draft can survive a policy change that makes Bugs unavailable.
- Reverse the decision if the club has filed a report under a field option named
  *Japanese paperback* without linking the edition. Even when that option points to
  the right catalogue record, the filter asks about the club's classification.
  Making the edition the primary Subject would assert a stronger relationship.
  Use an ordinary discussion or explicitly choose a Subject. If an empty page
  still offers **Next page**, follow it first. A matching report may already exist.

This covers starting and reconsidering one question. It leaves [forum migration and
governance](../communities/forum-replacement.md) separate. No external account or live
publication was used.
