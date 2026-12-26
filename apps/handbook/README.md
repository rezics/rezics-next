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

### One-time setup

1. Create a [Direct Upload project](https://developers.cloudflare.com/pages/get-started/direct-upload/)
   named `rezics-docs` with production branch `dev`. Leave Git integration disconnected. With an
   authenticated Cloudflare account and the dependencies installed, run from the repository root.

   ```sh
   apps/web/node_modules/.bin/wrangler pages project create rezics-docs --production-branch dev
   ```

2. In the repository's GitHub settings, create the `handbook` environment. Restrict deployments
   to the `dev` branch. Add the environment secrets `CLOUDFLARE_ACCOUNT_ID` and
   `CLOUDFLARE_API_TOKEN`. Scope the [token](https://developers.cloudflare.com/pages/how-to/use-direct-upload-with-continuous-integration/)
   to **Cloudflare Pages → Edit** for the destination account.
3. In Cloudflare Pages, open `rezics-docs` and use [Custom domains](https://developers.cloudflare.com/pages/configuration/custom-domains/)
   to attach `docs.rezics.com`. Follow the DNS instructions for that zone. The workflow leaves
   domain settings unchanged.

### Release a revision

Once the workflow is on the default branch, open **Actions → Deploy handbook → Run workflow**.
Select `dev`. Check **Build and check the handbook without uploading to Cloudflare** for a rehearsal.
Leave it unchecked to publish the selected revision. The workflow checks the static home page,
search files and sitemap before uploading. A production run also checks the Pages production branch.

Wrangler prints the deployment URL in the run log. Open the guide, search for Inventory and
follow its link to Library. After the custom domain is active, use `https://docs.rezics.com`.
