# Local development stack

With Bun and Docker installed, run these commands from a fresh checkout:

```sh
bun install --frozen-lockfile
export PATH="$PWD/node_modules/.bin:$PATH"
task dev
```

Frozen dependency installation supplies the pinned Go Task CLI as `node_modules/.bin/task`. A global `go-task`
installation also works. The integrated startup runner supplies this PATH and a migrated compiler database for
mounted Auth composition tests. Its native/browser acceptance clears the compiler URL before the fresh checkout
runs `dev:infra`, so the generated Kernel `.env` remains the native stack's database input.

`dev:infra` starts persistent PostgreSQL and OpenSearch, migrates Kernel and a separate `rezics_auth` database,
creates development keys, configures the Web worker, supplies Content's exact source-host list to Kernel's API, and
configures the shared content worker's storage. It can be repeated. Identical generated configuration is not rewritten, so repeating setup
while app servers run does not trigger configuration reloads. An interrupted setup can be repeated too.
`dev` also runs setup, then starts these processes together; Ctrl-C ends the processes it launched and leaves
infrastructure running. A child startup failure ends the other children.
The dev-stack check prefers `go-task` or `task` on `PATH`, then the repository binary under `node_modules/.bin`.
When none of those exist it runs the Taskfile's Bun commands, so check hosts without Go Task still exercise the stack.

Decision: Auth owns the dev-stack journey's Playwright dev dependency at the repository's pinned version;
the test imports `playwright` and `playwright/test` directly from Auth instead of resolving through Web's manifest.

| Service                      | Loopback address       |
| ---------------------------- | ---------------------- |
| Web                          | http://127.0.0.1:3000  |
| Auth pages and public issuer | http://127.0.0.1:4200  |
| Native Auth behind the pages | http://127.0.0.1:3100  |
| Kernel API                   | http://127.0.0.1:4100  |
| Kernel background worker     | No HTTP listener       |
| PostgreSQL                   | 127.0.0.1:54329        |
| OpenSearch                   | http://127.0.0.1:59200 |

## Connect a local Launcher

Use `REZICS_DEV_LAUNCHER=1 task dev` to register the public Launcher client with the local issuer.
In a second terminal, start the desktop against that same stack.

```sh
REZICS_AUTH_URL=http://127.0.0.1:4200 REZICS_CATALOG_URL=http://127.0.0.1:4100 bun run --cwd apps/launcher dev
```

