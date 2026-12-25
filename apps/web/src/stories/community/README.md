# Community review

Open **Realms → Realm - Readers Across Languages** for Home, Categories and Catalogue. The discussion visit opens
an exact conversation and follows its Realm link home. **Community → Realms → Realm Setup Page** enters
`/realms/new`. The workflow stories cover Realm settings and retries with prepared responses.

**Community → Discussions → Slow Mode Policy** exercises the posting interval and composer. **Threads → Thread
Reading States** covers reading, replies, history and removal. **Posts** contains authoring and document states.
In **Reviews → Review Section**, [Overview](./reviews/review-section.stories.tsx) opens a Game at
its score. Pick a range, read a review and go Back. **Full page** opens a Book. Change **evidence**
in Controls to compare a summary alone, withdrawn summary, empty list and a private author filter.
In **Recover a filtered game page**, retry keeps the selected theme. Clear it to read the full list.

[Profile Card](./profiles/profile-card.stories.tsx) shows the complete card, long names, missing or withheld
artwork and an interactive link. [Reviewer](./reviews/review-section.stories.tsx) opens at the first byline.
Hover or focus the name, then Tab to Follow. The standalone example models local state. The page uses
the account lookup, audience dialog and fixture-backed follow commands.

Choose **Write a Review** on **Full page** to follow the work into its editor.
[Book → Works → Review Composer](../book/works/review-composer.stories.tsx) opens the same route
directly. Save a rating, choose **Show in review**, then change the score to see consent reset.
In [Rating Citations → Write a review with a saved rating](./reviews/rating-citations.stories.tsx),
publish with or without the private score and follow the work link back to Harbour Lights.
Choose **The Little Prince** in Controls to try Realm ratings and an existing review.

**Moderation → Queues → Workbench** opens publication report, appeal and history windows. **Moderation →
Decisions** covers private case and recipient reading.
