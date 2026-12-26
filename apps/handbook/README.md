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

Run [Build handbook](../../.github/workflows/handbook-build.yml) on `dev` to prepare and validate
`apps/handbook/dist/` without deployment credentials. Locally, build first and run
`bun scripts/publish-static-worker.ts handbook --dry-run` at the repository root.

Hand the successful build's run ID and reviewed revision to [ops](https://github.com/rezics/ops/blob/main/docs/deployment.md).
The [static Worker](cloudflare.config.ts) serves the site, including permanent redirects,
the custom 404 page and the browser search index. After activation open [the guide](https://docs.rezics.com),
search for Inventory and follow its link to Library.