Choose **Device access** from the development mock. A human account needs its own direct Global
`gate:device_authorization` grant. Add `gate:application_data` for profiles and settings and
`gate:private_files` for private saves, plus the ordinary permissions for the selected actions.
Registration creates no grantor and grants no account access. The native verification fixture keeps
its separate setup. See [device authorization](../accounts.md#launcher-device-authorization).

## Development modes

`task dev` starts the direct stack. `task dev:aspire` starts the application processes through
Aspire AppHost. Managed mode also requires Node.js and npm and downloads its pinned Aspire tooling
on first use. Use one mode at a time because they share the same application ports.

The managed dashboard is at `http://127.0.0.1:18891`. Get its sign-in URL with
`task --silent dev:aspire:login`. **Resources** shows Web, Auth pages, Kernel, and Native Auth with
its owned Kernel worker. AppHost can restart these processes individually. Native Auth and the worker
share a resource because the host owns the worker's private IPC binding. PostgreSQL and OpenSearch
are listed with their existing endpoints. The `dev:infra` task owns those containers and their storage.
The Web health check renders `/en` once at startup and after observed downtime. Recurring probes use
`/_local/health`. Kernel probes use its reserved `/health` lane.
The managed Kernel uses the SQL analysis inventory prepared for its process. Restart the Kernel resource
to prepare and load a fresh inventory after a source change.

Ctrl-C or `task dev:aspire:stop` stops the managed application processes. It leaves database,
index, media, and development identity data in their existing storage. AppHost dashboard runs are
stored under `.temp/local-stack/aspire/managed-runs/` for later inspection through the run selector.
Aspire retains up to ten unpinned runs. Pin a run to keep it beyond that limit.
`task dev:reset` resets development data.

## Local request traces

Use `task dev:telemetry` to run the same stack with a standalone Aspire Dashboard at
`http://127.0.0.1:18888`. Get the private browser sign-in URL with
`task --silent dev:telemetry:login`. The dashboard and its authenticated OTLP/HTTP receiver both
bind to loopback. The local credentials are stored under `.temp/local-stack/aspire/`.

Under **Traces**, select the `rezics-kernel` service. Each request shows its HTTP duration and child
spans for PostgreSQL queries and OpenSearch requests. On `POST /v1/subjects:search`, the
`rezics.search.mode` attribute distinguishes book catalogue reads from mixed Discovery.
**Structured logs** contains one completion record per request with the status, duration,
and trace correlation. Request payloads, SQL text and parameters, headers, and URLs with query
strings are excluded from the exported data.

The managed Dashboard collects the same Kernel traces and request logs. In standalone mode, stopping
the dev processes leaves the Dashboard running for inspection across app restarts.
`task dev:telemetry:stop` stops its container. Aspire resumes telemetry from the named Docker
volume on the next start. A Dashboard already running with the earlier temporary storage settings
requires a telemetry export before its first stop or replacement.

OpenSearch uses the pinned image in `services/kernel/db/search/opensearch/Dockerfile`, including `analysis-icu`.
The `cjk_bigram_v2` analyzer requires ICU normalization and Traditional/Simplified Chinese and kana transforms;
the upstream image alone does not supply them. Inspect the configured node's `/_cat/plugins?format=json`, then run
`bun run --cwd services/kernel check test/search/index-definition.test.ts` for native analyzer regressions.
That isolated check does not establish publication or page acceptance on the development stack.

When reusing retained services, their owning checkout's Kernel configuration selects the actual node. Preserve its
OpenSearch volume and native generations; an unrelated test node with ICU does not establish readiness there.
Workers whose setup refuses local container startup hand the exact error to the stack owner for recovery.

Open Web and choose Sign in. Auth offers password sign-in, passkeys and sign-up. Sign-up works without an email
provider or Cloudflare account. The development widget completes locally; it and its verifier exist only in the
explicit local host. Use `127.0.0.1` throughout, including callbacks. Cookies are host-bound. The API token audience
remains `https://api.rezics.test`; it is an identifier, not an external network dependency. Dependency installation,
the first Docker image download and dataset downloads still need network access.

When `WEBSITE_CONFIGURATION_FILE` selects a deployment's public registration artifact, local Auth registration,
generated Web bindings and Web launch use its exact scopes. Setup never rewrites that artifact. Without it, scopes
come from the mounted Kernel action catalogue. Relative artifact paths resolve from the repository root before Web
starts in its workspace. After changing registration scopes, sign in again for new consent;
changing origins or restarting the stack does not renew existing session authority.

## Persona and import permissions

```sh
task dev:persona
task dev

# In another terminal, after the stack is ready:
task seed:dev
```

The one persona task provisions `developer@rezics.test`, prints its generated password and account ID, installs its
importer credential through native credential authorization and writes `.temp/local-stack/seed.env` for `seed:dev`.
Native Auth startup also provisions this persona, so first-run public reads work without a separate manual bootstrap.
`seed:dev` repeats `dev:persona` before invoking the existing dump/seed producer, reloading the private `seed.env`
even on its first invocation. Keep `task dev` running and wait for normal readiness before seeding. Repeating either
task reuses the developer, account key and ordinary exposure command keys; the native local bootstrap receipt does not
restore a grant that an operator later revokes.
The persona owns the development platform governance role, including `gate:any`, Access grant authority and the
cross-media importer's subject, statement, source-statistic, source-fence and media-import permissions. The importer
client requests only its import scopes. The separate `rezics-dev-showcase` first-party client publishes a discussion
in the Global place and uses the edition, Commerce, Collection and personal Library scopes. Local account
provisioning grants no production authority. The same person can sign into Web using the printed password. Local database setup supplies a finite
100,000-command/minute write budget for new and member accounts through the ordinary deployment override, so
a fresh persona can submit the bounded dataset batches. Explicit existing overrides are preserved; all other rate
families, authorization and operator checks retain their normal policy.

`seed:dev` first finishes the existing finite import and publication. Its local showcase stage binds the selected
VNDB `v2002` work from the returned native read identities, publishes one original `CC-BY-4.0` Global discussion
with the work as its primary Subject, and confirms the exact discussion anonymously. The
same thread supplies the exact authored source for native Content edition creation and separate publication. The
Commerce step reads the current money schema and uses its minimum configured sale amount in an ordinary offer create;
Content or the seed does not infer eligibility. The native creator edition and offer lists must both return the exact
source binding before the outcome is complete.

The local thread, edition and offer commands reuse the `showcase.sqlite` action journal, fixed command keys,
original client and credential identities. Unknown delivery retries the frozen request; refusals and unavailable
readback are recorded separately and stop the dependent steps. A successful result adds `developmentShowcase` to
`.temp/cross-media-seed/result.json`, including actual work, place, thread, post, edition and offer IDs without
credentials. Repeating `seed:dev` resumes the same native commands. `task dev:reset` retires the complete active seed
directory first, so the new database imports and binds fresh native identities.

The separate local showcase client binds the Global discussion, authored edition and eligible offer to the exact
selected VNDB `v2002` native Subject identity.

Decision: local persona setup opens mounted anonymous GET exposure groups plus the explicit M1 `search` (path 9,
mixed Search), `search_advanced` (path 10, filters and POST `/v1/subjects:facets`), and `personal_library` for the
protected VN source-statistic writer (path 2) and personal Library (path 20), through ordinary platform
commands; `seed:dev` composes that same setup. Future additions must name a concrete M1 path here and in the bounded
list in `services/auth/scripts/dev-stack.ts`; anonymous POST routes are not scanned for openings.
Production configuration and unlisted private/write gates retain their defaults.
A public exposure opening admits that group, while ordinary route and resource permissions still apply. Kernel and
both app servers bind loopback. Do not expose this development database or host to a network.
If an opening fails, setup reports the group and native error, exits unsuccessfully and tells you which task to rerun
after resolving it. Seed does not continue after a failed persona step.

### Upload the development persona's private VNDB list

Decision: `REZICS_DEV_VNDB_EXPORT` names the persona's actual private VNDB version 1.0 export; missing input stays
unavailable and prevents a complete showcase report. The seed does not synthesize personal activity from catalogue
records. Supply an owner-only regular UTF-8 file under `.temp/` before running `task seed:dev`; the native preview
owns XML/version admission. The separate showcase client uses `library_entry:update` and own-account authority. The local
personal-list seed requires the operator to open `library_portability` explicitly.

The mounted wrapper uses the generated authenticated Kernel client and the common `showcase.sqlite` upload journal.
It seals the original persona, client, credential identity, destination, XML and idempotency key before sending.
Unknown delivery reuses that exact intent after reopen. A changed identity cannot resend the private export;
permanent refusals stay terminal. Successful replay still visits native authorization and must return the original
upload UUID and row count. The response is journalled before disclosure. Only those actual response fields enter
`developmentShowcase.personalList`; no export bytes or local export path enter the result or diagnostics. The seed
directory is mode 0700 and the showcase journal and combined result are mode 0600.

- Touches: one private export and one preview action plus its response in the existing journal; no review/apply,
  status, Progress, vote or Library activity is inferred from an upload acknowledgement.
- Bound: 2 MiB source input, the existing 2 MiB serialized request ceiling, one application preview call per run,
  at most three HTTP attempts within 30 seconds, and the existing 1 MiB response cap; at most 5,000 reported rows.
- Growth check: `services/importer/tests/showcase-personal-list.test.ts` covers exact process reopen, changed
  custody, response identity, terminal refusal and private file admission; `services/importer/test/cross-media-local-seed.test.ts`
  verifies the mounted authenticated request, actual response handoff, permissions and absence of private export
  data from the combined result. Native private-list lifecycle and browser acceptance remain integration-owned.

### Compose the development persona Collections

Decision: persona fixtures use native curated occurrence order and released Type presentation; grid is a client
layout, and mixed presentation stays `null`. Selection order is not an absolute catalogue rank or a personal state.
The ranked fixture contains the exact selected VNDB roots, grid contains the selected Bangumi roots, and mixed
contains both in that order. A homogeneous fixture selects its actual current Type; heterogeneous roots stay mixed.

The existing development wrapper calls this component inside the cross-media CLI's open `ShowcaseJournal` lifetime,
after source publication. Its native outcomes are retained in the existing result file and the wrapper report. Each exact source-key/native
UUID pair is reread anonymously, including its provider identifier and Type; matching titles never join identities.
The report preserves the supplied work-link handoffs. Collections are owned by the development persona through
ordinary Collection commands, with the separate showcase client credential using `subject:read` and Collection create/read/update
scopes. Ordinary importer scopes and platform grants retain their existing contracts.

Prepared action bodies, keys and acknowledged UUIDs live in the common showcase journal. A lost response retains
the original operation for exact replay; a permanent refusal stays terminal. Creator and anonymous reads verify
current owner, kind, occurrence IDs, Subject IDs and order. Missing or changed current membership is incomplete and
does not create replacement identities. A missing source never truncates a retained Collection.

The wrapper retains Content's delivered `seedDevelopmentContentEdition` and Commerce's delivered offer helper.
Collections report only their current native outcomes; the wrapper combines them with the actual published edition
and eligible offer readback. Completion requires all three current Collections as well as the producer outcomes.
Decision: Collection scopes belong to the separate showcase client; the importer client keeps its existing scopes.

- Touches: three native curated Collections, ten ordered occurrences for the five selected roots, and their common
  showcase actions; each action stores one acknowledged UUID beside its sealed body/key.
- Bound: five source reads, at most thirteen create/member operations and twelve creator/public readbacks: thirty
  application HTTP calls on first completion and seventeen on exact rerun. The existing transport allows at most
  three sends per call within a 30-second deadline, 4 KiB request and 256 KiB response. Local journal work uses indexed
  action-key lookups; SQLite counts are not PostgreSQL work measurements.
- Growth check: `scripts/datasets/development-showcase-seed.test.ts` pins exact reopen, unknown delivery, permanent
  refusal and unavailable current reads; `services/kernel/test/imports/showcase-persona.test.ts` binds the component to
  source publication and native Collection commands. Collection presentation/growth and Content publication remain
  separate producer acceptance; combined persona, offer, doctor and served-page acceptance remain with integration.

## Imported covers and Character images

`dev:infra` trusts the exact Bangumi media host `lain.bgm.tv` for selected cover and Character image imports. It adds
that host to an explicit `CONTENT_SOURCE_HOSTS` list without removing the operator's entries. When no complete R2
storage group is configured, it selects the development-only file store at
`.temp/local-stack/content-media` and sets `NODE_ENV=development` for Kernel. The API reads the same source list as
the shared content worker; that worker writes originals and normalized variants through the existing `MediaStorage`
port. Each object is limited to 20 MiB and keys remain under the fixed local root. Re-running setup and restarting
Kernel preserve the reservations and stored bytes. A complete R2 group remains selected unchanged; a partial R2
group fails with the name of its first missing variable.

Decision: local development uses the existing media port with a fixed 20 MiB-per-object file store and the exact
Bangumi media host `lain.bgm.tv`; R2 remains the only production storage configuration.

The site uses the same original and derivative files through a private loopback object transport on the native
host. Setup writes its purpose-bound credential and origin into the ignored Web bindings. With both
`LOCAL_MEDIA_ORIGIN` and `LOCAL_MEDIA_TOKEN` present, Worker configuration binds the origin and secret instead
of the development R2 bucket so the site and native worker share the same objects. The existing site
reservation, uploader-bound upload, completion and current download handlers remain the only browser media
transport; their Auth/Access decisions run before object access. The object endpoint accepts at most 20 MiB per
original, confines keys to the native media layout and exposes neither its credential nor storage URLs to pages.
Upload cleanup deletes the failed original only, preserving any independently produced derivatives.

Decision: local media serving adapts the existing site object port to the native file store; it adds no upload
writer, public object URL or production endpoint. Focused transport acceptance covers unauthorized access,
invalid keys, oversized external bytes, range reads, producer readback and exact original cleanup.
Native mounted-scope composition acceptance runs in the Kernel check host, which supplies its migrated SQL
analysis database; pure local binding acceptance stays in the Auth script suite.

Decision: local media acceptance starts the supported `setup`/`start` composition against its owning check's
isolated database and search node, with separate loopback application ports, before testing site media admission.

## Keys and reset

Generated Auth signing, website, importer, and staging keys and the persona password live under
`.temp/local-stack/` with private file permissions. Kernel `.env` retains separate session, receipt, write-rate, route and rating
keys across restarts, and supplies the local Auth issuer, audience and JWKS URL to both API and worker. Native Auth and the worker share Kernel's purpose-separated reference seal ring.
For durable Realm membership, the owned Kernel worker reads current initiator consent through its inherited
Auth channel. Native Auth resolves the exact account and client through its current-consent reader at each
publication attempt. A missing or unavailable consent still refuses the person-attributed step.

`apps/web/.dev.vars` contains the local website client key and loopback bindings. All generated files are ignored.
Generated bindings use literal dotenv quoting so the website JWK remains valid JSON.
Local setup also supplies a 10-second pool connection allowance for parallel cold startup on busy hosts, preserving
explicit overrides. Native request deadlines and authorization remain unchanged.
An authorized persona password rotation may retain its original registration input as `bootstrapPassword` in the
private key file; sign-in uses the current password. Database reset drops that obsolete bootstrap input before
registering the current password on the fresh database.
Local setup owns `apps/web/.dev.vars`; keep deployment secrets in deployment configuration. Production entrypoints
never import the development host or create these grants.

The consolidated Kernel and Auth baselines require empty databases. If your local stack still has
the earlier migration history, preserve any development data you need and stop `task dev` before
rebuilding the disposable stack. For a fresh installation, start `task dev` directly.

To rebuild an existing disposable stack, run

```sh
task dev:reset
```

This explicitly deletes the configured local PostgreSQL container and volume, including both development databases,
then migrates fresh databases. When the fixed local media root is selected, it also removes only
`.temp/local-stack/content-media`; it never deletes an R2 bucket or other files under `.temp/local-stack`. It keeps
generated keys and the OpenSearch volume, and allocates a fresh local search
namespace so generations in the deleted database cannot collide with retained indices. Ordinary setup preserves that
namespace. It retires the active local importer journals under
`.temp/local-stack/seed-archives/`, preserving their contents while the next seed starts without old native UUIDs. Re-run `task dev`; the persona and
public-read openings are rebuilt. This command is destructive: use it only for your own development stack, never a
shared database. It never prunes Docker. Normal `dev:infra` never resets data automatically.

Individual commands are `dev:web`, `dev:auth` (pages), `dev:auth:host`, `dev:kernel` and `dev:worker`. Complete sign-in
needs the full stack. PostgreSQL and search ports can be changed with `KERNEL_DATABASE_PORT` and `KERNEL_SEARCH_PORT`;
container and volume names can be isolated with `KERNEL_DATABASE_CONTAINER`, `KERNEL_DATABASE_VOLUME`,
`KERNEL_SEARCH_CONTAINER` and `KERNEL_SEARCH_VOLUME`. App and issuer ports above are fixed for local callbacks.

## Walk stacks

A walk-and-repair task runs the product on a seeded stack as each persona and repairs what it finds. Its worker starts
one bounded stack with `walk` below when its brief lists `acceptance.requires` with `native` or `browser`; the control
plane passes that list to the worker as `GOAL_ACCEPTANCE_REQUIRES`. Every other worker is still refused local stack
containers, and its checks keep the remote placement in [scripts/README.md](../../scripts/README.md#check-hosts).

```sh
bun services/auth/scripts/dev-stack.ts walk -- <command...>
```

`walk` runs in this order:

1. Waits for a walk slot. At most `REZICS_WALK_STACKS` stacks (default 6; an integer from 1 to 1000) run on the host
   at once, counted across worktrees in `/tmp/rezics-walk-stacks`. A further start waits in arrival
   order and prints its position, `walk <task> waiting (<held>/<limit> held, <n> ahead)`. It is never refused.
2. Names the stack's containers and volumes `rezics-walk-<task>-<slot>-database` and
   `rezics-walk-<task>-<slot>-search`, and gives it its slot's loopback ports: `20000 + 10 × slot` plus 0 for Web, 1
   for the Auth pages, 2 for native Auth, 3 for Kernel, 4 for PostgreSQL and 5 for search. A stuck container from an
   earlier slot cannot occupy a later slot's names.
   Admission skips slots whose ports still have listeners, including containers surviving an interrupted launcher.
   Those listeners remain untouched; when all slots are occupied, the launch keeps its queue position.
3. Runs `db up`, `search up` and `setup`, retires the previous seed journal for this fresh database, then starts native
   Auth, Kernel, then the worker so the bundled release exists before discovery. Kernel verifies issuer-origin JWKS
   and fetches that exact public document from native Auth. Full-effect walks start Auth pages before Kernel so
   issuer-origin JWKS is available during seed; Web waits until the journey seeds. An admitted stack runs Kernel
   without `--watch`.
   PostgreSQL defaults to a 768 MiB container cap. An admitted capacity walk can set `KERNEL_DATABASE_MEMORY` to a
   larger limit in MiB, such as `1536m`, within its host reservation. Record the limit alongside the results.
   A Search-backed capacity walk with an 8 GiB reservation can set `REZICS_WALK_SEARCH_CAPACITY=1` to use a 512 MiB
   OpenSearch heap and a 1,280 MiB container cap. The ordinary Walk uses 128 MiB heap and the import catalogue uses
   160 MiB heap, both within 768 MiB containers. The import catalogue keeps its own settings if both flags are set.
   Before database setup, the isolated `--import-catalogue` walk sets its fixture routing key. Native creation
   places the reviewed Bangumi `person:1916` and VNDB `s224` claims and Subject births in partition 692.
   Seed reopen uses the same database and key. Walk teardown restores the previous Kernel environment.
   Set `REZICS_WALK_TRACE_LINKS=1` on an isolated `--import-catalogue` walk to record bounded Semantic relay
   scans, grants and projection phases. Marked source-scheme reads also sample foreign checkpoint progress
   and outbox event metadata. If the walk command fails, the runner saves the trace from the private stack log
   to `.temp/imports-walk/links-relay-trace.log`.
   The default lightweight Account mode (`REZICS_WALK_DEFER_FRONTENDS=1`) omits OpenSearch and a
   second Kernel process, serves Kernel HTTP from the Auth host, and waits for native JWKS and Kernel health instead;
   the child starts issuer then Web when it needs mounted pages. Full-effect walks such as Content set
   `REZICS_WALK_DEFER_FRONTENDS=0` explicitly so the real worker and Search can finish bootstrap and seed effects.
   Only the lightweight walk uses a three-connection worker pool. Search-backed walks use the ordinary worker pool
   because DBOS holds its listener and background-job connections while generation publication holds a session lock
   and reads an independent owner snapshot. Slot identities remain scoped in either mode. The full-effect walk
   waits for native JWKS and Kernel `/v1/definitions` HTTP 200 with the active digest, for at most twenty minutes.
   Readiness first checks that the port
   accepts TCP, then fetches with
   the remaining window so a short abort cannot strand a compile; a hard request budget
   also bounds a listener that never writes. `db up` and `search up` retry once; a failed database bring-up first
   retires this task's containers. The walk `start` process stays up until SIGTERM or SIGINT and restarts a child that
   exits, so a native host registration timeout or worker database blip does not tear down the stack. Teardown SIGKILLs
   a stack process that ignores SIGTERM, then docker-kills and `docker rm -f -v` this task's containers with a bounded
   wait. Its output goes to `.temp/walk/<task>/stack.log` with the owner process identity.
4. Runs `<command>` in the caller's directory with the stack's names, ports and origins. For a seeded walk
   the host has already provisioned the developer and reset the seed journals for the new database.
   [Seeded journey walks](#seeded-journey-walks) use the host's private `seed.env`.
   Ratings/reviews journeys run from `apps/web` so root Bun preloads cannot redirect them.
5. Stops the processes, removes the stack's containers and volumes, and releases the slot when the command ends or the
   attempt receives SIGHUP, SIGINT or SIGTERM. A stack left by a killed attempt is removed when the same task next
   starts.

A walk stack is admitted only while the slot lock its launch holds is held: the environment names the slot, but the
name alone does not admit a container. Walk stacks do not change check placement; the worker's checks still run on
hosts a and b.

### Check-host command and output recovery

The check-host supervisor stores the command's root exit in `.command-result` before it reaps detached descendants.
After the root exits, it allows 250 ms for natural cleanup, sends TERM and then KILL, and stops waiting after eight
seconds. The same bound applies when a timeout or signal prevents the root child from exiting. `exit-status` is
published only when the owned tree is gone. If cleanup remains incomplete, the host retains any root result and
`.owned-cleanup-incomplete.json` but leaves `exit-status` absent, so admission continues to count the active cgroup and
stale-run cleanup keeps its evidence. Reconnect reports `CLEANING` while the root `.command-result`, lifetime receipt or
incomplete-cleanup evidence exists without `exit-status`; it exposes the root code only after the terminal file appears.
The run-lifetime receipt is written before process cleanup starts so a disconnected caller retains the deadline cause
without mistaking the root command's exit for a terminal result.

Compiler and Kernel database volumes carry the exact create nonce and physical check-run label. The host reconciles
containers and volumes separately in three bounded attempts; a removal timeout is followed by a fresh listing, and
failed Docker listings retain their stderr as unsettled cleanup evidence. Run-labeled volumes remain recoverable if
the container removal completed first. Unsettled cleanup retains the root code in `.owned-resources-incomplete.json`,
leaves `exit-status` absent and keeps reconnect at `CLEANING`. A removal request error is reported even when a later
listing proves the resource settled.

Before each mapper workspace, the compiler gate rechecks readiness inside the owned container and at its host-facing
PostgreSQL endpoint. A failed compiler result is followed by one readiness probe that retains the first failure and
exact container identity; if the database is unavailable, later mapper workspaces do not run. The compiler exit stays
the primary result when cleanup or the readiness diagnostic also fails.

Auth's private Reylo view covers its own SQL and the shared Kernel SQL source set imported by Auth. It reuses a
compatible Kernel snapshot under the same migrated database schema and toolchain identity, then remains alive with
that database until the Auth checker exits. SQL preparation and type checking are reported as separate command phases.

The declared return files remain in the physical run directory until the controller copies them. A return-copy
transport interruption gets one retry against that same host and run before directory cleanup. The retry does not
rerun the command or switch to another run. If both transfers fail, both transfer codes and bounded diagnostics are
retained with the native exit and any recorded lifetime cause.

Local Web bindings advertise the four installed Auth management review pages (rename, membership, transfer and
organization deletion). An explicit `AUTH_MANAGEMENT_PAGE_ROUTES` deployment value is preserved. These links
select review; native current authority and explicit confirmation still own every command.

Decision: walk stacks are a bounded, queued replacement for the local-container refusal, granted only to workers whose
brief lists native or browser acceptance. Local stack-lease and walk-admission tests set `KERNEL_CHECK_REMOTE` to a
missing hosts file before spawn so they exercise the local lease rather than falling back to shared check hosts.
Decision: the walk creator makes `/tmp/rezics-walk-stacks` mode `01777`; [privileged host provisioning](../../scripts/provision-check-host.sh)
repairs existing directories and records. All worktrees and supported host identities keep one FIFO: `queue.lock`, the in-place
`sequence`, and slot lock inodes stay in the sticky directory with mode `0666` files, while removable tickets live in
its mode `0777` `tickets` child. Provisioning migrates idle legacy tickets without replacing their inodes; active
legacy wait tickets make provisioning stop before migration. If creator-side
repair cannot change ownership-controlled modes, its filesystem error is preserved and provisioning must succeed
before admission can recover.
Admission skips slots whose application or infrastructure ports are already listening, including containers left by
another interrupted task after its lease was released. It leaves those processes and containers running and queues
when no slot has free ports; port collisions do not authorize stopping another task's stack. A slot is usable only
when this process can bind its loopback ports, so Docker's later bind cannot discover an allocation `ss` missed.
Isolated-stack compiler and Kernel databases attach with `container:<id>` and an independent TCP-to-Unix forwarder;
walk stacks keep published loopback ports. Management walk setup idle-in-transaction is received through that database
lifetime; Content retains launcher, stack and cleanup. Original walks remain open.
Walk stacks do not inherit check-host cgroup placement; the worktree docker wrapper keeps worker attempt labels and
omits `--cgroup-parent` when `REZICS_WALK_STACK_SLOT` is set, so OpenSearch and database run on the host's ordinary
container slice. Worker checks still run on hosts a and b.
Decision: walk readiness keeps a TCP listen check, a remaining-window first-compile fetch, SIGKILL after ignored
SIGTERM, and bounded docker kill then removal so a Vite SSR abort loop, a stuck worker, or a Dead OpenSearch container
cannot replace a seeded product walk. Walk `start` waits for the walk signal rather than the first child exit.
`stopSpawned` accepts Bun subprocesses whose `signalCode` may be a number or a signal name.

Decision: lightweight account walks gate on native JWKS and Kernel health, then start Auth pages and Web after seeding
through `startSeededFrontends`; full-effect walks start Auth issuer pages before Kernel and start Web after seeding.
Both modes defer Vite compilation until after seed and stop only the child processes they started. Seed and account-key
calls use native Auth as transport and keep CSRF Origin plus assertion audience on the issuer;
`REZICS_LOCAL_STACK_ISSUER_ORIGIN` supplies that issuer when `AUTH_ORIGIN` is the native port. Each admitted stack also
owns a signed loopback Stripe fixture and resets prior seed journals because the new database reuses the slot's
PostgreSQL identity string.
For an admitted native walk, `REZICS_WALK_DEVICE_AUTHORIZATION=1` registers the first-party Launcher client
and a fixture grantor client with `access:grant` and `gate:any` consent. The private seed environment identifies
that grantor client as `REZICS_DEV_DEVICE_GRANTOR_CLIENT`. It uses the walk's existing development governance
account and key to create the selected human accounts' direct Global grants through the ordinary endpoint.
Each walk registers frontend and browser cleanup immediately after acquisition. Every registered cleanup is awaited
on provisioning, seed, locale, persona and browser failures. Independent cleanup failures retain the original cause
and do not prevent other resources from settling.

### Web development startup

`storybook-dev --app` prepares Paraglide in a short-lived process under the app-local generation lock. The live
compiler and both Vite environments use `apps/web/.temp/live-paraglide` with 16 labels per module. A page imports
the groups its labels need. The app watches the source catalogues and project configuration. After a translation
edit, Vite refreshes changed groups in the Worker and browser. It keeps each change until both have seen it,
including when several locales change together. Adding or removing a key can move labels between groups.
Vite then invalidates the affected imports and reloads the route once. Generated translations and Storybook-only
inputs stay outside the app watch set. App and Storybook launches inside `.temp/`, including linked worktrees,
default to one-second polling because parallel stacks share the host's inotify quota. Explicit Chokidar settings take
precedence. Other checkouts keep native watches. If a primary checkout reports `ENOSPC` from its file watcher,
launch Web with `CHOKIDAR_USEPOLLING=true CHOKIDAR_INTERVAL=1000 bun run dev` in `apps/web` to keep edits live.

Focused preparation and release builds retain the per-message output in `src/paraglide`. Preparation checks
every leaf including `messages/access_account.js` after acquiring the same lock. It owns the full `bun run generate`
process group, forwards cancellation, escalates to SIGKILL after one second and waits up to five seconds for the
group to settle before releasing the lock.

The launcher records entry before checking finite Vite commands and loads operator policy only for `--operator`.
A cold install starts the Worker dependency optimizer in a disposable child. Only that newly prepared Worker
cache crosses from the middleware plugin list to the live plugin list. Later app starts leave Vite to validate
the live configuration and reuse unchanged dependencies. The copied caches for finite checks retain their own
path and plugin alignment. Readiness requires useful `/en` HTML and reports the actual probe, fetch or child
failure. Only an observed ECONNREFUSED counts as hydration startup.

Decision: website sign-in and `/token` POST the issuer Origin with that Origin header, the same form as Home and
VN-realm walks. Seed and account-key calls use native Auth as transport and keep CSRF Origin plus assertion audience
on the issuer; `REZICS_LOCAL_STACK_ISSUER_ORIGIN` supplies that issuer when `AUTH_ORIGIN` is the native port. Walk
Vite does not `holdUntilCrawlEnd` across every client route: that crawl exhausted Node's 2 GiB heap after `/en` SSR
on the Semantic walk. Worker SSR keeps `noDiscovery`. A heap-size raise is not the repair. Own-drafts CurrentPost
fixtures follow the Content post contract; they are not a Vite startup seam.

Decision: keep one causal binding regression and the existing launcher assertions. Kernel setup persists the selected
loopback Auth issuer, audience, JWKS URL, Kernel host and API port in `services/kernel/.env`; start applies the same
tuple after reading that file, overriding a previous stack's identity. Native Library growth and browser qualification
remain separate acceptance outcomes.

Decision: admitted stacks set `AUTH_JWKS_URL` on the issuer origin and fetch that exact public JWKS from native Auth
through the trusted local composition seam, start Kernel without watch, and defer Auth pages and Web
until seeding finishes; Web installs the declared Reylo mapper so local and remote typing share one identity. Cleanup
keeps the original failure and the exact cleanup diagnostic. Mapper-enabled workspace typechecks run one at a time
inside an admitted 6GiB slice. Admitted runs reclaim inactive file pages in the run slice after install and before each
mapper compiler. Original native acceptance remains open. Slot 2 is issuer `:20021`, native Auth `:20022` and Kernel
`:20023`; Worker and Kernel admit that issuer JWKS after fetching the document from native Auth, without substitute
credentials or a blanket fetch override. Membership admission and bearer verification refuse `AUTH_JWKS_URL` on native
Auth's port. The same producer is `developmentKernelBindings`, `readMembershipWorkConfig`/`localJwksTransport`,
Kernel HTTP `createKernelRuntimeDefaults`, assembled Access in `assemble()`, and the default Worker.

## Seeded journey walks

One area outcome shares one admitted current-revision stack session and one supported seed result. Start that session
with `bun services/auth/scripts/dev-stack.ts walk -- <command...>`. The slot lock is the admission: the environment
names the slot, and the command inherits that stack's container names, loopback ports and origins. Obtain the
controller-owned stack, browser and persona handles, then record the source revision, completed `result.json` and
actual native identities. Missing credentials, private exports or required seeded roles are setup inputs for the
controller. Keep actual doctor volumes and live process and browser sessions. Use `127.0.0.1` throughout.

For Home, Search, Content, ratings, VN and Commerce visits that need search publication, use full-effect mode
(`REZICS_WALK_DEFER_FRONTENDS=0`). The host brings up Auth pages and Kernel before the work begins.
Wait until identity-epoch topology remaining reaches zero before `bun scripts/datasets/cross-media-seed.ts --dev`.
[Web walk setup](../../apps/web/scripts/walk-showcase.ts) reads the host's private `seed.env` and uses the
registered issuer. Repeating the persona command prints development credentials. The standalone development
tasks also start their own default-port infrastructure. Use the account and services already in the admitted slot.

Use [served account pages](../../apps/web/scripts/walk-website-browser.ts) for reader visits. For independent
API observations the [local Website client](../../apps/web/scripts/walk-website.ts) obtains the registered grant
and checks the account against the sign-in proof. Keep credentials, cookies and callback URLs out of evidence.
Ordinary accounts use signup. Native admission determines privileged roles. Browser launch sets `TMPDIR` to a short root such as `/tmp/rw` when the inherited root is missing, so
Chromium Unix socket paths fit; the controller supplies a healthy connector if that root is unavailable.

Execute real pages through the production BFF, API and native commands for every served persona. Trace and repair
defects where they occur, then rerun the complete area journey. Record secret-free source, seed and persona
provenance, route, request and response operands, visible DOM, and independent native readback after writes under
`.temp`. Native and browser execution happen inside the attempt. Phone 390 and desktop 1280/1440, both themes, primary
en/zh-Hant/ja labels and the eight launch locales use one session per authorized persona. Focus checks on actual
repairs. Absent external input stays explicitly unaccepted. Apply native authorization, command lifetime and strict
money contracts.

## Cross-media dump cache

`seed:dev` fetches the pinned Bangumi Archive release and a VNDB dump, verifies them, extracts source tables and seeds
Kernel over loopback HTTP. Later runs reuse the dump cache; state and the import report stay under
`.temp/cross-media-seed/`. The cache defaults to `/home/edge/projects/rezics/rezics-datasets/dumps/`;
set `REZICS_DATASETS_DUMP_CACHE` to choose another location. Bangumi is pinned by URL and SHA-256.

Decision: `seed:dev` uses the exact November 4 VNDB snapshot, ignoring other manifest-selected dumps and never
substituting a rotated archive. General VNDB acquisition retains its rotating-dump behavior.

The development pin is `vndb-db-2026-11-04.tar.zst` from https://dl.vndb.org/dump/, SHA-256
`fadbe611c4d6475ef63a0c1861512bc9ff64d21c6c9804a988522c7c65f6fa85`, with archive `TIMESTAMP`
`2026-11-04 08:00:24+00`. Both cached and downloaded archive bytes must match the pin. Extraction checks tar
integrity, required tables and `.header` files, and the exact timestamp before recording `vndb/manifest.json`.
Missing or changed pinned bytes stop the seed; it does not continue with Bangumi alone. Restore the exact archive
in the dump cache when the provider rotates it away. Changing the pin is an explicit source-generation change.
VNDB's dump metadata licence remains independent of image rights. The wrapper's returned and persisted
`developmentShowcase.sourceSnapshots` carries the verified archive URL, filename, SHA-256 and metadata licences for
both providers, plus VNDB's verified TIMESTAMP, even when later publication is incomplete.

The general `fetchVndbDump` helper, when called without a pin, first tries the inventoried URL and resolves a rotated
404/410 through the provider's dump index. It verifies structure and records the resolved filename and SHA-256 for
machine-local reuse. This mode does not establish the development seed's pinned acceptance generation.

The seed's `REZICS_DEV_PERSONA_*`, `AUTH_ORIGIN` and `KERNEL_ORIGIN` environment seam also works with a manually
configured local account. Optional `REZICS_DEV_BANGUMI_GAME_ENVIRONMENT_BINDINGS` names the reviewed Game
platform/engine JSON used by `--bangumi-game-environment-bindings`; missing input omits those proposals only.
Seed origins accept HTTPS or loopback HTTP (`localhost`, `127.0.0.1`, `[::1]`).

### Native preparation before useful Web

Decision: prepare imported Kernel SQL through the existing schema/toolchain/source-keyed Reylo cache, share the
private view with ordinary runtime children, and reuse only a real-mounted website projection keyed by database,
schema, source and configuration. Extend the existing causal fixtures; keep the 270000ms native work lifetime.
Auth's SQL files are read as text and belong to its separate database; they are not Kernel SQL-import prerequisites.

`services/auth/scripts/dev-stack-native.ts` owns preparation. The selected loopback database URL, PostgreSQL options,
actual schema dumps, compiler/engine inputs and retained TS/SQL/package sources anchor reuse. A changed database,
schema, SQL file, declaration, compiler or website configuration (including the selected deployment artifact bytes)
retires the relevant result. A fresh source copy
can reuse the host's verified Kernel analysis snapshot across database ports; each consumer owns its private view.
An inherited compiler `REYLO_CONFIG` does not select the native database. Workspace Reylo project files retain their
explicit semantics. The first mount still uses `createKernelActionCatalogue` and the mounted action catalogue;
its cached projection grants no access and never substitutes a runtime Kernel or Auth registration.

Setup retains Auth database creation/migration, private keys, Kernel/media bindings and Web bindings. Repeated setup
reads the current preparation inputs and reuses the unchanged mounted projection. `start` prepares before spawning
Auth, then gives the same view to Kernel, the default Worker and frontend binding callers. Auth still provisions its
native persona and registers clients; Kernel bootstraps before Worker discovery, and useful `/en` remains Web's
readiness target. Stop settles children before removing their private SQL view. The generator owns its detached
process tree, allows 250ms for TERM and awaits KILL settlement before releasing temporary files.

Preparation is admitted setup work, not a request or background Worker cost. `setup-catalogue` contains
`native-schema` (all per-module schema dumps), `native-sources` (all retained source/compiler input bytes),
`catalogue-deployment-input` when selected, `catalogue-prepared-read`, and, on a miss, `native-sql-preparation`, `native-registration`, `native-imports`,
`catalogue-configuration`, `catalogue-native-mount`, `catalogue-website-scopes`, `catalogue-pool-settlement` and
`catalogue-prepared-publish`. SQL preparation reports `native-sql-schema`, `native-sql-compiler-identity`,
`native-sql-sql-sources`, snapshot verification/copy, database re-keying, generation and publication, with actual
analyzed/reused file and written-entry counts. Its schema phase reuses the dump already measured by `native-schema`.
Parent durations include their nested costs; do not add them again. `runtime-native-preparation` accounts for the
launch parent's view; child schema/source checks and all remaining native loading stay visible under those children.
Generator failures preserve complete stdout/stderr, SQL locations and their original phase; import failures retain
their original cause. No failed generation publishes a website projection or retries through an unmeasured live load.

The measured 156896ms cold `native-imports` cost consumed the same absolute fixture lifetime as repeated setup and
launch. Worker began about 250332ms into that lifetime, followed by 18.697s through cancellation settlement; Web
never launched. This establishes preparation cost, not a Worker or Vite stall. The existing supplied-catalogue and
configuration fixtures pin reuse, fresh input refresh, exact database binding, failure attribution and owned generator
cancellation. Fresh native sign-in/out and the full Worker/Web journeys qualify the integrated revision separately;
focused preparation checks do not establish that end-to-end timing result.
