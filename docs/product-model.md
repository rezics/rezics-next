# How products fit together

Start with a question a person can answer. A reader wants to know which translation restores
a missing chapter. A researcher wants to know whether two labs agree about a model. Both need
identities, observations, a way to compare them and a path back to the evidence. Neither needs
REZICS to have delivered the text or run the experiment.

**Index & Analytics** is common to every field REZICS indexes. A product combines that knowledge
with the actions people take. Some products work independently and connect only when useful.
[Public availability](scope.md) is a separate decision for each journey.

## Separate the decisions

| Question | Who decides? | Example |
| --- | --- | --- |
| Which thing is this? | The [shared index](architecture.md#reusing-the-common-index) identifies Subjects, claims, relationships, editorial selection and supporting evidence. [Definitions](../packages/definitions/README.md) supply the vocabulary for each field. | A method, its named edition and the model release each have an identity. |
| What was recorded? | The domain that accepts a record controls its meaning, access, revision and withdrawal. | A lab reported a result. A reader completed a session. A publisher selected a chapter revision. |
| What can we learn? | [Analytics](entity-analysis.md) draws on records admitted by those owners. Each domain defines comparable units, populations and operations. | Compare measurements or distinguish repeated chapters from different chapters. |
| What can someone do next? | A product brings together the relevant views and operations, including corrections and returns. | Open the source, discuss an interpretation, read the chapter or publish a report. |
| Where is it available? | An application hosts the interaction. A service runs one or more capabilities. [Module boundaries](architecture.md#modules-and-boundaries) define which code can call each operation. | A reader can open Books on Web or Desktop. A runner can process jobs independently of the reports directory. |

A Post, a reading position and a store order each have an owner. They can refer to the same book.
A link uses the [resource identity](architecture.md#resource-identity) of its target. Keep the original
record and its permission checks there. When a report, Conversation or other published work becomes
a subject of independent interest, a contributor can describe it with evidence using an applicable
catalogue type. Keep the exact source revision and attribution. Publication alone cannot turn every
run, message or private record into a public Subject.

## A book from three directions

1. **From a print copy.** A contributor identifies a work, an edition and a chapter. A statement
   records where that chapter occurs. A second edition can put it elsewhere. A reader can compare
   the contents and cite the exact page without a hosted copy.
2. **From an author.** In Studio an author can publish before the book has a catalogue entry.
   A hosted outline selects manuscript or Post revisions, positions and languages. A link between
   a catalogue occurrence and a reading must identify the intended placement. Reordering the draft
   leaves the released text and bibliographic evidence intact.
3. **From a reader.** Personal Library owns copies and progress. A reader can keep a print copy,
   a bookmark in a hosted release and a review of the work. Losing access to one Post can hide
   its text without erasing the independent records.

[Book discovery](book-discovery.md) · [Chapter matching](../services/kernel/src/semantic/chapter-discovery.md) ·
[Publication](../services/kernel/src/content/hosted-chapters.md) · [Library](library-and-collections.md)

## The same design in other fields

| Product | Indexed knowledge | Question a person can answer from REZICS data | Capability with its own lifecycle |
| --- | --- | --- | --- |
| [Benchmarks](benchmarks.md) | Methods, version lineage, suite membership, model releases | Do two independent measurements agree under the same conditions? | Report intake, task publishing, Arena, Judgment and optional execution |
| [Music and screen](products/guides/music-and-screen.md) | Compositions, recordings, ordered tracks, scenes, credits | Which uses point to this performance, and which identify only the composition? | Audio, video and access to a particular release |
| [Games and software](products/guides/games.md) | Releases, platforms, dependency and asset relationships | Which add-on versions work together? | Package resolution, download, local installation, play sessions |
| [Research](products/guides/research.md) | Works, people, credited contributions and citations | Which selected facts depend on one publication? | Private notes, [Conversations](conversations.md) and selective publication |
| [Communities](products/guides/communities.md) | Shared entries, editorial Contexts and named concepts | How does this community’s selection or rating population differ? | Realm membership, moderation and Posts can exist before a catalogue is adopted |
| [Geography](geo.md) | Places, names, administrative relations and sources | Which records lie in a region under a given spatial rule? | Spatial observations and private subscriptions. [Atlas](atlas.md) owns authored maps and story timelines. |
| [Trading](commerce.md) | Product, release and asset identity | Which versions and terms does an offer cover? | [Inventory](inventory.md), [orders](asset-shop.md) and [settlement](economy.md) retain separate authorities |

## Applications and services

The [main website](../apps/web/README.md) hosts many products. [Desktop](../apps/desktop/README.md)
and [Mobile](../apps/mobile/README.md) add device behavior. Reader and the shared editor are embedded
experiences. [Local Editor](products/applications/local-editor.md) has its own file workflow.
[Launcher](launcher.md) can start an installation offline. An optional Subject link helps it combine
observations across installations. [Vault](vault.md) can manage credentials without knowing anything
about a Subject. Neither common sign-in nor a shared brand implies a dependency on the graph.

Design dependencies per operation. A benchmark report needs an identified method and target. A provider
outage must leave admitted reports readable. A runner needs an authorized request and a way to return
a result to a still-live job. It has no authority to publish a report or decide what a reader can see.
A separate service makes sense when execution needs its own scaling, isolation or operating policy.
Keep the contract small even while both capabilities run in Kernel.

## Adding a field or product

Begin with a real example and a counterexample. Identify what survives if an outside service disappears.
Name the record, unit, version, provenance and owner behind each comparison. Choose the existing
[search and discovery](search-conditions.md), publication, community and personal capabilities that fit.
Explain what a user can do without linking the index. Walk through correction, withdrawal and a second
use of the same object. Record any new rule once with its owner and link the complete journey from the
[handbook](products/index.md). Use the [area briefs](goals/README.md) for implementation and acceptance.
