# REZICS product handbook

## Read locally

The [guide](../../docs/products/index.md) is ordinary Markdown. Astro and Starlight read it directly.
Use the repository's Bun version and Node.js 22.23.4 or later. Run these commands at the repository root.

```sh
bun install --frozen-lockfile
bun run --cwd apps/handbook dev
```

Open the local address Astro prints. Edits to the Markdown refresh the preview. For a searchable
snapshot, generate the static pages and their local search index, then serve them on this computer.

```sh
bun run --cwd apps/handbook build
bun run --cwd apps/handbook preview
```

Rebuild after edits to refresh the snapshot. Output stays in the ignored `apps/handbook/dist/` directory.
The [Astro site setting](astro.config.ts) uses `https://docs.rezics.com` for canonical links and the sitemap.

## Add a page

Put a lowercase, hyphenated `.md` file directly in one of the [product groups](src/products.ts).
Set `title` and `description` in YAML frontmatter. Starlight supplies the page heading and sidebar
entry. Add a link from the guide and use relative Markdown links such as
`[Inventory](../economy/inventory.md)` in other articles. The reader converts them to page addresses
when rendering, preserving section links and the source files.

## Publish manually

[Deploy handbook](../../.github/workflows/handbook-deploy.yml) uploads only `apps/handbook/dist/`.
Its content comes from [the product guide](../../docs/products/index.md). A push, merge or pull
request never starts this workflow.

The [static Worker](cloudflare.config.ts) serves the output directory at `docs.rezics.com`. Astro generates
permanent redirects to each article's canonical URL. Missing articles use the Starlight error page and HTTP 404.
Pagefind runs in the reader's browser.

### Release a revision

Open **Actions → Deploy handbook → Run workflow** and select `dev`. Check **Build and check the handbook
without uploading to Cloudflare** to exercise the build and the CLI upload preview without credentials.
Leave it unchecked to deploy. The workflow checks the home page, 404 page, redirects, search files and sitemap
before upload. It compares the live home page, search metadata and sitemap with the built files after activation.

For a local rehearsal, build first, then run `bun scripts/publish-static-worker.ts handbook --dry-run` from
the repository root. See [static Worker releases](../../docs/development/README.md#static-worker-releases)
for the environment, domain and rollback procedures.

After a release, open [the guide](https://docs.rezics.com), search for Inventory and follow its link to Library.
