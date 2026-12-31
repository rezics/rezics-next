# Publishing the REZICS Handbook

[How REZICS works](../../docs/README.md) opens at [handbook.rezics.com](https://handbook.rezics.com/).
The site serves [repository development](../../docs/development/documentation.md#write-for-a-change).
The [engineering reference](../../docs/engineering/README.md) links product decisions to code and verification.
The [product map](../../docs/products/README.md) describes the interfaces used in those journeys.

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
- **Describe a product.** Add the task to its [product directory](../../docs/products/README.md).
  Use a heading or a title in YAML frontmatter. Link the visit, owner and first missing step.
  The [sidebar](src/navigation.ts) follows the directory tree. Section links in the repository
  homepage determine its order. Each README opens its folder. Put old published addresses
  in the [redirects](public/_redirects) when moving a page.
- **Show a task.** [Reader journeys](../../docs/journeys/README.md) is the directory for walkthroughs.
  [Write the steps](#write-a-journey) beside the product guides. Link to each working Storybook example.
- **Explain the evidence.** Put a comparison under [research](../../docs/research/README.md).
  Its first link leads to the current owner in Git and the [topic directory](https://handbook.rezics.com/research/#reports).
  Use [performance guides](../../docs/development/performance/README.md) to explain how to measure a workload.
  Keep raw work files outside Git.

Use ordinary relative links. [Document discovery](src/documents.ts) resolves articles locally and
sends code, data, line references, legal notices and agent downloads to the source revision on GitHub.
Each link needs a tracked target. Include the filename for a document or a trailing slash for a directory.
**View source on GitHub** opens the revision used to build that page.

For example, `docs/products/guides/books.md` opens at `/products/guides/books/`.
Module guides stay with their code and appear in [Engineering](../../docs/engineering/README.md).
The [collection](src/content.config.ts) keeps studies, interface references and detailed acceptance
evidence in their own directories. [Search titles](src/Title.astro) identify the owning section.
Clear the content cache on static builds to refresh revision links across untouched articles.

## Write a journey

Author a task once in [Reader journeys](../../docs/journeys/README.md). The [Handbook filter](src/JourneyDirectory.astro)
and [CLI](../../scripts/guide.ts) use the same [index](../../scripts/journeys/index.ts). Storybook
lists the related tasks in the toolbar of each example. Keep a separate story for a distinct
starting state. A step that depends on an earlier action needs to work inside that same story.

Follow [Find books by tags](../../docs/journeys/discovery.md#try-find-books-by-tags).
Separate these parts with a blank line.

1. Keep a unique `<a id="try-task-key"></a>` across title changes. Follow it with the task’s H2.
2. Put search terms, including local names, in `<!-- terms: alias | another alias -->`.
3. Begin with the audience in bold, a middle dot and the reader’s goal.
4. Number visible Storybook links from 1, one per line. Name the action or result.
   For guest steps, include `&globals=visitor:guest` in the [example URL](../../docs/development/storybook/preview.md#visitor).
5. Describe the expected change and return. For a [large collection](../../docs/design/README.md#research-and-capacity),
   add a quoted paragraph beginning with `**Large collections**`. Use `**Start with this large collection**`
   for the opening example.
6. End with a relative link to the decision owner, a middle dot and a relative link to evidence.

List each topic on one line under **Choose a topic**. Match the topic H1 to the link text.
Use the filename without its extension for the `?topic=` filter. Include a link to the stable task
anchor beside the relevant product decision. Keep [cross-product examples](../../docs/products/journeys.md)
at their existing address.

Try the action before recommending it. Publish a replacement story before linking to it and keep
the previous target available through the transition. Handbook publication checks the rendered
[task, guide and evidence anchors](scripts/check-journeys.ts). Storybook publication checks each
[linked example](../web/scripts/storybook-handbook.ts) against the six catalogue indexes, including
when a cached site is reused.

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
A push to `dev` that changes documentation, Handbook or its build inputs publishes automatically.
The [static Worker](cloudflare.config.ts) serves `handbook.rezics.com` on its custom domain
and matching fetch route. Missing articles return HTTP 404.

Open **Actions → Deploy handbook → Run workflow** and select `dev`. Check **Build and check the handbook
without uploading to Cloudflare** for a credential-free preview. Leave it unchecked to deploy. The workflow
checks product and engineering pages, the 404 page, redirects, search files and sitemap before upload.
After activation it compares the live pages, search metadata and sitemap with the built files.

For a local rehearsal, build first, then run `bun scripts/publish-static-worker.ts handbook --dry-run`
from the repository root. See [static Worker releases](../../docs/operations/README.md#static-worker-releases)
for the environment, domain and rollback procedures.

After publishing, follow the module map from the home page. Search for Benchmarks, open its contract
and follow a code link to the published revision.

## Keep older links working

The [redirect Worker](redirect/cloudflare.config.ts) owns `docs.rezics.com`. It sends a
[permanent redirect](redirect/public/_redirects) to the same path and query on the Handbook.
The Handbook then applies the [article redirects](public/_redirects). Keep the fetch route
for `rezics-docs` on `handbook.rezics.com/*`. A matching route on the old host would bypass
the redirect Worker.

CI publishes only the Handbook version. To change the old host, run `cf deploy public --dry-run`
and then `cf deploy public` from `apps/handbook/redirect/` with the operator profile.
Check that `https://docs.rezics.com/guides/books/?from=library` reaches the
[books guide](../../docs/products/guides/books.md) with the query intact.
When public documentation takes over the old domain, transfer its binding and retire the
redirect Worker. Keep the article redirects on the Handbook.
