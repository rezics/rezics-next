# How REZICS works

REZICS helps people index information they find valuable and use it together. A reader can bookmark a
passage, look up a character, join a discussion about that character and return to the same paragraph.

## The shared index

People give things stable identities, describe them with evidence and connect them to other things.
The Wiki, Zones, Realms and personal libraries use those identities in different ways. Books and software
both belong here. A shared taxonomy lets people refer to the same concept across languages and communities.
Ratings and reviews let people share judgments about the exact thing they used.

Consider a screen reader. An editor classifies the application under assistive technology in the Wiki.
A Zone helps people find it. A Realm member reviews version 3 and rates that release. Another member
replies to the review. Someone saves version 3 in their private Library. When version 4 appears, the
review, rating and saved copy still refer to version 3. A visitor can learn about the software without
learning who owns a copy.

This example describes the [architecture we need](architecture.md#reusing-the-common-index).
REZICS will grow over successive releases. A shared capability can work for many kinds before each has
a polished interface or opens to the public. [First public scope](scope.md#what-a-release-promises)
identifies what people can expect at launch.

## Where things belong

- **What are we talking about?** A **Subject** identifies a work, software release, person, character or
  idea. Communities can refer to the same Subject and make different editorial choices about it.
- **Where are we talking?** A discussion lives in the general forum or in one **Realm**. Its home determines
  who can participate and who moderates it. A post can refer to several Subjects or none at all.
- **How did I find it?** A **Zone** can bring works and communities together for a particular audience.
  A Realm with an encyclopedia groups its selected Subjects under [Characters, Works and Concepts](../apps/web/src/community/realm-catalogue-navigation.md#realm-discussions-and-categories).
  A discussion tag points to a Concept referenced by the opening post. A Realm can host that discussion
  even if its editors have never selected the Concept for the encyclopedia.
  Finding a discussion through a different path leaves its home and access rules intact.
- **Where do I work?** Readers keep their place in **Library**. Authors prepare and publish in **Studio**.
  Organizers run a Realm through its management tools. Reading a work, joining a Realm and having permission
  to change it are separate decisions.

A writer can start a discussion in the general forum without choosing a Realm or a Subject. A reader can open a
public book without joining a community. When a Realm restricts a discussion, a link from a public page cannot
make that conversation public.

## Posts and communities

**Browse and post.** On Home, a writer spots a short post asking how to end a story. They share a
suggestion, follow the author, and check Following the next day for new posts. People can contribute
at different times. A short exchange can end there.

**Follow a discussion.** The same question comes up in a weekly writing workshop. This time it draws
hundreds of replies. A reader opens one critique directly, reads its parent for context, replies, and
later returns to that part of the thread. The feed helps them find the conversation. The thread keeps
the exchange understandable as new replies arrive.

**Share a ranking.** A writer adds a [tier list](../apps/web/src/threads/subject-boards/README.md) to a Post.
They choose characters from a game, give two forms of a character different pictures, and move them between
tiers. A reader can rank the same cast in a reply, compare placements or save a reusable
[template](creation-templates.md). A Realm can publish a common starting point for its members.
Each member edits their own copy. Changes to the original leave existing Posts intact.

**Explore a story.** A book club draws the night train route on an [interactive map](../apps/web/src/threads/subject-boards/maps.md)
in a Post. The club links the city to a station plan in a [world atlas](atlas.md). Readers can visit the same
platform from a discussion, a chapter or a game, keep their own notes and leave the ending hidden.

**Run a community.** The workshop has a **Realm**, a community with its own home, membership, and
rules. Organizers decide who may join. Moderators review reports and handle appeals. Following the
workshop alone gives no access to members-only discussions. The organizer can open the workshop
without choosing an encyclopedia view. If the group later wants a shared character catalogue, a manager
can enable it in Settings. Discussions can also take place outside a Realm in the general forum.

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

An author starts *Night Train* in Studio. They publish a short introduction while the first chapter is
still a private draft. Readers can already open the introduction from a shared link. The author can
link a character entry or start a discussion later. Neither is required to publish the book.

The author links Mira’s entry from the first chapter, chooses a saved version for the outline and
releases it. Readers can now look up Mira after the chapter. When the author corrects a paragraph
or changes a reference, readers keep seeing the published version until the author releases the update.

The author can also include a Post from the workshop. Its author keeps control over that text. Withdrawing
permission for a private Post hides it even in an older release. The original chapters remain readable.

A signed-in reader can name a passage and reopen it from another chapter in the same release, even
before *Night Train* has an encyclopedia entry of its own. Only that reader sees their bookmarks.

When an edition is listed in the catalogue, a reader can add it to their **Library** and stop midway
through a chapter. Continue brings them back to the saved paragraph in that edition. Their position
stays with the language they read, even when two translations contain identical text.

[Write an original book](../apps/web/src/studio/manuscript-workspace.md) ·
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

## Playing and extending games

The [desktop Launcher](launcher.md) manages local games, Minecraft instances, mods and saves offline.
Players can add support for another game, share the extension through GitHub and optionally link games to
REZICS Subjects. [Building a game extension](launcher/extension-sdk.md) · [Cloud sync](launcher/cloud-sync.md)

## For contributors

- [First release scope](scope.md#public-systems) and [Goals](goals/README.md) explain which work is in scope and how it is verified.
- [Architecture](architecture.md) and [module boundaries](architecture/README.md) explain how responsibilities are divided.
- [Development workflow](development/README.md) covers setup, contributions, and verification.
- [Page and workspace design](development/feature-design.md#information-placement) guides navigation decisions.
