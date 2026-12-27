# Thread authoring

A person can enter a discussion from a Board or a review from a work page,
read replies, follow a branch and return. Editing or moderating a Post always
needs the current caller and the exact target. A previously rendered page
cannot supply write permission.

| Task | Guide | Implementation |
| --- | --- | --- |
| Publish a review, choose a Board or write a reply | [Authoring and community rules](authoring.md) | [New thread](new-thread-composition.tsx), [composer](composer.tsx) |
| Revise the Subjects on a published discussion | [Opening links](authoring.md#linked-subjects-on-a-published-opening) | [Editor](opening-links.tsx), [admission and order](opening-references.ts) |
| Leave safely, recover local text or inspect a file | [Unsent writing](writing-recovery.md) | [Departure](authoring-departure.tsx), [draft](local-writing-draft.ts), [inspection](writing-inspection.ts) |
| Open a discussion, search replies and return to its listing | [Publication and branches](navigation.md) | [Board return](board-thread-return/README.md), [publication return](publication-return.ts) |
| Read a Post, inspect sections or compare published versions | [Post reading](reading.md) | [Post inspection](post-inspection.tsx), [references](post-reference-list.ts) |
| Watch, resume, moderate or erase | [Actions and private state](actions.md) | [Watch](thread-watch-native.ts), [erasure](author-erasure.ts) |
| Change page loading, caller lifetime or request cost | [Composed reader](page-reading.md) | [Page read](thread-page.ts), [retirement](thread-page-lifetime.md) |

## Check a real discussion

Use [Content acceptance](../../../../docs/areas/content.capabilities.md#connected-journeys)
for publication, delivery, moderation and independent readback. In the served page,
wait for hydration and identify posts using `ol[id^="thread-"] > li`.
Nested presentation lists cannot identify a Post.

Compare an owner, a guest and a caller who loses access while an edit is pending.
After anonymous server rendering, wait for the session before offering owner controls.
Check the admitted page and current personal read separately. An edited comparison
must stay attached to its exact revision. A seeded visit, an isolated component
and a delivery through the default worker answer different questions.
