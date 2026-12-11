# How REZICS works

People come to REZICS to share posts and run communities, build an encyclopedia, or publish and read books.
Each has its own audience and activities. A person can spend all their time in one, or follow connections
between them. These examples describe the product. [First public scope](scope.md) identifies what belongs
in the first release.

## Posts and communities

**Browse and post.** On Home, a writer spots a short post asking how to end a story. They share a
suggestion, follow the author, and check Following the next day for new posts. People can contribute
at different times. A short exchange can end there.

**Follow a discussion.** The same question comes up in a weekly writing workshop. This time it draws
hundreds of replies. A reader opens one critique directly, reads its parent for context, replies, and
later returns to that part of the thread. The feed helps them find the conversation. The thread keeps
the exchange understandable as new replies arrive.

**Run a community.** The workshop has a **Realm**, a community with its own home, membership, and
rules. Organizers decide who may join. Moderators review reports and handle appeals. Following the
workshop alone gives no access to members-only discussions. The workshop can run without adopting
any encyclopedia entry. Discussions can also take place outside a Realm in the general forum.

**React to a post.** Where voting is enabled, a reader can vote, change their choice, or clear it.
Their own confirmed choice and the public total answer different questions. A retry must preserve
the reader's latest choice even while the count catches up.

[Home and Following](feeds.md) · [Thread reading](../services/kernel/src/content/README.md#current-thread-reading-page) ·
[Membership and following](../services/kernel/src/community/README.md#realm-participation-and-following) ·
[Moderation](goals/content.md#done-when) · [Reactions](feeds.md#content-reaction-summaries)

## Encyclopedia

An editor creates a cited entry for Mira, a character in the novel *Night Train*. The character and
the novel each have a **Subject**, a stable identity that other pages can reference. A visitor can
already follow the relationship and check the source before a fan community exists.

Later, a book club and a group following the film adaptation adopt Mira's entry. **Global** is the
shared editorial selection. A **Context** lets editors inherit, replace, or suppress particular facts.
When editors approve and select a corrected credit, the club that follows Global sees the correction.
The film group keeps its explicit local selection. Readers can inspect the history and evidence they
still have permission to see.

If the club removes Mira from its catalogue, the original entry and the film group's adoption survive.
The same model works across fields. Two recordings of one composition can credit different performers.

[Characters and credits](catalogue-editing.md#browser-flow-fictional-character-identity-and-credits) ·
[Why a value appears](catalogue-editing.md#browser-flow-why-this-value) · [Context review](subject-pages.md#context-review) ·
[Realm views](subject-pages.md#realm-context)

## Reading and publishing

An author prepares a novel in Studio, revises a chapter, and publishes a release. Readers can discover
the book and start reading without joining a group or editing a page. The author can keep working on
the next draft while readers use the published text.

A reader chooses a translation, adds it to their **Library**, and stops midway through a chapter.
Continue brings them back to the saved paragraph in that edition. A different translation or a film
adaptation has a separate identity. The reader's place belongs to them, even when thousands of readers
are following the same release.

[Hosted books](../services/kernel/src/content/README.md#hosted-book-profile-of-studio) ·
[Library and Collections](library-and-collections.md) · [Continue reading](library-continue.md)

## Where they meet

A workshop member cites Mira as an example. A reader follows the link from the reply to her entry,
checks the credit, opens *Night Train*, and returns to the same reply. They can take private notes
about Mira and publish one analysis while the rest of the notebook and their reading progress stay private.

The workshop's rules determine who can read the reply. Access to the cited material depends on
the source's own permissions. A link lets people move between the two without transferring ownership.
If a source is withdrawn, a saved reference cannot restore access to it.

[Subject discussions](subject-pages.md#subject-discussion-and-questions) ·
[Knowledge workspaces](knowledge-workspaces.md#product-decision) · [Content identity and publication](architecture.md#content-identity-publication-and-routed-presentation)

## For contributors

- [First release scope](scope.md#public-systems) and [Goals](goals/README.md) explain which work is in scope and how it is verified.
- [Architecture](architecture.md) and [module boundaries](architecture/README.md) explain how responsibilities are divided.
- [Development workflow](development/README.md) covers setup, contributions, and verification.
