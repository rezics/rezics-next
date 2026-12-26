# Read the product guide locally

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
The sitemap warning is expected because the reader has no public URL.

## Add a page

Put a lowercase, hyphenated `.md` file directly in one of the [product groups](src/products.ts).
Set `title` and `description` in YAML frontmatter. Starlight supplies the page heading and sidebar
entry. Add a link from the guide and use relative Markdown links such as
`[Inventory](../economy/inventory.md)` in other articles. The reader converts them to page addresses
when rendering, preserving section links and the source files.
