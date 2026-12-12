# Discussion reply locks

A reader who can open a published discussion can see why replies are locked. The reason sits below the
heading. Existing posts, reply ancestry, public links, editing, polls and accepted answers keep their
own rules. A lock leaves question status unchanged. Reviews and drafts do not mount the lock controls.

## Reading and managing replies

The mounted reader requests `thread.get_reply_lock` once for its current discussion, page admission and
session. The opening must still be readable. Guest requests use anonymous access. Account requests require
the matching prepared session. A route, account or session replacement retires the previous observation,
including the management decision. Responses are private and uncached. No list or profile row starts a
separate lock lookup.

Only a current account with `canManage` can choose a fixed public reason, replace it or reopen replies.
The operator reviews the effect before confirming. The Web server prepares the session, enforces CSRF and
sends `thread.set_reply_lock` with the observed version and a fresh idempotency key. A retry after an
uncertain response keeps the same command and key for this visit. A successful write or stale version
triggers a fresh lock read. A stale choice requires another review. A denied request retires the controls.
Refreshing the reading page obtains current participation advice after reopening.

## Writing during a change

A known lock disables new replies, including nested replies and guest invitations. The opening still links
to existing comments. The composer stays mounted so readers can copy their work and recover an uncertain
request with its original key. A lock observation alone cannot grant permission to post. An explicit denial or a withheld reply
action on the current guest page also hides the sign-in invitation if the separate lock read fails.

The account draft list checks disclosed discussion replies in one bounded read. A locked thread loses its
publish action. Opening drafts, review drafts and permitted edits or erasure keep their existing actions.
Resuming a draft reads the exact saved revision without granting publication.

Kernel can return `409 thread_locked` after the page was read, including on first publication of an existing
reply draft. The thread reader checks the lock again. Profile and draft editors retain the text and stop
new submission or publication for the current editor visit. Draft saving remains available. A fresh visit
uses current advice. No automatic retry publishes a refused reply.
