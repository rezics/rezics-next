# Publishing the REZICS Handbook

[How REZICS works](../../docs/README.md) opens at [docs.rezics.com](https://docs.rezics.com/).
The site serves [repository development](../../docs/development/documentation.md#write-for-a-change).
The [engineering reference](../../docs/reference.md) links product decisions to code and verification.
The [product guide](../../docs/products/index.md) describes the interfaces used in those journeys.

## Tool application

Handbook is a documentation tool. During development, skip standalone Handbook checks,
builds, previews, screenshots and deployment rehearsals. Do not assign a separate verifier
or queue a later run. Use the procedures below only for an explicit request or to diagnose
a concrete publication failure. Keep the existing checks in a requested publication.

## Choose a page

- **Explain or implement a rule.** Start with [the owner guide](../../docs/development/documentation.md#documents).
  The site publishes every tracked Markdown file under `docs/`, [Contributing](../../CONTRIBUTING.md),
  engineering guides in workspaces, examples, scripts, tools, interface studies and fixture notes.
  Begin each engineering article with a single H1. It supplies the title in the directory and search.
- **Follow a journey.** Put the instructions in [products](../../docs/products/index.md).
  Set a short title and description in YAML frontmatter. Assign the page to a group in
  [the menu](src/products.ts) and link it from a relevant journey. Moving a menu entry leaves
  its public URL intact. Keep existing public paths when reorganizing a topic.
- **Explain the evidence.** Put a comparison under [research](../../docs/research/README.md).
  Its first link leads to the current owner in Git and the [topic directory](https://docs.rezics.com/engineering/research/#reports).
  Use [performance guides](../../docs/development/performance/README.md) to explain how to measure a workload.
  Keep raw work files outside Git.

Use ordinary relative links. [Document discovery](src/documents.ts) resolves articles locally and
sends code, data, line references, legal notices and agent downloads to the source revision on GitHub.
Each link needs a tracked target. Include the filename for a document or a trailing slash for a directory.
**View source on GitHub** opens the revision used to build that page.

[Starlight navigation](https://starlight.astro.build/guides/sidebar/) can group guides independently
of their directories. The [collection](src/content.config.ts) keeps studies, interface reference material
and acceptance evidence out of default search while leaving them directly readable.
[Pagefind ranking](https://pagefind.app/docs/ranking/) and [content weights](https://pagefind.app/docs/weighting/)
prioritize engineering titles and source contracts. [Result titles](https://pagefind.app/docs/metadata/)
distinguish area briefs, contracts and product guides with the same name. Clear the content cache on static
builds so links across untouched articles also use the revision being published.

## Match the applications

Use [Starlight’s CSS variables](https://starlight.astro.build/guides/css-and-tailwind/#custom-css-styles)
for the reading column, site navigation and code. [Handbook styles](src/handbook.css) map them to the
[shared theme](../../packages/ui/README.md#pages-outside-the-app). Keep Starlight’s theme selector in charge
of light, dark and automatic mode. A current article has a neutral background. Links in prose retain
their destination color. On touch screens, leave room to open a group and select the next article separately.

## Read locally

Use the repository's Bun version and Node.js 22.23.4 or later. Run these commands at the repository root.

```sh
bun install --frozen-lockfile
bun run --cwd apps/handbook dev
```

Open the address Astro prints. Edits to existing pages refresh the preview. Stage new Markdown
files and restart the server when adding or renaming a page. For browser search, generate a static
snapshot and its Pagefind index first.

```sh
bun run --cwd apps/handbook build
bun run --cwd apps/handbook preview
```

Rebuild after edits to refresh the snapshot. Output stays in the ignored `apps/handbook/dist/`
directory. The [site setting](astro.config.ts) supplies canonical links and the sitemap.

## Publish manually

[Deploy handbook](../../.github/workflows/handbook-deploy.yml) uploads only `apps/handbook/dist/`.
A push, merge or pull request never starts the workflow. The [static Worker](cloudflare.config.ts)
serves permanent redirects to article URLs and a Starlight error page with HTTP 404 for missing pages.

Open **Actions → Deploy handbook → Run workflow** and select `dev`. Check **Build and check the handbook
without uploading to Cloudflare** for a credential-free preview. Leave it unchecked to deploy. The workflow
checks product and engineering pages, the 404 page, redirects, search files and sitemap before upload.
After activation it compares the live pages, search metadata and sitemap with the built files.

For a local rehearsal, build first, then run `bun scripts/publish-static-worker.ts handbook --dry-run`
from the repository root. See [static Worker releases](../../docs/development/README.md#static-worker-releases)
for the environment, domain and rollback procedures.

After publishing, follow the module map from the home page. Search for Benchmarks, open its contract
and follow a code link to the published revision.
