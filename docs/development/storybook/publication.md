# Publish and recover Storybook

[Storybook catalogue](../storybook.md)

## Review publication cadence

Publish a buildable, committed development snapshot promptly so reviewers can use it. The publisher owns one build
and deployment at a time, returns the complete static artifact, and checks the public build revision and canonical
story index after deployment. Report the deployed revision, changed canonical links and known missing or broken
paths. A successful build alone is not a published result.

Follow [development check selection](../verification.md#check-selection-and-failures).
A published story is a review surface. Record native behavior, permissions and monetary effects
separately when qualifying the product.

## Publication transport

The GitHub workflow builds the checked-out revision directly on its runner with `--local`.
A manual build on a separate check host returns one publication archive through the ordinary check-artifact
boundary. The embedded manifest records the exact revision,
relative member paths, byte lengths and SHA-256 digests. Publication accepts at most 16,384 ordinary files and
240 MiB including a manifest of at most 4 MiB. The receiver verifies all members and the built revision before
atomically replacing the local deployment directory. Generic check-artifact file and byte limits remain unchanged.
The focused boundary regression is `apps/web/tests/storybook-archive.test.ts`; successful transport does not establish
native product acceptance or visual review.

The [Deploy Storybook workflow](../../../.github/workflows/storybook-deploy.yml) publishes on pushes to `dev`. It checks
out the triggering commit, runs publication on the GitHub runner and verifies the live commit and all six public
catalogue indexes. Publication retries the live revision read while the new Worker version propagates. Runs publish
one at a time. If several pushes arrive, a newer pending run can replace an older
one. The workflow can also be started manually on `dev` with `dry_run` to validate the build and static Worker packaging with `cf`.

The full build retains the native Storybook output, including extraction diagnostics and each catalogue's
`manifests/components.html`, in the local or CI cache under `.temp/storybook-artifacts/<identity>/site`.
[Publication](../../../apps/web/scripts/storybook-metadata.ts) prepares a separate copy for Workers Static Assets.
It drops the debuggers and diagnostic fields from component and story records, including unlisted stories.
A short warning marks incomplete snippets. Authored examples, imports, story IDs, Docs and MDX remain available.
Keep service references relative so the same catalogue works at the root, under `/ui/`, under `/library/`, under `/vault/`, under `/account/` or under `/browser/`.

### Component API ownership

- Use `meta.component` for a reusable component and `meta.subcomponents` for associated APIs. A single
  group documenting an export owns it automatically. When several groups document the same source file
  and export, add `'api-owner'` to the **meta tags** of exactly one group. For example, Subject Page / Overview
  owns SubjectPage. In REZICS Library, Installed Games owns `LauncherApp`. Mod Profiles can render it without a second owner tag.
  Differences in props, subcomponents or Controls block publication until the groups agree.
- Pages, journeys and regression examples remain discoverable by ID. Groups without an extracted component
  and helper components under a `stories/` directory publish story documentation alone. Use `api-owner` to
  identify a deliberate component API defined there, such as Calendar. Reserve `!manifest` for exclusions
  from discovery.
- Resolve API data through `components[id].docgen.$ref` when present. Several IDs can reference one API.
  Read each group's own `stories.$ref` for examples. The built-in Controls and Docs clients load their
  own group ID directly, so those service snapshots retain their native `argTypes` even when the full
  React API lives elsewhere. Local MCP uses Storybook's on-demand providers.

### Publication checks

Before replacing the output and when reusing an existing site, check every JSON reference in both manifests,
including its target within the shard. Require extracted props in every catalogue and a story record for
every manifest-tagged story in its index. Warn at 20 MiB per public file and reject files above the
[Workers Static Assets limit](https://developers.cloudflare.com/workers/platform/limits/#static-assets) of 25 MiB.
The build sets `REZICS_STORYBOOK_STATIC_BUILD=1` so the pinned core patch skips recursive file watchers during
one-shot extraction. On Linux, recursive docgen watchers can exhaust inotify while catalogues share a checkout.
The same patch uses Storybook's on-demand import and tsconfig checks there. Vite still watches for preview edits.
Restart the dev server after adding a tsconfig or files discovered only through its include patterns.

Published Web stories use the [client route split](../../../apps/web/scripts/browser-chunks.ts).
Loaders and views load with the visited route. The [preview build](../../../apps/web/.storybook/main.ts)
groups the iframe runtime, page harness and recorded HTTP handlers separately. Keep that order so
the runtime can start without importing the page harness. Keep the `iframe-` prefix on runtime chunks
so publication and preview recovery can check them. Put display fixtures alongside their stories.
The recorded handler registry imports every module in `src/kernel/fake/` when a page makes its first request.

If a stylesheet fails on a repeat visit, compare the cold and cached preview requests. A successful
stylesheet response alongside hundreds of requests with no response can indicate a burst of module
preloads. Check the selected route and its dependencies before changing cache or recovery policy.

The Web and composed UI builds give content-hashed assets a one-year immutable browser cache. The Storybook
[static headers](../../../apps/web/.storybook/public/_headers) apply only to the Vite asset and manager chunk
directories. Keep mutable output such as entry HTML, catalogue indexes and build metadata under the default
revalidation policy.

A preview can open during publication or outlive it. All six static catalogues install a recovery script
before the entry module. A missing entry, stylesheet or [lazy import](https://vite.dev/guide/build.html#load-error-handling)
starts recovery. Leave application errors to Storybook.

Check the fresh preview HTML and its entry, runtime and styles. Reuse cached bodies for these hashed URLs.
Refresh known failures with GET before reloading. A temporary 404 can carry the same immutable headers as
a successful response, and a HEAD can hit another publication. Use real HTTP caching to reproduce this.
Check up to eight assets at once and keep repairing later batches when an early file is missing.

For the same entry module, include every known failed import and preload. A replacement can reuse a
failed lazy dependency absent from its HTML. Each catalogue publishes its own list of JavaScript and CSS
filenames in `preview-assets-<artifact identity>.json`. Fetch that list only when a changed entry leaves
failures unresolved by its links. Repair the shared files and ignore retired ones. An ordinary visit
needs no inventory request.

The original module can recover immediately if the first check succeeds. After any failure or change,
require two consecutive successful checks of the same module. Schedule up to ten checks in a 30-second
window, with waits capped at four seconds. Let the last scheduled check finish and confirm a viable
candidate once more even if the window expires. Keep the story address, query and fragment. Reload
automatically at most once per minute for that address. Offer manual retry if
storage is unavailable or the problem persists. Recheck the story and user activity after network waits.
Keep running work in place and cancel a pending manual reload if the user resumes editing.

Publication and status compare the artifact identity in each live preview with `build.json` and request
the matching JavaScript entries, preloaded iframe runtimes and stylesheets. A matching commit alone can
appear while assets are still propagating. These probes verify startup resources from the caller's location. They do not
exercise individual Stories.

GitHub Actions installs dependencies from the lockfile and builds the Vault worker before caching the static
Storybook artifact by build identity and toolchain. On a clean local checkout run `rustup target add wasm32-unknown-unknown`
and `bun run --cwd packages/vault wasm` before building the full catalogue. The build includes the generated worker
in the artifact identity, checks that identity before reuse and records the triggering commit in the published
`build.json`.

Use the [static Worker release procedure](../../operations/README.md#static-worker-releases) for credentials and routing.
The [catalogue configuration](../../../apps/web/.storybook/cloudflare.config.ts) targets `rezics-storybook`.
The workflow publishes the version and verifies the existing domain.

For a manual publication, run `bun run --cwd apps/web storybook:deploy` from the selected clean snapshot. The
program builds, returns the archive, deploys and checks the live revision. Keep one publication process at a time
and retain its terminal result. Run separate interaction or visual checks when a review, a diagnosed blocker or release qualification needs them.
`bun apps/web/scripts/storybook-smoke.ts` runs the retained smoke scenarios.
