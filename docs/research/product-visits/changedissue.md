# The ferry has moved

[Current contract](../../capabilities/community/feeds.md#reading-queue)

A reader marks a departure notice read. The writer corrects the dock later
that day. On the next visit the reader knows who posted the notice, but the
new dock is exactly the detail they cannot search for.

## What happens to a correction elsewhere

[Substack’s publishing help](https://support.substack.com/hc/en-us/articles/360039017132-How-do-I-edit-a-post-that-I-ve-published-on-Substack)
describes editing the published post on the web and in the app without
sending the edited post as a second email. Returning to the original address
matters. A reader sorting the original mail still needs a reason to return.

[Feedbin’s updated articles](https://feedbin.com/blog/2013/12/18/view-changes-in-updated-articles/)
compare the original article collected by the service with its latest version.
The [product page](https://feedbin.com/) still describes viewing differences.
This answers which words changed when both copies can be kept. It leaves
another question open. Which copy did this reader last review?

In [FreshRSS 1.26.3, AGPLv3](https://github.com/FreshRSS/FreshRSS/blob/1.26.3/LICENSE.txt),
the [feed controller](https://github.com/FreshRSS/FreshRSS/blob/1.26.3/app/Controllers/feedController.php#L576-L611)
recognizes a changed entry by its identity and hash. The feed setting for
marking updates unread falls back to the reader’s preference. The
[update query](https://github.com/FreshRSS/FreshRSS/blob/1.26.3/app/Models/EntryDAO.php#L258-L266)
uses feed and GUID and can leave read state and favourites untouched.
This is useful when a correction deserves the same attention as new mail.
I read the public guidance and release source. I did not visit private
inboxes or operate a FreshRSS server.

## Where to put the decision

In the routed Web queue, I marked and starred *Looking for the ferry*,
then supplied a corrected version of that same opening through the local
story response. **Unread** skipped it. **Read** still had the star and the
original date, with no indication of the edit. Searching for `east pier`
found the new sentence only because I already knew it.

Keep the [reader’s explicit choices](issuequeue.md). **Changed** narrows
**Read** to opening revisions different from the ones marked in this browser.
An edit can be a typo, a change behind a spoiler or a different sailing time.
Show the currently admitted preview and a link to the discussion. Never
guess what changed. A separate **Mark this version read** lets the reader
dismiss this correction while keeping the [star](authorqueue.md). An older
mark without a version can start comparing from a deliberate review in
**Read**. A visit alone cannot supply that missing baseline.

Suppose the original said west, the reader marked the second version saying
east, then the writer restored west. An original-to-current text comparison
would show no difference. The reader still needs to revisit the notice.
Conversely, a copy editor checking the exact words removed from a paragraph
would need an authorized version archive. A revision fingerprint cannot
answer that question. If the job were editorial audit, I would choose a
history comparison instead.

## Try the two visits

Use [Morning ferry, then Moved ferry](../../../apps/web/src/stories/library/following/author-updates.stories.tsx)
in the same browser and origin. Go to **Feeds → Author updates → Reading
queue**. Search for `Morning ferry`, advance a page, star the notice and
mark the west dock version read. Leave the earlier letter unread.

In the second visit choose **Changed**. Select **@river** and search with
the text field empty. The first fifteen openings contain no match. Choose
the next page, review the east pier correction, open the discussion and
return. Mark this version read. Rechecking **Changed** clears the row.
**Starred** still finds it and **Mark unread** returns it to the backlog.

The [writer filter](issuefind.md) scopes the scan before paging. No current
access means no row to acknowledge. A removed post cannot be recovered from
a mark. A partial list or an empty page cannot establish a global count.
