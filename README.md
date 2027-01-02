# REZICS

REZICS aims to bring all knowledge together across languages, fields and platforms. People
use [Index & Analytics](docs/capabilities/catalogue/entity-analysis.md) to connect records, compare evidence and create.
REZICS also provides [the works themselves](docs/overview.md#providing-the-works).
What people learn by reading, watching, listening, playing or using a tool can change what
everyone else discovers. [Why REZICS exists](docs/overview.md#why-rezics-exists)

Our long-term ambition is to support frequent use with low latency under heavy traffic,
even at data volumes on the scale of X or larger.

**Build within today's budget. Avoid designs that depend on small datasets.** Size infrastructure
for current demand. When a reader switches [feeds](docs/capabilities/community/feeds.md), for example, use indexes to find
a bounded set of candidates. Opening a feed should never require scanning the whole catalogue or
replaying the reader's entire history.

**Give each person their own REZICS.** [Feeds](docs/capabilities/community/feeds.md) lets readers choose their sources,
decide what belongs together and arrange how they return. Make the default useful on first visit.
Give people and their agents the [same fine-grained controls](docs/design/README.md#advanced-customization).

- **[Discovery](docs/overview.md#one-centre-of-knowledge).** Follow a melody from a game to an older
  song, compare the evidence and bring a new connection back to a community.
- **[Posts and communities](docs/products/journeys.md#posts-and-communities).** Browse a feed, share a short
  post, or follow a long discussion. Start a group with its own membership, rules, and moderation.
- **[Encyclopedia](docs/products/journeys.md#encyclopedia).** Create a cited character page before any fan
  community exists. Several communities can later use that entry and make their own editorial choices.
- **[Reading and publishing](docs/products/journeys.md#reading-and-publishing).** Publish a chapter, choose
  an edition to read, and return to the exact paragraph saved in your personal library.

Where these activities meet, a reader can follow a link from a reply to a character, check the
source, open the novel, and return to the same conversation.

REZICS is in development. The [first release](docs/products/scope.md) focuses on books and hosted novels.
The index also describes software and its releases, films, games, music, people, characters and credits.

**[Product map](docs/products/README.md)** · [Developer Hub](https://rezics.dev/) · [Internal handbook](https://handbook.rezics.dev/) ·
[How REZICS works](docs/README.md) · [Engineering reference](docs/engineering/README.md) · [Release scope](docs/products/scope.md)

## Find the right document

| Task | Start here |
| --- | --- |
| Find a product, including embedded tools | [Product map](docs/products/README.md) · [Shared capabilities](docs/capabilities/README.md) · `bun run guide products <task>` |
| Decide where a new capability belongs | [Product model](docs/products/model.md) and [architecture](docs/architecture/scale.md) |
| Find the authoritative rule or implementation | [Engineering reference](docs/engineering/README.md) and [area briefs](docs/areas/README.md) |
| Make a change | [Development setup](docs/development/README.md#commands) and [contributing](CONTRIBUTING.md) |
| Check evidence for a decision | [Research by question](docs/research/README.md) and [interface references](ref/README.md) |
| Follow a complete user journey | [Books](docs/products/guides/books.md), [Benchmarks](docs/products/knowledge/benchmarks.md) or [all products](docs/products/README.md) |

## Explore the project

- **[Use REZICS with an agent](examples/agents/README.md).** Discover tools, link Subjects, prepare a
  Conversation and cite a published answer in a private Knowledge document. [Public entry](apps/web/public/llms.txt)
- **Workspace.** `apps/` contains the product clients and account site. `services/` contains the native Kernel,
  Auth, and Importer. `packages/` contains shared contracts, domain logic, and UI. `tools/` contains project tooling.
- **Architecture.** The [architecture check](docs/architecture/README.md) describes the boundaries enforced by the
  [module manifest](docs/architecture/modules.json).
- **Contributing.** [Worktrees, integration, and cleanup](CONTRIBUTING.md) and the [development guide](docs/development/README.md).
- **Interface review.** [Open Storybook](https://storybook.rezics.dev/) or read the [catalogue guide](docs/development/storybook.md).
- **Reference code.** [Browse useful upstream implementations and pinned clone commands](docs/engineering/reference-code.md).
- **Design references.** For a topic awaiting adoption here, consult
  [rezics-next-discussion](https://github.com/rezics/rezics-next-discussion). Start with its README, then
  [ADR-0022](https://github.com/rezics/rezics-next-discussion/blob/main/docs/adr/0022-partitioned-authority-from-day-one.md)
  (partitioned authority),
  [ADR-0023](https://github.com/rezics/rezics-next-discussion/blob/main/docs/adr/0023-content-and-semantic-layers.md)
  (content and semantic layers), and engineering documents 18 and 19. That repository is written in Traditional
  Chinese. Adopted topics are rewritten in English.
- **Previous implementation.** The `legacy` branch is frozen and kept for reference only. Two tags pin it:
  - `legacy-final`: all consolidated work at the start of the rewrite.
  - `legacy-main-final`: the last `main` that passed the merge gate.

## Client entry points

- **Web and Desktop.** [Web](apps/web/README.md) owns the application pages and their stories.
  [Desktop](apps/desktop/README.md) opens those pages in Electron and owns window, deep-link, and local file operations.
- **Account.** The [Auth site](apps/auth/README.md) owns signing in and managing an account. Review those pages
  under Account in the shared Storybook.
- **REZICS Library.** [Library](apps/library/README.md) connects resources to files and tools on this device.
  [Launcher](docs/products/applications/launcher.md) manages game installations and sessions inside Library.
  The [Overlay](apps/overlay/README.md) opens its in-game panel in WebView2.
- **Local Editor.** The [Tauri host](docs/capabilities/creation/editor-source-and-desktop.md#standalone-editor) uses the shared editor
  and owns opening, saving, and recovering local files.

## Reading legacy code

```sh
git worktree add ../rezics-legacy legacy-final   # browse or run the old tree
git show legacy-final:path/to/file               # read one file
```

## License

[GNU Affero General Public License v3.0](LICENSE).
