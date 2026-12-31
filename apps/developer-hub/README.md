# REZICS Developer Hub

[Open the Hub](https://rezics.dev/). Go straight to the Handbook, Storybook or GitHub.
Press **Ctrl K** or **⌘ K** to search. Paste a Storybook manager or preview URL to find a
specific example and its reader journeys. Use the arrow keys to choose a result, Enter to
open it and Back to return. Escape clears the search.

## Search sources

The Hub serves independent static assets. No application login, production API, third-party scripts
or search backend are required. It downloads the two public indexes on demand. Search text stays
in the browser. A failed index has its own retry and leaves the other site usable.

- [Handbook](../handbook/src/pages/developer-index.json.ts) publishes page titles and reader tasks
  from the [journey directory](../../docs/journeys/README.md). Write the steps and aliases there.
- [Storybook](../web/scripts/storybook-publication.ts) publishes visible examples and documentation
  from each catalogue index. Open the composed manager to keep its toolbar and related guides.

Each site serves a public JSON array at `/developer-index.json` alongside its own release.
Each [entry](../../scripts/development-sites.ts) includes a title, section, site-relative path
and optional search terms. To find a task from a terminal use `bun run guide journeys` with
search terms or a quoted story URL. The [operations guide](../../docs/operations/README.md#developer-domains)
lists current and previous domains.

## Publish

Build from the checkout root with the pinned Bun version. All build output goes into `apps/developer-hub/dist/`.

```sh
bun install --frozen-lockfile
bun apps/developer-hub/build.ts
bun scripts/publish-static-worker.ts hub --dry-run
```

The [GitHub workflow](../../.github/workflows/developer-hub.yml) builds on changes to the Hub.
The [operator](../../docs/operations/README.md#static-worker-releases) can publish from
`apps/developer-hub/` with `cf deploy dist --dry-run` followed by `cf deploy dist`.
Use an operator profile only for manual publication.

To enable version-only CI releases, configure the `developer-hub` environment for `dev`, with
its own account ID and an Individual Workers Editor token for `rezics-developer-hub`.
Use **Run workflow** with **Publish** selected. After verifying the deployment, set the repository
variable `DEVELOPER_HUB_AUTO_PUBLISH` to `true` to publish future changes on push.
Both search indexes update independently on their sites' releases.

Check the home page, a pasted link with multiple journeys, the second page of a broad search
and a missing path. Compare `index.html`, the script, stylesheet, logo and font with the build.
Use the [version rollback procedure](../../docs/operations/README.md#static-worker-releases)
for this Worker alone.
