# Products inside the main site

Start with the reason someone returns. Use the [route inventory](route-inventory.md) to find the
entry points and [public scope](../../docs/products/scope.md) to check what is available to whom. The
questions below guide design review. They describe the experience to aim for across those entries.
A family can have several products, and several products can share an address.

## Who needs to get back to what?

| Product family | Work people return for | What must survive a handoff? |
| --- | --- | --- |
| Discovery and choice | Home, Following, category browsing, search, work and edition selection, ratings and reviews | A reader compares two translations, opens a review and returns to the same edition in the filtered results. |
| Reading and personal Library | Reader, passage notebook, shelves, progress, diary, goals, physical copies, loans, imports, recovery and personal media | Opening an old passage leaves today's reading position intact. Two copies of the same edition can be on different loans. |
| Saving and curation | Personal saves, Liked, ordered Collections and saved queries | A critic can save a review they disagree with. Removing one appearance in a public reading list leaves other appearances, private saves and preferences alone. |
| Catalogue and evidence | Relationships, credits, sources, corrections, alternate editorial contexts and external contributions | Someone follows a credit to its evidence and corrects the right release in the right context. The return leads to that credit. |
| Writing and publishing | Serial fiction, the document editor, Knowledge, branching conversations and reusable templates | An author checks a published revision as a visitor and resumes the next chapter without publishing a draft or private source material. |
| People and communities | Profiles, follows, threads, replies, notifications, Realm management and Zone sites | Following a mention, checking a parent reply and visiting a profile preserves the draft and the exact reply being answered. |
| Exploration, play and research | Atlases, branching fiction, benchmarks and analytics | Readers can revisit a place or a branch. Researchers can retrace a result to its input version, population and time window. |
| Identity, trust and operations | Preferences, sign-in, recovery, organization management, representation requests, operators, connected applications, history, moderation and appeals | A person acting for an organization can identify the actor, affected account and audience before a change and verify the result afterward. |
| Distribution and other services | Share previews, search indexing, offers, orders, entitlements, Wallet, private messaging and geographic subscriptions | A link should still resolve under the recipient's own access. Previewing or sharing an address cannot transfer permission. Check each service's release scope independently. |

## Where a dedicated experience earns its place

A reader choosing a translation needs edition differences and availability. A collector lending the
same book needs its physical copy, borrower and due date. Keep a shared title and identity. Give the
collector a place to manage outstanding loans across books, reachable from both Library and a copy.

Content types also change the unit of work. Readers follow volumes and chapters, comic readers
track issues and side stories, viewers follow seasons and cuts, and listeners move between recordings,
discs and tracks. A game can have add-ons, a visual novel can have routes and endings, and a character
can have a different performer in each release. Software releases have platform requirements, files
have formats and licenses, recipes have ingredients and steps, and a place can belong to a fictional
map. Choose the preview, ordering and resume action for that unit. A mixed Collection still has one
curator-defined order.

Look inside existing pages for products that have no independent route. For example,
[the asset library](../../docs/capabilities/library/asset-library.md) uses a Library query parameter,
[game saves](../../apps/web/src/settings/game-save-settings.tsx) live under Settings and
[a software release](../../apps/web/src/open-source-market) has its own project view. Check the
entry, the user's recurring task and recovery before deciding whether it needs separate navigation.

## Products inside another page

Look for a second job that a person can start, leave and return to. Its entry can stay close to the
object that prompted it. Its controls and recovery belong to that job.

| Starting point | What someone comes back to do | A revealing case |
| --- | --- | --- |
| [Account directory](https://storybook.rezics.dev/?path=/story/pages-account-management-accounts--identify-by-id) | Manage a specific organization and its members. | Find one of five unnamed organizations by its short reference, confirm the full ID and return to the right row. Preserve the same target on the handoff to Auth. |
| [Representation requests](../../apps/web/src/account-verification/README.md) | Prove which person or organization a member represents and check what visitors see. | [Open an approved request](https://storybook.rezics.dev/?path=/story/pages-account-settings--verification-approved). Check the public identity separately, including when it still refers to an earlier application. |
| [Following](../../apps/web/src/library/following-reading/mixed-reading.md) | Read discussions across a personal selection of Realms. | Choose four Realms. Return after one becomes private. A saved selection can identify the set, while current access determines what can be read. |
| [Series](https://storybook.rezics.dev/?path=/story/pages-subjects-literary-work--series) | Compare translations and formats within one volume. | Pick the first volume, find an English paperback among twelve editions, open it and return first to that selection and then to the volume. |
| [Catalogue corrections](../../docs/capabilities/catalogue/relationships.md#missing-related-work) | Create a missing work while documenting a relationship. | [Return with a new candidate](https://storybook.rezics.dev/?path=/story/catalogue-missing-related-work--create-and-return). The editor can decline it without losing the citation or submitting the relation. |
| [Account activity](../../apps/web/src/inbox/README.md) | Understand which contributions earned a particular achievement. | [Open a notice](https://storybook.rezics.dev/?path=/story/account-activity--inbox) from Unread, inspect the exact achievement version and return with the filter intact. |
| [Uploaded media](../../apps/web/src/media/own-inventory/README.md) | Identify an upload by its use before removing it. | [Open the discussion](https://storybook.rezics.dev/?path=/story/library-private-data-my-uploaded-media--browse-uploads) for the second of two similar files. Return to that exact file. After an interrupted removal the next attempt must still refer to it. |

Storybook links open fictional examples. The product questions extend beyond the data those examples supply.

## Where to start a review

Follow a reader from search through two similar editions to a chapter. Save a passage and leave.
Return from Library, quote the passage in a draft and inspect what another reader can see. Follow a
discussion of that draft's published version to a character, the performer on that specific edition
and the source of the credit. Return to the original reply with the draft intact.

This walk exposes different kinds of position. A bookmark, a resume point, a reply target and a
place in search results can all refer to the same work. Reusing one value for them would lose the
reader's intent. Keep each with the product that can restore it and carry the precise destination
across links. If the destination becomes unavailable, preserve a way back without disclosing its
private details.
