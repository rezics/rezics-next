# Catalogue editing

Start from the [Subject page](subject-pages.md) when the identity already exists. Use the
[creation directory](create.md#choosing-a-creation-page) for a missing one.
For example, to fix a translation credit, open the edition that printed the name.
[Check the citation](sources.md) and inspect the exact credit, including its role.
Find or create the translator, then propose the relationship on the edition. A proposal, its
editorial decision and its adoption in a Context are separate actions.

## Choose the change

| What needs attention? | Workflow |
| --- | --- |
| A missing work or other identity | [Create a Subject](create.md) · [Look up the Type or field](create.md#definition-guide) |
| A title, description or alias in a particular language | [Edit multilingual terms](names.md#multilingual-subject-terms) |
| A selected fact, citation or disputed value | [Inspect the value](sources.md#why-this-value) · [Propose a cited change](corrections.md) |
| An identifier, provider suggestion or request for consent | [Provider evidence and consent](imports.md) |
| An artist, chapter, classification or other relationship | [Add or correct a relationship](relationships.md) |
| An introduction, quotation or original text | [Select, write or cite text](text.md) |
| A recorded decision, pending proposal or withdrawal | [Changes and proposals](changes.md) |
| Which assertions an editorial Context uses | [Compare and curate a Context](context.md#realm-context) |

## Specialist editors

Use the exact Type admitted by the current release. A general editor can hand the contributor to a
specialist without copying the private draft into an address.

- [Books, manga and story arcs](book-editing.md) · [Publications and editions](releases.md)
- [Albums, places and performances](music.md) · [Films, television and episodes](screen.md)
- [Games and add-ons](games.md) · [Files and release groups](releases.md#catalogue-file-and-release-group-creation)
- [People, organizations and characters](people.md) · [Recipes](recipes.md)
- [Concepts and schemes](relationships.md#concept-and-scheme-creation) · [Assets and packages](create.md#assets-and-packages)
- [AI models](create.md#ai-models) · [Benchmarks](create.md#benchmarks)

The [catalogue guide](README.md) pairs reading and editing by task.

## Subject contributions

Start in the [encyclopedia](../../../apps/web/src/features/catalogue/README.md#encyclopedia) or on a Subject.
Where the header admits **History**, it sits beside **Contribute**. The menu leads directly to sources,
Global proposals and review in the current Context when applicable. Edit and Create group the remaining
destinations. Keep Context review and relation editing in this menu on the reading overview so corrections
carry the current Subject address. Preserve separate links where the menu is absent, including Realm review.
Each entry preserves the underlying field, Recipe and publication conditions. The shared menu handles
keyboard navigation, Escape, focus return and the phone sheet’s Back control.

A proposal in History can already have a decision. Filter the loaded events by kind, open the recorded
revision and use its current candidate link to inspect the latest evidence. A change to the public selection
requires its own action. An editor comparing a community selection with Global opens Context review.

Context review uses the exact Context returned by the Subject read and retains the Realm when supplied.
A missing Context suppresses that link. Relations retain the current Realm address and its native unsupported-context explanation.
Sources and Changes remain ordinary readers. Signed-out editing/review navigation carries the exact chosen
localized destination, including Context or work query, through the existing session sign-in return parameter.
Native pages and the Web server decide current access, disclosure and available commands.
Creation, later proposals and term changes have separate authority. A citation grants no permission
and supplies no ingestion Source metadata.

Opening the menu adds no server call or per-row read. Each editor owns its drafts, request keys
and concurrency rules. Changes uses the [revision read](changes.md#individual-revision-explanation).
Term changes use the [native PATCH command](names.md#ordinary-multilingual-correction).

## Who owns a change?

Semantic owns the native commands. Imports owns browser binding for the
[catalogue editorial journey](../../research/index/editing.md).
Explain an individual revision using its recorded evidence. Never reconstruct a historical Item
from the current reading. A selected scalar `schema:name` is independent of the multilingual labels.
Scripts and agents can use the [on-demand importer](../../../services/importer/docs/contribution.md)
to submit a cited candidate through the same native proposal API.
