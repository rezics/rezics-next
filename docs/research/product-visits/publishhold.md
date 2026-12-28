# Did the whole reading list go out?

[Current contract](../../../apps/web/src/library/collections/editor/README.md#collection-publication)

**Keep the original publication available in both views until its outcome is known.**
A curator confirms a public list with 137 matches at revision 7. The reply
never arrives. They switch to Choose items to check whether *The Tale of Genji*
was visible on the first page. The next page could include titles matched
through private records. Neither selecting the book nor confirming today's
whole list answers what happened to the original request.

## What a saved search can promise

In [Zotero's search guide](https://www.zotero.org/support/searching#saved_searches)
I followed the path from an advanced search to naming it and finding it
among collections. Its rolling week of additions changes as time passes.
In [Zotero 7.0.15 search persistence](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/data/search.js#L157-L225)
([AGPL-3.0-or-later](https://github.com/zotero/zotero/blob/7.0.15/COPYING)),
the save operation writes the search and replaces changed conditions with
rows containing the operator and value. This explains how a revisitable
rule can outlive its current matches. I read the guide and source without
running Zotero. This comparison concerns the curator's input only.

For a librarian looking for this week's arrivals, I would **reopen the live
search**. Copying last Monday's titles would hide new acquisitions. Change
the goal to finding out whether last Monday's publication succeeded and
that recommendation reverses. Even if the criteria have the same revision,
the matches can move. Reissuing today's search with a fresh key could start
a second publication.

[Stripe's idempotent request guide](https://docs.stripe.com/api/idempotent_requests)
describes keeping the same key and parameters after a connection failure.
In v1 even a server error can be the saved response once execution begins.
Keys can expire after at least 24 hours. This is a useful limit on the
analogy. Web can preserve the identity of a request. Only the receiving
service can resolve it. I read public documentation and sent no Stripe
requests. No Stripe retention period or replay guarantee is assumed here.

## Following one interruption in Lists

From the Collection's publication page choose **Publish the whole Collection**.
Review the audience and the warning about later matches. Switching modes
before sending drops the check mark. Changing the audience also requires
fresh confirmation. A browser that cannot retain progress should say when
to keep the page open before the curator decides to proceed.

After dispatch, check the original audience and revision above the chooser
or beside the source in the whole view. Retry sends the original command.
After acceptance the action changes to **Read publication status**. A
completed generation gives the curator a route back to the Collection.
An initial stale response instead calls for loading the current version
and reviewing again. A stale reply to a retry cannot settle the earlier
uncertain submission.

This path costs one small recovery record and at most one request per
deliberate retry or status check. It adds no automatic polling or page
walk. The chooser reviews up to 100 disclosed subjects at a time. The
whole command carries the saved revision and audience without copying
the displayed IDs, the rules or private reading facts. The service still
decides eligibility and completion. The browser cannot freeze a result set
or recover a memory-only attempt after the owner leaves the page.

## What changed in the mounted page

I exercised the signed-in Web page with recorded book summaries and a
simulated interrupted response. With tab storage blocked the old page
announced an uncertain result before any submission. After a failure,
switching to the chooser and back led to a fresh confirmation. Confirming
the same revision and audience produced a different request key.

With the revised page I switched to the chooser while the reply was still
pending. After the failure I reloaded the source to revision 8, selected
*The Tale of Genji* and returned to the original publication. On both
desktop and phone the retry still carried revision 7, Public and the same
request key. The chooser kept the book checked. One deliberate status
read showed the simulated generation. On the phone the recovery action
appeared above the list. I could check progress without opening the
selection review. With tab storage available on desktop I reloaded after
the lost reply and again after acceptance. The first return offered the
original retry. The second offered only a status read for that attempt.

These were local interface observations. The story supplied a next-page
marker and simulated service replies. The 137-match example illustrates
the decision. The visit did not establish which titles the service would
publish or what a live recipient could open.
