# How product boundaries work in practice

[How REZICS works](../README.md)

Use these cases to trace identity, access and ownership across products. The [product model](model.md)
explains the boundaries. [Release scope](scope.md) determines which parts are public.

## Where things belong

- **What do I want to keep seeing?** [Feeds](../capabilities/community/feeds.md) lets people choose sources, read their
  updates, save searches and organize the sidebar. A novelist can appear in several feeds from one
  follow. A Zone is a destination with its own pages. Books, the Zone directory and the Realm
  directory are examples. A feed can bring a reader back to a list inside one of these Zones.

- **What did I save?** A **Resource** keeps its own identity wherever it appears. A reader can save a reply
  or a book directly. A curator can place either one twice in a [Collection](../capabilities/library/README.md)
  with a different note each time. Each reader still needs permission to see the source.
- **What name can I use?** A [Path](../capabilities/accounts/paths.md) names a Resource in a particular namespace.
  An editor can find a plugin by name using a configured namespace ID. A community can give a
  Zone and its pages short public addresses. One organization can manage several such catalogs.
- **What are we talking about?** A **Subject** identifies a work, software release, person, character or
  idea in the shared catalogue. Book, Video Game and Series are Subject types.
  Communities can refer to the same Subject and make different editorial choices about it.
- **Where are we talking?** A discussion lives in the general forum or in one **Realm**. Its home determines
  who can participate and who moderates it. A post can refer to several Subjects or none at all.
