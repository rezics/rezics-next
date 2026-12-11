# How REZICS works

REZICS connects an encyclopedia, community discussions, and a personal library. A reader might
start with a novel and look up a character. A fan might start with a debate about that character
and follow the evidence back to the novel. Both arrive at the same entry.

## One character, two communities

Imagine a character called Mira in a novel called *Night Train*. This example explains the product
model. [First public scope](scope.md) identifies what belongs in the first release.

1. **An editor starts a page.** The editor creates a public entry for Mira, cites the novel, and
   links the two. Anyone who can read the entry can follow the link and check the source. Nobody
   needs to open a fan site first.
2. **Two communities adopt Mira.** A book club and a group following the screen adaptation both
   use the existing entry. Each runs its own discussions and chooses what to show. Neither has to
   copy Mira's page or take control of the shared entry.
3. **A contributor corrects a credit.** Once editors approve and select the correction, the shared
   page and the book club that follows it show the new credit. The other group keeps its own explicit
   selection. Readers can inspect the history and evidence they still have permission to see.
4. **A reader follows the discussion.** A reply leads to Mira, then to the novel. The reader picks
   a translation, saves a place in that edition, and returns to the reply. They can write private
   notes and publish one analysis without exposing the rest of the notebook or their reading progress.
5. **The club removes Mira from its catalogue.** The original page and the other group's adoption
   survive. Withdrawing access to the underlying evidence is a different action. A saved reference
   cannot give someone permission to see material they can no longer read.

## What the names mean

| Term | In this example | Further reading |
| --- | --- | --- |
| **Subject** | Mira has a stable identity across all three views. The novel, its translation, and the film have distinct identities connected by relationships. | [Characters and credits](catalogue-editing.md#browser-flow-fictional-character-identity-and-credits) |
| **Global** | The shared editorial selection for Mira, available independently of any community. | [Why this value appears](catalogue-editing.md#browser-flow-why-this-value) |
| **Context** | The editorial choices that determine which facts a page inherits, replaces, or suppresses. | [Context review](subject-pages.md#context-review) |
| **Realm** | A community with its own members, rules, discussions, and publications. It can use a Context to present Mira. | [Realm views](subject-pages.md#realm-context) |
| **Library** | A reader's own collection and progress, including the edition they want to continue. | [Continue reading](library-continue.md) |

The same distinction applies beyond books. A musical composition can have several recordings.
Listeners can discuss the composition together while crediting a performer on just one recording.

## Where to go next

| I want to understand… | Start here |
| --- | --- |
| How a reader discovers a post and reaches the right conversation | [Home and Following](feeds.md) · [Subject discussions](subject-pages.md#subject-discussion-and-questions) |
| How editors establish a fact and readers follow its source | [Contribution review](catalogue-editing.md#shared-contribution-review) · [Relationships on a page](subject-pages.md#relations-characters-and-credits-on-pages) |
| How people publish a novel, keep a library, or share their writing | [Hosted books](../services/kernel/src/content/README.md#hosted-book-profile-of-studio) · [Library and Collections](library-and-collections.md) · [Knowledge workspaces](knowledge-workspaces.md#product-decision) |
| What the first release includes and how each feature is verified | [Release scope](scope.md#public-systems) · [Goals and acceptance](goals/README.md) |
| How the code implements the product | [Architecture](architecture.md) · [Module boundaries](architecture/README.md) · [Development workflow](development/README.md) |
