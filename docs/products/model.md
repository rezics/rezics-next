# How products fit together

Start with a question a person can answer. A reader wants to know which translation restores
a missing chapter. A researcher wants to know whether two labs agree about a model. Both need
identities, observations, a way to compare them and a path back to the evidence. Neither needs
REZICS to have delivered the text or run the experiment.

**Index & Analytics** is common to every field REZICS indexes. A product combines that knowledge
with the actions people take. Some products work independently and connect only when useful.
[Public availability](scope.md) is a separate decision for each journey.

## Separate the decisions

1. **Which thing is this?** The [shared index](../architecture/scale.md#reusing-the-common-index)
   identifies Subjects, relationships, claims, editorial selections and evidence.
   [Definitions](../../packages/definitions/README.md) supply each field’s vocabulary.
   A method, its named edition and the model release each have an identity.
2. **What was recorded?** A lab reported a result. A reader completed a session.
   A publisher selected a chapter revision. The domain accepting each record controls
   its meaning, access, revision and withdrawal.
3. **What can we learn?** [Analytics](../capabilities/catalogue/entity-analysis.md) draws on records admitted by
   their owners. Each domain defines comparable units, populations and operations.
   This is how a reader can tell repeated chapters from different chapters.
4. **What can someone do next?** A product brings together the relevant actions.
   A reader can open the source, discuss an interpretation, read the chapter or publish
   a report. Include a way to correct a record and get back to the original question.
5. **Where does this run?** An application hosts the interaction. A service runs one or more
   capabilities. [Module boundaries](../architecture/scale.md#modules-and-boundaries) define which code
   can call each operation. Web and Desktop can both offer Books. A runner can process jobs
   independently of the reports directory.

A [relationship](../capabilities/catalogue/relationship-model.md) can connect records across owners. Ask what happens when
a writer removes one link. The book can lose a direct discussion reference yet still appear
in the same reading club's catalogue. Separating these actions also explains why a club can
count a reader's vote without speaking for that reader.

A Post, a reading position and a store order each have an owner. They can refer to the same book.
A link uses the [resource identity](../architecture/scale.md#resource-identity) of its target. Keep the original
record and its permission checks there. When a report, Conversation or other published work becomes
a subject of independent interest, a contributor can describe it with evidence using an applicable
catalogue type. Keep the exact source revision and attribution. Publication alone cannot turn every
run, message or private record into a public Subject.

## Spaces

A **Space** is a product family. Each member has its own identity, audience and management rules.
Choose the product by what people return to do.

| People return to… | Create | Who can act |
| --- | --- | --- |
| Participate in a community | [Realm](community/realms.md) | Members and visitors participate under the Realm’s rules. Its managers govern membership and moderation. |
| Explore a curated site | [Zone](knowledge/zones.md) | Curators compose navigation and pages from admitted sources. Source owners control what visitors can read. |
| Hear from a person or team | [Page](community/pages.md) | A publisher appoints contributors and selects releases. Readers follow the Page and can join discussions on individual articles. |

Create the concrete product directly. There is no separate Space to provision, join, own, follow or delete.
A [profile](platform/profiles.md) identifies an account. A Page gives one of its projects a distinct public
identity. A [Blog](creation/blog.md) gives the Page a reading site, themes, author tools and portable output.
One Page can run a Blog without also operating a Realm or Zone.

## A book from three directions

[Discovery](../capabilities/catalogue/book-discovery.md) is a themed [Zone](../capabilities/zones/README.md). It can bring a visitor to a Work,
an edition or a character. Each has its own [Subject](knowledge/catalogue.md). A Zone can
choose how to present that Subject. The identity, evidence and [Wiki corrections](knowledge/wiki.md)
stay with the same catalogue operations even when the visitor arrives from a different topic or a
direct link. Withdrawing the Zone removes that entry point. The catalogue decides whether the
individual Subject can still be read elsewhere.

1. **From a print copy.** A contributor identifies a work, an edition and a chapter. A statement
   records where that chapter occurs. A second edition can put it elsewhere. A reader can [compare
   the contents](../capabilities/catalogue/entity-analysis.md#compare-the-contents-of-editions) and cite the exact page
   without a hosted copy.
2. **From an author.** In Studio an author can publish before the book has a catalogue entry.
   A hosted outline selects manuscript or Post revisions, positions and languages. A link between
   a catalogue occurrence and a reading must identify the intended placement. Reordering the draft
   leaves the released text and bibliographic evidence intact.
3. **From a reader.** Personal Library owns copies and progress. A reader can keep a print copy,
   a bookmark in a hosted release and a review of the work. Losing access to one Post can hide
   its text without erasing the independent records.

[Book discovery](../capabilities/catalogue/book-discovery.md) · [Chapter matching](../../services/kernel/src/semantic/chapter-discovery.md) ·
[Publication](../../services/kernel/src/content/hosted-chapters.md) · [Library](../capabilities/library/README.md)

## The same design in other fields

- **[Benchmarks](../capabilities/benchmarks.md).** Do independent measurements agree under the same conditions?
  The index connects methods, version lineage, suites and model releases. Report intake,
  task publication, Arena, Judgment and optional execution each have their own rules.
- **[Openings](../capabilities/openings.md).** Can enough people attend the same shift to cover the cost of opening?
  A Subject identifies the work. A private request can outlive a failed round. A booked party
  occupies one activity at the accepted price.
- **[Music and screen](guides/music-and-screen.md).** Which scenes use this performance?
  [Compare entries](../capabilities/catalogue/entity-analysis.md#compare-two-entries) for shared performers, recordings and credits. Media playback depends on access
  to the particular release.
- **[Games and software](guides/games.md).** Which add-on versions work together?
  Check releases, platforms and dependencies. Package resolution, download, installation and
  play sessions belong to distribution and device workflows.
- **[Research](guides/research.md).** Which selected facts depend on one publication?
  Trace citations to works, people and credited contributions. Keep private notes and
  [Conversations](../capabilities/knowledge/conversations.md) separate from selective publication.
- **[Communities](guides/communities.md).** How does this group’s selection or rating
  population differ? Compare shared entries under different editorial Contexts. Realm membership,
  moderation and Posts can exist before a community adopts a catalogue. A Realm can govern
  [how discussions are classified](../capabilities/community/realm-classification.md) independently of that reading.
- **[Geography](../capabilities/places/geo.md).** Which records lie in a region under a given spatial rule?
  Connect places, names and administrative relations to observations. Subscriptions stay private.
  [Atlas](../capabilities/places/atlas.md) owns authored maps and story timelines.
- **[Trading](../capabilities/economy/commerce.md).** Which versions and terms does this offer cover?
  Follow product, release and asset identity. [Inventory](../capabilities/economy/inventory.md), [orders](../capabilities/economy/asset-shop.md)
  and [settlement](../capabilities/economy/README.md) each control their own records.

## Applications and services

The [website](../../apps/web/README.md) hosts many products. A reader can start with one shared
guide, a researcher with a private note and a writer with a manuscript. The [product entry plan](entries.md)
explains when to use a direct link, a dedicated workspace or a configured Zone.

[Desktop](../../apps/desktop/README.md)
and [Mobile](../../apps/mobile/README.md) add device behavior. Reader and the shared editor are embedded
experiences. [Local Editor](applications/local-editor.md) has its own file workflow.
[REZICS Library](applications/library.md) resolves the same project or game on each device
through [local bindings](../architecture/library.md). Its
[Launcher](../capabilities/launcher/README.md) can start an installation offline. An optional Subject link helps it combine
observations across installations. [Vault](../capabilities/vault.md) can manage credentials without knowing anything
about a Subject. Neither common sign-in nor a shared brand implies a dependency on the graph.

Design dependencies per operation. A benchmark report needs an identified method and target. A provider
outage must leave admitted reports readable. A runner needs an authorized request and a way to return
a result to a still-live job. It has no authority to publish a report or decide what a reader can see.
A separate service makes sense when execution needs its own scaling, isolation or operating policy.
[Where a module ends and a service begins](../architecture/services.md) traces the live calls and
identifies what a future split would have to preserve.

## Adding a field or product

Begin with a real example and a counterexample. Identify what survives if an outside service disappears.
Follow [one large case](../architecture/scale.md#bounded-operations) through the same caller. For a
comparison across releases, can a reader still reach the last report after a correction?
Name the record, unit, version, provenance and owner behind each comparison. Choose the existing
[search and discovery](../capabilities/search/conditions.md), publication, community and personal capabilities that fit.
Explain what a user can do without linking the index. Walk through correction, withdrawal and a second
use of the same object. Record any new rule once with its owner and link the complete journey from the
[product guide](README.md). Use the [area briefs](../areas/README.md) for implementation and acceptance.