- **How did I find it?** A **Zone** can bring works and communities together for a particular audience.
  A Realm with an encyclopedia groups its selected Subjects under [Characters, Works and Concepts](../../apps/web/src/community/realm-catalogue-navigation.md#realm-discussions-and-categories).
  **Discussion filters** combines [opening links and Realm choices](../capabilities/community/realm-classification.md).
  A reader can find a group's confirmed reports about a model even without an encyclopedia.
  Finding a discussion through a different path leaves its home and access rules intact.
- **Which copy can I sell?** [Inventory](../capabilities/economy/inventory.md) shows the assets an account actually
  holds, including restricted items. Market checks the exact copy again before reserving it.
  Library records a person's own history. A mod can be in both places or either one alone.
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

**Run a shared account.** The workshop has two editors and a weekly announcement bot. Each can
[publish for the workshop](community/posts.md#publish-for-another-account) with separate
credentials and limits. A reader can reply in a [connected Telegram group](../../services/bot/README.md)
and continue the same discussion on the website.

**Share a ranking.** A writer adds a [tier list](../../apps/web/src/threads/subject-boards/README.md) to a Post.
They choose characters from a game, give two forms of a character different pictures, and move them between
tiers. A reader can rank the same cast in a reply, compare placements or save a reusable
[template](../capabilities/creation/creation-templates.md). A Realm can publish a common starting point for its members.
Each member edits their own copy. Changes to the original leave existing Posts intact.

**Explore a story.** A book club draws the night train route on an [interactive map](../../apps/web/src/threads/subject-boards/maps.md)
in a Post. The club links the city to a station plan in a [world atlas](../capabilities/places/atlas.md). Readers can visit the same
platform from a discussion, a chapter or a game, keep their own notes and leave the ending hidden.

**Run a community.** The workshop has a **Realm**, a community with its own home, membership, and
rules. Organizers decide who may join. Moderators review reports and handle appeals. Following the
workshop alone gives no access to members-only discussions. The organizer can open the workshop
without choosing an encyclopedia view. If the group later wants a shared character catalogue, a manager
can enable it in Settings. Discussions can also take place outside a Realm in the general forum.

**React to a post.** Where voting is enabled, a reader can vote, change their choice, or clear it.
Their own confirmed choice and the public total answer different questions. A retry must preserve
the reader's latest choice even while the count catches up.

[Tune Home](../capabilities/community/feeds.md#choosing-a-feed-on-home) · [Personal feeds](../capabilities/community/feeds.md#personal-feeds) · [Home and Following](../../services/kernel/src/content/feed-delivery.md#home-and-following-streams) · [Thread reading](../../services/kernel/src/content/thread-reading-contract.md#current-thread-reading-page) ·
[Membership and following](../../services/kernel/src/community/docs/my-realms.md#realm-participation-and-following) ·
[Moderation](../areas/content.md#done-when) · [Reactions](../../services/kernel/src/content/feed-publication.md#content-reaction-summaries)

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

[Characters and credits](../capabilities/catalogue/people.md#fictional-character-identity-and-credits) ·
[Why a value appears](../capabilities/catalogue/sources.md#why-this-value) · [Context review](../capabilities/catalogue/context.md#context-review) ·
[Realm views](../capabilities/catalogue/context.md#realm-context) ·
[Creative assets and packages](../capabilities/catalogue/media.md#discover-and-reuse-a-creative-asset) ·
[Asset preview tools](../../apps/web/src/features/asset-tools/README.md)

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

[Write an original book](../../apps/web/src/studio/manuscript-workspace.md) ·
[Hosted books](../../services/kernel/src/content/books-contract.md#publish-from-studio) ·
[Library and Collections](../capabilities/library/README.md) · [Continue reading](../capabilities/library/continue.md)

## Where they meet

A workshop member cites Mira as an example. A reader follows the link from the reply to her entry,
checks the credit, opens *Night Train*, and returns to the same reply. They can take private notes
about Mira and publish one analysis while the rest of the notebook and their reading progress stay private.

The workshop's rules determine who can read the reply. Access to the cited material depends on
the source's own permissions. A link lets people move between the two without transferring ownership.
If a source is withdrawn, a saved reference cannot restore access to it.

[Subject discussions](../capabilities/catalogue/community.md#subject-discussion-and-questions) ·
[Knowledge workspaces](../capabilities/knowledge/README.md#product-decision) · [Content identity and publication](../architecture/scale.md#content-identity-publication-and-routed-presentation)

## Playing and extending games

The [Catalogue](../../packages/definitions/docs/software.md#creative-assets-and-packages) connects reusable assets
to the works that use them. A creator can find the model, effect and UI behind one game item, compare
previews and check the exact revision's terms. A pack lists its contents and the dependencies of each
release. The [shared package solver](../../packages/distribution/README.md) selects compatible releases
and exposes their files for review across clients. A file may have several locations, including a
[GitHub Release](../../packages/distribution/GITHUB.md).
[Add an asset](../capabilities/catalogue/create.md#assets-and-packages) · [Find one with an agent](../../examples/assets/README.md)

Start from [local files](../../packages/distribution/INTAKE.md) or a [Fab listing](../../packages/distribution/FAB.md)
to prepare Catalogue drafts. Keep the exact releases and licence evidence in a
[project snapshot](creation/distribution.md#keep-a-project-record). Review changes before
an editor import and keep credit lines on a separate sheet for each snapshot.

Open [Library](../capabilities/library/asset-library.md) to organize wishes and Copies, manage private releases and assign
team seats. The [local index](../../packages/distribution/LOCAL.md) finds the files used in each project.
Review [subscription terms](../capabilities/economy/asset-shop.md#manage-subscriptions) and claim included releases in Wallet.

Try the [development asset shop](../capabilities/economy/asset-shop.md) to submit a release, collect co-creator consent,
price a bundle with [Economy promotions](../capabilities/economy/README.md#promotions) and deliver files with test Wallet units.
[Private file sources](../../packages/distribution/PRIVATE.md) use a separate local account
approval. [Game packs](../capabilities/launcher/game-packs.md) support reviewed installs from either source.

In [REZICS Library](applications/library.md), [Launcher](../capabilities/launcher/README.md) manages local games,
Minecraft instances, mods and saves offline.
Players can add support for another game, share the extension through GitHub and optionally link games to
REZICS Subjects. [Building a game extension](../capabilities/launcher/extension-sdk.md) · [Cloud sync](../capabilities/launcher/cloud-sync.md)

## In the browser

[REZICS Connect](../capabilities/browser.md) opens provider exports, compares answers, saves passages and connects
external works to Subjects. [REZICS Scripts](../../apps/browser-scripts/README.md) runs the versions
a reader approves for selected sites. [Write a script](../../packages/browser-sdk/README.md)

## Private credentials

[REZICS Vault](../capabilities/vault.md) keeps personal and shared credentials on the user’s devices. People can use it offline, connect a sync server, or share selected items. Main-site sign-in and Vault unlock are independent.
