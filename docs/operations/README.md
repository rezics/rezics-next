# Operations and releases

Use [product scope](../products/scope.md) for release promises. Check the installed revision and
environment before acting. A deployment can succeed while a product remains closed.

| Operation | Start here |
| --- | --- |
| Qualify a pinned candidate or an independent product | [Release qualification](release.md) |
| Inspect, stage, deploy or roll back hosted products | [Release tools](../../tools/release/README.md) |
| Publish desktop clients, Browser, Vault or updates | [Application releases](../../tools/release/applications.md) |
| Publish developer tools | [Developer Hub](../../apps/developer-hub/README.md) · [Handbook](../../apps/handbook/README.md) · [Storybook](../development/storybook/publication.md) |
| Restore data and replay erasures before returning traffic | [Database recovery](database-restore.md) |
| Prepare a development stack | [Local services](../development/local-stack.md) |

## Static Worker releases

Pin the Cloudflare CLI (`cf`) once in the [root devDependencies](../../package.json). Run
`bun install --frozen-lockfile` at the repository root. Filtered installs for deployment must include
`--filter rezics`. All sites run the root CLI with Node.js from their own project directories.
Use [Cloudflare profiles](https://developers.cloudflare.com/cf/get-started/) for interactive work.
Keep development credentials in the primary checkout's private vault. Store production credentials
outside Git on the operator host. Select the token issuer only for provisioning. Check the active
identity with `cf auth whoami` and verify the token's grant on the selected Worker.

| GitHub environment | Worker | Project directory | Built assets relative to project | Publication |
| --- | --- | --- | --- | --- |
| `developer-hub` | `rezics-developer-hub` | [apps/developer-hub](../../apps/developer-hub/cloudflare.config.ts) | `dist` | [Hub publication](../../apps/developer-hub/README.md#publish) |
| `handbook` | `rezics-docs` | [apps/handbook](../../apps/handbook/cloudflare.config.ts) | `dist` | [Push to dev or manual](../../apps/handbook/README.md#publish-manually) |
| `storybook` | `rezics-storybook` | [apps/web/.storybook](../../apps/web/.storybook/cloudflare.config.ts) | `../storybook-static` | [Push to dev or manual](../development/storybook/publication.md#publication-transport) |

Create each Worker once with an operator credential. Review the domain and the account first. Run
`cf deploy <assets> --dry-run` and then `cf deploy <assets>` in the project directory for initial setup or
an intentional routing change. Creating a Worker requires Workers Admin. Changing a custom domain also
requires Workers Routes Write for its zone. Check for conflicting records and retain the existing target
until the new deployment serves the intended site.

Restrict each GitHub environment to the `dev` branch. Store `CLOUDFLARE_ACCOUNT_ID` and a separate
`CLOUDFLARE_WORKER_TOKEN` in that environment. Grant [Individual Workers Editor](https://developers.cloudflare.com/workers/authorization/workers/)
on exactly the selected Worker. If the issuer's permission catalogue marks that role unavailable, use
**Account API tokens → Start from scratch → Specified Workers** in the dashboard. Verify the Worker
and Editor role before saving. Keep DNS, route management and token issuance outside CI.

The [publisher](../../scripts/publish-static-worker.ts) uploads the built directory with
`cf workers versions create` and activates the returned ID with `cf workers deployments create`.
It leaves triggers and domains in place. If the CLI ends a version upload with its `fetch failed`
command error and reports no version ID, the publisher retries the same directory and revision once.
A lost response can leave an inactive version. Activation uses only the ID returned by the successful
upload. The publisher never retries activation, rejected uploads, or dry runs.

For rollback, use `cf workers deployments list --worker <name>`
to find the last known good version. Set `WORKER` to the Worker name and replace `<version-id>`. Review the following request with `--dry-run` before applying it.
Verify the live site using its publication procedure afterwards.

```sh
cf workers deployments create --worker "$WORKER" --strategy percentage --versions '[{"version_id":"<version-id>","percentage":100}]' --dry-run
```

## Developer domains

Keep public developer tools on the following origins. Use the [origin registry](../../scripts/development-sites.ts)
in code. Product sites and private operator services keep their own addresses.

| Public origin | Serves | Compatibility |
| --- | --- | --- |
| [rezics.dev](https://rezics.dev/) | Developer Hub | Direct links and local search |
| [handbook.rezics.dev](https://handbook.rezics.dev/) | Handbook, engineering reference and reader journeys | `handbook.rezics.com` and `docs.rezics.com` redirect to the same path and query |
| [storybook.rezics.dev](https://storybook.rezics.dev/) | Six Storybook catalogues | `storybook.rezics.com` redirects with story IDs, visitor settings and catalogue paths intact |
| [storybook-media.rezics.dev](https://storybook-media.rezics.dev/art/observatory.jpg) | Public fixtures from the `rezics-storybook-media` R2 bucket | Keep `storybook-media.rezics.com` on the same bucket for cached examples |

The Handbook and Storybook Workers keep their old custom domains as origins for the matching fetch
routes. Routes take precedence. The [Handbook redirect](../../apps/handbook/redirect/cloudflare.config.ts)
also serves the temporary `docs.rezics.com` binding. Remove only that binding when public product
documentation takes over. The [Storybook redirect](../../apps/handbook/redirect/storybook/cloudflare.config.ts)
is independent. Publish each redirect from its own directory with `cf deploy public --dry-run`,
then `cf deploy public`. Keep those operator releases outside the site workflows.

To move a host, attach its new custom domain first. Use `cf deploy <assets> --dry-run` to prepare the
output, then `cf workers triggers deploy --prebuilt --dry-run` and `cf workers triggers deploy --prebuilt`
to change only the bindings. Remove a former matching route from the origin before assigning the
redirect. Try a 307 while checking the first response, final URL and destination. Promote to 308
after checking an article fragment, a filtered manager URL and a child index. A browser keeps
the fragment across a redirect whose destination has none. Keep the article redirects in Handbook.

For rollback remove the corresponding redirect route, leaving its custom domain on the origin.
If browsers have cached a 308, keep the new origin serving a known good version. Avoid a redirect
back to the old host. Check image bytes and cross-origin GET responses on both media hosts.
