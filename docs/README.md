# How REZICS works

People come to REZICS to take part in a community, build an encyclopedia, or publish and read books.
Each has its own audience and activities. A person can spend all their time in one, or follow connections
between them. These examples describe the product. [First public scope](scope.md) identifies what belongs
in the first release.

## Communities

Discussions can start in the general forum or within a community. The place where someone posts
determines which rules apply. The topic of the post is a separate choice.

A group of writers starts a weekly workshop. The organizers open a **Realm**, the community's home,
set participation rules, and decide who can join. The first post asks how to write a convincing ending.
The group can run the whole workshop without creating or adopting an encyclopedia entry.

- **Finding people and conversations.** A visitor discovers a public post on Home and follows the
  workshop. Following keeps the visitor up to date. Joining is a separate decision, and following
  alone gives no access to members-only discussions.
- **Taking part.** A member starts a thread, replies to a particular critique, and edits their reply.
  Other readers can react, follow the exchange, and return to that reply in a long conversation.
- **Running the group.** Moderators review reports, apply local rules, and handle appeals. Membership,
  posting rights, and the visibility of a particular reply can change independently.

[Home and Following](feeds.md) · [Membership and following](../services/kernel/src/community/README.md#realm-participation-and-following) ·
[Thread reading](../services/kernel/src/content/README.md#current-thread-reading-page) · [Community moderation](goals/content.md#done-when)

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
