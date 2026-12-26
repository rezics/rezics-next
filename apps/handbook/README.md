# Publishing the REZICS Handbook

The [product guide](../../docs/products/index.md) opens at [docs.rezics.com](https://docs.rezics.com/).
The [engineering reference](../../docs/reference.md) connects the same journeys to product decisions,
implementation contracts and development procedures. Both readers use the Markdown in this checkout.

## Choose a page

- **Follow a journey.** Put the instructions in [products](../../docs/products/index.md).
  Set a short title and description in YAML frontmatter. Assign the page to a group in
  [the menu](src/products.ts) and link it from a relevant journey. Moving a menu entry leaves
  its public URL intact. Keep existing public paths when reorganizing a topic.
- **Explain or implement a rule.** Start with [the owner guide](../../docs/development/documentation.md#documents).
  The site includes tracked Markdown under `docs/`, [Contributing](../../CONTRIBUTING.md) and
  top-level application, service and package READMEs. Begin each engineering file with one H1.
  The reader uses it as the page title. The engineering directory lists every page by area.
- **Record an investigation.** Register it with the [research owner](../../docs/research/README.md).
  The site lists studies by decision and links to the current rule. Original reports and
  [performance measurements](../../docs/development/performance/README.md) open in the repository
  at the published revision. Keep private work files outside Git.

Use ordinary relative Markdown links including fragments. [Document discovery](src/documents.ts)
maps published targets to local pages and other source files to GitHub. Nested READMEs,
code and datasets remain next to their implementation. Use the exact path for a file and
a trailing slash for a directory. **View source on GitHub** opens the revision used to build the page.

[Starlight navigation](https://starlight.astro.build/guides/sidebar/) can group guides independently
of their directories. The [collection](src/content.config.ts) keeps proposals, past acceptance
results and capability records out of default search while leaving them directly readable.
[Pagefind ranking](https://pagefind.app/docs/ranking/) and [content weights](https://pagefind.app/docs/weighting/)
help readers find a short product guide among longer contracts. Clear the content cache on static
builds so links across untouched articles also use the revision being published.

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

After publishing, start at [Books](https://docs.rezics.com/guides/books/), follow a link to Library,
search for Benchmarks and open a source from the engineering reference.
