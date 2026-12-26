# Catalogue editing

Start from the [Subject page](subject-pages.md) when the identity already exists. Use the
[creation directory](catalogue/create.md#choosing-a-creation-page) for a missing one.
For example, to fix a translation credit, open the edition that printed the name.
[Check the citation](catalogue/sources.md) and inspect the exact credit, including its role.
Find or create the translator, then propose the relationship on the edition. A proposal, its
editorial decision and its adoption in a Context are separate actions.

## Choose the change

| What needs attention? | Workflow |
| --- | --- |
| A missing work or other identity | [Create a Subject](catalogue/create.md) · [Look up the Type or field](catalogue/create.md#definition-guide) |
| A title, description or alias in a particular language | [Edit multilingual terms](catalogue/names.md#multilingual-subject-terms) |
| A selected fact, citation or disputed value | [Inspect the value](catalogue/sources.md#why-this-value) · [Propose a cited change](catalogue/corrections.md) |
| An identifier, provider suggestion or request for consent | [Provider evidence and consent](catalogue/imports.md) |
| An artist, chapter, classification or other relationship | [Add or correct a relationship](catalogue/relationships.md) |
| An introduction, quotation or original text | [Select, write or cite text](catalogue/text.md) |
| A recorded decision, pending proposal or withdrawal | [Changes and proposals](catalogue/changes.md) |
| A community’s choice of an assertion | [Compare and curate a Context](catalogue/context.md) |

## Specialist editors

Use the exact Type admitted by the current release. A general editor can hand the contributor to a
specialist without copying the private draft into an address.

- [Books, manga and story arcs](catalogue/book-editing.md) · [Publications and editions](catalogue/releases.md)
- [Albums, places and performances](catalogue/music.md) · [Films, television and episodes](catalogue/screen.md)
- [Games and add-ons](catalogue/games.md) · [Files and release groups](catalogue/releases.md#catalogue-file-and-release-group-creation)
- [People, organizations and characters](catalogue/people.md) · [Recipes](catalogue/recipes.md)
- [Concepts and schemes](catalogue/relationships.md#concept-and-scheme-creation) · [Assets and packages](catalogue/create.md#assets-and-packages)
- [AI models](catalogue/create.md#ai-models) · [Benchmarks](catalogue/create.md#benchmarks)

The [catalogue guide](catalogue/README.md) pairs reading and editing by task.

## Subject contributions

Start in the [encyclopedia](../apps/web/src/features/catalogue/README.md#encyclopedia) or on a Subject.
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
and concurrency rules. Changes uses the [revision read](catalogue/changes.md#individual-revision-explanation).
Term changes use the [native PATCH command](catalogue/names.md#ordinary-multilingual-correction).

## Who owns a change?

Semantic owns the native commands. Imports owns browser binding for the
[catalogue editorial journey](research/catalogue-editorial-journey-design.md).
Explain an individual revision using its recorded evidence. Never reconstruct a historical Item
from the current reading. A selected scalar `schema:name` is independent of the multilingual labels.
Scripts and agents can use the [on-demand importer](../services/importer/README.md#on-demand-contribution)
to submit a cited candidate through the same native proposal API.
