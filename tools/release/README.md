# Manual product releases

For installed Browser and Vault builds, see [Application releases and automatic checks](applications.md).
The commands below cover the hosted services.

The [Product build workflow](../../.github/workflows/product-build.yml) accepts one component per dispatch.
It publishes an image to GHCR or archives Cloudflare Build Output, then attaches a JSON manifest.
It has no deployment credentials. A push never deploys these products. Keep the existing
[source qualification](../../docs/operations/release.md) and [product exposure](../../docs/products/scope.md) decisions.

Run the release tool from the repository root on one trusted Linux operator host. Use the pinned Bun,
GitHub CLI with Actions read and dispatch permission, Docker with Compose supporting raw env files,
OpenSSH, GNU tar and flock. For Workers, install Node and run `bun install --frozen-lockfile --filter rezics` at the
repository root to install the pinned [Cloudflare CLI](https://developers.cloudflare.com/cf/ci/).
Authenticate to GHCR for private pulls and to the intended Cloudflare account. Use separate operator
credentials for staging and production. Protect main, dev, workflow dispatch and package write access.
A workflow run is a supply chain input. Do not deploy untrusted branch code.

## Daily use

```sh
bun run release build vault-web
bun run release plan vault-web 123456789
bun run release deploy vault-web "$STAGING_PLAN"
bun run release status
bun run release status --env production
bun run release plan vault-web 123456789 --env production --rehearsed "$STAGING_BUILD"
bun run release deploy vault-web "$PRODUCTION_PLAN" --env production
bun run release status --env production
```

Replace the number with the successful Actions run ID. Set `STAGING_PLAN` and `PRODUCTION_PLAN`
to the respective 64-character `Release plan` IDs printed by plan. Set `STAGING_BUILD` to the
`Verified staging build` ID printed after staging activation. If the reply is lost, staging status
prints the ID for each verified, healthy installation with no pending deployment. Verify the affected
journeys before using that ID. It identifies the component, run, attempt, revision and digest. The staging and
production profiles stay separate. Build defaults to main. A `--ref dev` build is staging-only.

Plan downloads the candidate, checks the run and dependency graph, validates Compose or performs a
Worker dry run and checks live dependencies. Keep `plan-<id>.json` in the operator profile. The plan
binds the build to the environment, domain, Docker context, configuration revision and target stores.
Production planning requires the rehearsed main build. Migrate and deploy compare the latest successful
attempt with the selected plan before making changes. After a rerun, rehearse and plan the replacement.
Deploy is manual approval. No command upgrades a neighbor.

| Component | Runtime | Production ingress |
| --- | --- | --- |
| account-api | Native Auth and account workflows | auth.rezics.com origin on loopback at accountPort (default 3100) |
| account-web | Auth pages Worker | Auth page routes on the issuer |
| platform | Private Access decisions | platform:8080 inside Docker only |
| vault-sync | Single writer and erasure journal | vault-api.rezics.com on 127.0.0.1:8080 |
| vault-web | Browser shell, sign-in and device approval | vault.rezics.com on 127.0.0.1:8082 |
| main-api | Kernel API | api.rezics.com on 127.0.0.1:4100 |
| main-worker | Kernel background execution | No public port |
| main-web | Website Worker | rezics.com |

Staging uses its own domain, Worker names, storage, database, Docker network and host ports increased by
10000. Each Docker component has its own Compose project. Use the [catalogue](catalogue.ts) to declare
new targets and their wire capabilities, add a matching workflow choice and supply their build and runtime.
The CLI handles hosted services. Installed apps, extensions and store signing keep their own distribution
procedures. Retain their supported protocols until old clients have a safe upgrade path.

Native builds run [`bun tools/release/prepare-sql.ts`](prepare-sql.ts) against a temporary PostgreSQL
container. The [image](Dockerfile) loads the offline project, query entries and installation record from
`tools/release/analysis`. Before startup, the offline step compares Main, Platform and Auth SQL paths
and bytes, installers, selected SDK patches, Auth trigger sources and the frozen lockfile with the build
checkout. Print those inputs with [`bun tools/release/native-installation.ts --print`](native-installation.ts).
The Account entry migrates Platform then Auth in migration mode and loads the workflow host when
serving. Any edit to that file changes `Auth.entry` and flags `Account installation entry` at
publication. Review the affected mode before reusing evidence.
Record live installation, schema dumps and workflow startup separately.
Keep the [build context](Dockerfile.dockerignore) aligned with the native imports, data files,
migrations and operator commands. The frozen install needs every workspace manifest and the
development dependencies for Reylo and dbmate. Account reads `contracts/actions.json` directly.
Main generates its OpenAPI response from mounted routes.

The [native build](Dockerfile) loads the entry modules and offline queries as the runtime user with
networking disabled. It reads Account bindings and checks migration tools. Because Account starts
at the repository root, the build also calls its [deferred module loader](../../services/auth/scripts/production.ts)
there and verifies a native SQL import before entering Kernel. Keep startup behind `import.meta.main`.

## Production operator

Use a trusted Linux checkout of this repository. Run mutations from a clean, reviewed release tool revision that has landed on dev.
Keep the client tools separate from the candidate being deployed. Production accepts completed
Product build runs on main whose source has landed on main. Compare the selected run attempt,
revision, digest and configuration revision against the rehearsed candidate before activation.

The production operator directory defaults to `../.secrets` next to the primary checkout.
Set `REZICS_SECRETS` to its absolute path for other checkout locations. Keep it and
`releases/production` owner-only. The operator uses the following private inputs.

| Relative path | Purpose |
| --- | --- |
| `secret.json`, `server/a/operator-ed25519` | SSH target and operator identity for a temporary Docker socket |
| `rezics-token.json`, `secret.json` | Cloudflare token and account used by the production Worker CLI |
| `releases/production/` | Configuration and bindings, release lock, installed state, history and rollback artifacts |
| `application-signing/` | Browser and Vault signing keys for [channel changes](applications.md) |

Use verified SSH host keys. The CLI opens a temporary socket to the application host, probes Docker
and closes the connection on exit. The profile's `rezics-production` context identifies production.
No permanent local Docker context is required. Preserve the profile across releases. Increment
`configRevision` for binding or settings changes. Keep grants and admission decisions separate.

For schema changes verify [backups](https://github.com/rezics/ops/blob/main/docs/recovery.md),
restore rehearsal and compatibility with current readers and writers. Run
`bun run release migrate <component> <plan-id> --env production` with the approved image only.
Account API advances Platform and Auth, Platform advances its own store, and Main API and worker
advance Kernel. Migrate only the intended writable store. Deploy with the same plan ID. To change
the approved candidate before activation, qualify and migrate its replacement first.

After activation check status and the affected journey. Verify the other products and access rules.
For an interrupted release inspect pending state and history before retrying. Use
`bun run release rollback <component> --env production` for a compatible code rollback.
Database changes survive rollback. For damaged state follow [restore admission](../../docs/operations/database-restore.md).
For a compromised credential replace the affected binding, verify it, then revoke the compromised access.

## First Account and Vault deployment

1. Run `bun run release init` from the primary checkout for a fresh staging profile. Staging uses
   `REZICS_RELEASE_HOME/staging`, defaulting to `.temp/.vault/releases/staging` in the tool checkout.
   From a worktree, set `REZICS_RELEASE_HOME` to the absolute path of the primary checkout's
   `.temp/.vault/releases` before init and keep it set for subsequent commands. Use `--domain` for a different
   staging domain. For a new production installation only, `bun run release init --env production`
   initializes the separate operator profile once. Use the production directory, Docker project and
   journal name with the production suffix, and pass `--env production` on every hosted environment command.
   Preserve the current issuer and journal on existing installations.
2. In the new directory complete `account-api.env` with the Turnstile secret, verified sender and mail
   provider credentials, and `account-web.json` with the matching site key and a working privacy contact. Use one-line raw
   values without shell quotes in Docker files. Follow [Account configuration](../../services/auth/production.md).
   The generated profile registers Vault independently of Main. For **Account alone**, delete the
   `VAULT_ORIGIN`, `VAULT_PUBLIC_JWKS` and `VAULT_SESSION_SECRET` lines from `account-api.env`.
   A blank value still counts as configured. The [private session listener](../../services/auth/production.md#private-vault-session-listener)
   requires the Vault client. Leaving its secret behind blocks both provisioning and startup.
   Keep each environment's keys separate. Increment `configRevision` when changing settings.
   If the Account origin port is occupied, set `accountPort` in `config.json` and update the ingress.
   Staging adds 10000 to that setting, so the default 3100 becomes 13100.
3. Prepare the four databases and a dedicated journal. The example below runs on the Docker host.
   It creates a new **private** PostgreSQL cluster with four owners and no host database port. With managed
   databases, create the isolated network yourself and replace all generated URLs with your TLS connections.
   Keep the Vault database on direct connections or session pooling. Do not mount a different journal
   on an existing Vault installation. Store the journal and its independent backup on durable storage.

```sh
export REZICS_PROFILE="${REZICS_RELEASE_HOME:-$PWD/.temp/.vault/releases}/staging"
docker compose --project-name rezics-staging --file tools/release/database.yaml up --wait
docker volume create rezics-staging-erasures
```

4. Configure proxied DNS, TLS, origin firewall rules and the [example reverse proxy](Caddyfile).
   Only admit trusted edge traffic. Preserve Host and accept the client IP header only from that edge.
   Exclude request bodies, bearer values, cookies, query strings and OAuth redirects from logs. Apply
   rate limits at the edge to login, registration, pairing and unauthenticated polling. Respect
   [Vault transport limits](../../services/vault/README.md#first-start). Keep the private Auth listener
   (13101 in staging, 3101 in production) and Docker-only session listener (8083) off public routes.
   Cloudflare routes Auth pages to the Worker and native endpoints to the issuer origin.
   Neither the Main Worker nor a running Main API is required for the beta.
5. Dispatch `account-api` and `account-web` builds. For hosted Vault also build `platform`, `vault-sync` and `vault-web`.
   Plan Account API, then run `bun run release migrate account-api <plan-id>` before first startup.
   This explicit job applies Platform and Auth migrations from the selected image. Each Account API activation produces public scope
   bindings under its image digest. Workers read only the bindings of the last verified Account release.
   Rehearse and back up data before subsequent schema changes. An ordinary deploy never invokes this job.
   Use the same Account API candidate for migration and activation. Sync initializes its own fresh database.
   For a privately provisioned first account, run the [one-off provisioning command](../../services/auth/production.md#private-provisioning)
   after migration. Keep the receipt for retries and stop the one-off container before starting Account API.
6. Deploy Account API, then Account Web. Check `bun run release status` and verify sign-in and sign-out
   on the issuer with a synthetic account. For Account alone, stop here.
   For hosted Vault, deploy Platform, Sync and Vault Web in that order. The generated Platform profile
   starts closed. Use the provisioned human or register one, then complete
   [governance bootstrap and direct grants](../../services/kernel/src/access/gates/README.md#hosted-vault).
   Run the operator scripts with `governor.env` in an isolated process, never in the listener.
   Set `VAULT_ACCESS_ENABLED=true` in `platform.env`, increment the config revision and redeploy just
   Platform. Verify admission for a directly granted account and refusal for an ungranted one.
   Setting it to false suspends hosted admissions without changing grants. For immediate
   isolation stop the private listener. Protected requests fail closed. Do not disable local export.
7. Run the [hosted Vault journeys](../../docs/areas/vault.capabilities.md#hosted-approval) with synthetic
   accounts and credentials. Rehearse interruption, rollback, loss of Access, expiry and revoke/regrant
   while a stream is open. Prove restoration with the matching [database and independent journal](../../services/vault/README.md#recover-the-service).
   Complete the independent security review before using real passwords.

### Administering the beta from Docker

The generated connection URLs resolve inside the private Docker network. Run one-off commands there
using the installed Platform image, with the operator credentials kept out of the listener. For example,
on the staging host, set the account IDs and a fresh idempotency key as described in the
[grant procedure](../../services/kernel/src/access/gates/README.md#grant-or-revoke-without-main).

```sh
rezics_governance() {
  docker run --rm -i --network rezics-staging --env-file "$REZICS_PROFILE/governor.env" \
    --workdir /srv/rezics "$(docker inspect --format '{{.Config.Image}}' rezics-staging-platform)" bun "$@"
}
# Once, with the first human's ID.
rezics_governance services/kernel/scripts/bootstrap-governance.ts --account "$GOVERNOR_ID"
# Use revoke with a fresh key to remove access. Supply a second input line when TOTP is enabled.
systemd-ask-password 'Governor password' |
  rezics_governance services/kernel/scripts/vault-grant.ts grant "$ACCOUNT_ID" "$KEY" --governor "$GOVERNOR_ID"
```

## Independent storage and updates

[Platform](../../services/platform/README.md) and Account workflows use the platform store. The separate
Auth store is account. Account migrations advance Platform and Auth. The platform job advances only
Platform. Main API and Main worker jobs advance only kernel. Vault Sync has its own vault database.
Use independent owners and block public database access. No migration job activates a product.

Start the [current baseline](../../services/kernel/docs/database.md#database-changes) with empty stores.
For an installation with earlier pre-release migration history, provision separate empty databases
and keep the original stores and [backups](https://github.com/rezics/ops/blob/main/docs/recovery.md) isolated. Do not apply the baseline
over existing objects or copy an earlier dbmate ledger. Use the same migration job for later increments.

Use the selected SDK installer and patch together. The first Kernel SDK installation records its
own history boundary. Preserve it and all permanent writer fences through backup, replay and rollback.
A pre-existing store without that witness cannot certify an empty history from its current workflow
list. Keep the affected erasure pending and recover the original evidence with its storage owner.

Keep older consumers working through the rollback window. Ship Account API before dependent Account
pages and hosted Vault clients. Share a random 32-byte VAULT_SESSION_SECRET only among Account API,
Vault Web and Vault Sync. The latter two use VAULT_SESSION_ORIGIN=http://account-api:8083 internally.
Preserve the separately generated VAULT_RECOVERY_KEY and VAULT_AUTHORITY_KEY in vault-sync.env
only. Back up each independently of PostgreSQL. See [hosted key custody](../../services/vault/identity.md#profile-authority).
Never publish this listener or permit direct requests from browsers.

### Initial split of an Account-only deployment

The official installation has completed this one-time transfer. Preserve its existing governor and
keep pre-transition stores fenced. Rehearse on synthetic records. Take and verify [independent backups](https://github.com/rezics/ops/blob/main/docs/recovery.md).
Prepare the new platform database and login using the same isolation as databases.sql. Migrate the
fresh target using the selected Platform candidate. Keep account and vault intact. Stop the Account
and Platform writers, close new entry, and set database connection limits on kernel and platform to
zero. Confirm no clients remain. Run [transfer-platform.sh](transfer-platform.sh) inside the database container as its local
administrator. It accepts only an unpopulated target, a bootstrapped pre-Main installation and the
known schema. Both databases must prove a clean SDK origin. The transfer leaves each database's
workflow controls in place. It compares all transferred fields before committing and preserves
sequence positions.
Bind Account, Platform and governor jobs to the new database. Restore its application connection limit.
Keep the original store fenced. Before any fresh writes, reversing the configuration can return to
the original installation. After writes, preserve current facts and only use Platform-compatible
images. Never switch back to an obsolete authority. Verify bootstrap identity, grants, login, logout,
authorization revocation and admission before reopening.

## Adding Main

Main remains closed. Follow the [Main admission prerequisites](../../services/platform/README.md#future-main-admission)
before deployment. Qualify Platform first with both `vault-access:1` and `main-authority:2`.
Both Main images require the private recovery probe and the lifecycle attribution field. A v1
listener cannot serve them. A v1 reader rejects the new rows. Use a fresh isolated qualification
environment if a v1 Main installation still exists. Preserve its data and outstanding decisions.
The release tool rechecks installed peers before new migrations and activation, including saved
plans and rollback targets. Resuming an interrupted schema job grants no activation permission.
Verify Account sign-in and directly granted Vault entry with Main offline and again during
Main schema maintenance. Keep the existing Vault protocol available through rollback.

For isolated Main qualification, share a fresh `MAIN_AUTHORITY_SECRET` only among Platform,
Main API and Main worker. Use 32 random bytes in unpadded base64url, separate from Vault.
Set `MAIN_AUTHORITY_ENABLED=true` on Platform and `MAIN_AUTHORITY_URL=http://platform:8080`
on both Main processes. Compose sets `MAIN_AUTHORITY_REVISION` from each selected image's source
revision. Plan both images from the same commit. They have separate run IDs, digests and plans.
Use the [recovery prerequisites](../../services/platform/README.md#storage-and-recovery-prerequisites)
to verify the private decision and recovery path before admitting any work. A build manifest declares
protocol support even when the listener is disabled.

For a staggered upgrade or rollback pause fresh writes. Install the recovery worker first and check
its [recovery poll](../../services/kernel/docs/worker.md#relay-health), then install the matching API.
The plan reports a missing worker or a source mismatch in `mainRecoveryIssue`. Status checks the
revision in each running container and exits nonzero while the installed API lacks a matching worker.
An installation can still succeed in that interval. Resume writes only after verifying the database
observation and a fresh write with its receipt. Matching commits alone cannot grant a write.
Keep compatible Main readers and writers together. Resolve interrupted deployments before
rolling back a provider. The planner refuses a pre-authority Main fallback or a Platform
rollback that strands an installed Main process.

Configure `main-api.env` and `main-worker.env` using the
[Kernel environment](../../services/kernel/README.md#environment) and
[worker startup requirements](../../services/kernel/docs/worker.md#launch-and-stop).
Share Main's kernel database, receipt, route and session keys between the two processes. Keep them
separate from Account. Set `KERNEL_WRITE_RATE_SECRET` for API writes and `KERNEL_RATING_COUNTER_SECRET`
for worker registration. Supply the configured Auth issuer, audience and JWKS URL. Provide the
[private Auth transport](../../services/auth/production.md#private-worker-listener) for worker continuations.
Enable Main registration with the exact site origins and a separate Website
public key set on Account. Refresh the mounted catalogue projection when changing the registration.
Use a private `main-web.json` with AUTH_ISSUER, API_RESOURCE, WEBSITE_CLIENT_ID, WEBSITE_CLIENT_KEY
(the serialized private JWK), SITE_ORIGINS, PUBLIC_ORIGIN, KERNEL_ORIGIN and TURNSTILE_SITE_KEY.
The tool supplies the registered WEBSITE_SCOPES. Provision the Worker storage in the intended account.
For hosted video, configure the [private Content storage group](../../services/kernel/docs/content.md#video-object-storage)
in both main-api.env and main-worker.env for the same environment-specific MEDIA bucket.
Keep the API read credential separate from the job worker's storage access. Never put either in main-web.json.
Refresh Account's operation catalogue and obtain fresh consent for the intended video scopes.
Each video action and its Global exposure grant remain separate decisions.
For the closed interactive Post pilot, follow the [isolated renderer deployment](../../apps/web/interactive-renderer/README.md).
Leave `INTERACTIVE_RENDERER_ORIGIN` out of `main-web.json` until the dedicated cross-site Worker is ready.
Remove it before rolling back to an archive without the renderer binding.
The standalone Account build omits optional links to an unlaunched Website.

A migrated store with no books can pass the API health check. For
[first-public qualification](../../docs/products/scope.md#release-sequence), prepare approved representative data
in the retained environment. Verify the
[search indexes](../../services/kernel/docs/search.md#rebuilding-the-search-index) and confirm a reader
can find a known book, open an available chapter and return to it from their Library.

### Presence

Give all Main API replicas in one environment the same private `KERNEL_PRESENCE_REDIS_URL` in
`main-api.env`. Keep this value out of Web, worker and Account bindings. Use a dedicated standalone
Redis primary with scripting, sorted sets, Pub/Sub and `noeviction`. Disable disk persistence.
Use TLS (`rediss://`) outside the local private Docker network.
[Storage model and capacity](../../services/kernel/src/presence/redis.md)

For a local primary on the existing staging network, set a new random 32-byte base64url password
without padding in the private profile's `presence.env` as `PRESENCE_PASSWORD`. Set the Main API value
to `redis://presence:<password>@presence:6379` with the same credential. Keep both files mode 0600.
The [Compose service](presence.yaml) restricts the user to Presence keys, commands and the wake channel.
It publishes no host ports. On the Docker host with the staging `REZICS_PROFILE` set, run

```sh
docker compose --project-name rezics-staging --file tools/release/presence.yaml up --wait
```

Use the production project and a separate profile and credential there. Size memory for active scopes
and cleanup headroom. A full instance rejects new activity. After a restart, verify two signed-in clients
can see an authorized reply indicator and that withdrawing it clears the other screen. During rollback,
remove the endpoint from all Main API replicas before retiring this service. The stored privacy preferences
survive. Never copy activity between environments or restore it with the databases.

### Optional Telegram contributions

Follow the [provider and bot setup](../../services/bot/README.md#allow-claims-across-groups).
Put the six provider settings only in `main-api.env` on every API replica. Preserve the private
reference key with the database recovery inputs. Keep `main-worker.env` and `main-web.json`
free of Telegram credentials. The Worker handles the exact localized callback on the registered
Web origin. Verify the Website has account read and update scopes. Use that Web origin for the
bot. Check that edge and proxy logs omit callback queries, headers, cookies and request bodies.

Deploy the matching API, projection worker and Web before enabling contributions in any group.
Keep the bot's own credentials, approved group list and persistent SQLite state with its operator.
For rollback, stop new contributions in each group and drain outstanding jobs before reverting
a compatible application build. Preserve links, author transfers and queue state.

### Optional Zone homes

By default, `main-web.json` leaves [the Zone shortcuts](../../docs/capabilities/zones/README.md#public-directory) on their
built-in destinations. To select published Zone homes, supply distinct native Zone UUID strings in any
of `BOOKS_ZONE_ID`, `ASSETS_ZONE_ID`, `CATALOGUE_ZONE_ID`, `ZONES_DIRECTORY_ZONE_ID` and `REALMS_DIRECTORY_ZONE_ID`.
Use `GUEST_SIDEBAR_ZONE_IDS` for an ordered comma-separated list of up to nine extra homes within
4,096 characters. Three shortcuts already occupy the twelve-place sidebar.
Selecting Assets leaves eight extra places. Omit unused keys. Preparation
rejects blanks, invalid IDs, conflicting shortcuts and any list that would drop a requested row.
Web still checks public Home availability on each visit. These settings add no hosts or grants.

The [Main Web archive](build.ts) records support for these settings. If the current build predates
support, first deploy a compatible build with all five keys absent. Plan checks the candidate.
Deploy also prepares the current build for automatic recovery. Every prepared archive, including a
manual rollback target, must support the selected settings. To withdraw a selection, remove its key
or list item. Increment `configRevision` and redeploy Main Web after each profile change.
Rollback uses the current profile. Verify the affected shortcuts and guest list after each change,
even when the build digest stays the same.

### Dedicated product hosts

Leave `productOrigins` and `PRODUCT_ENTRIES` absent for ordinary Main. One Web Worker can serve
[products and published Zone homes](../../apps/web/docs/public-pages.md#product-addresses) on dedicated
first-party addresses. Each approved HTTPS origin must be a direct child of the profile domain.
Reserve the whole host for the product. Confirm DNS ownership, proxying, certificate coverage, route
capacity and a safe origin response if the route disappears. Keep shared services and the other
environment separate. This tool never provisions DNS or registers a client from a product selection.

For example, a staging profile under `staging.example.test` could host Notes in place and redirect
a reading club to a public Zone. Add the following independent approval to `config.json`.

```json
{
  "productOrigins": ["https://notes.staging.example.test", "https://club.staging.example.test"]
}
```

After checking the registrations below, add these fields to the existing `main-web.json`. The
entry list is a JSON string. Approval alone adds no route. Omit unused addresses.

```json
{
  "SITE_ORIGINS": "https://staging.example.test,https://notes.staging.example.test",
  "PRODUCT_ENTRIES": "[{\"origin\":\"https://notes.staging.example.test\",\"mode\":\"site\",\"product\":\"notes\"},{\"origin\":\"https://club.staging.example.test\",\"mode\":\"redirect\",\"zoneId\":\"0193ca00-0000-7000-8000-000000000029\"}]"
}
```

1. Before first use deploy a host-compatible Main build with the keys omitted. Keep a compatible
   fallback. The [archive](build.ts) declares product host support. Hosted builds run the Worker
   before static assets, including on Main and after withdrawal. Never add another domain or fetch
   trigger in the build. Rehearse in staging with its own approvals, callbacks and origins.
2. Keep `PUBLIC_ORIGIN` on Main. Set `SITE_ORIGINS` explicitly on [Account API](../../services/auth/production.md)
   for Main and up to 15 in-place sites. All nine workspaces leave six registrations for Zone sites
   when no other sites are registered. Above eight origins, both Worker archives must declare support
   for 16, including any rollback candidate. Each site registers its own `/auth/callback` and logout return
   at `/`. Exclude every redirect host. Activate Account API, then compatible Account Web so it receives
   the verified registrations with Main first. Leave `account-web.json` unchanged. Keep scopes, issuer,
   keys and host-only cookies separate from host selection.
3. Set Web's `SITE_ORIGINS` to exactly Main and the selected in-place sites. Increment `configRevision`
   for settings changes. Plan and deploy Main Web. Preparation checks the [shared entry rules](../../apps/web/src/product-entry-config.ts),
   approvals and installed registrations. The 32-entry limit includes redirects. The separate
   `PRODUCT_ENTRIES` binding must fit 5,000 UTF-8 bytes under the [Worker variable limit](https://developers.cloudflare.com/workers/platform/limits/#environment-variables).
   Only selected exact HTTPS hosts send their paths to the
   Worker. It admits the site's own routes and controlled services before any asset, cache or session.
   Redirect hosts accept only GET and HEAD at the bare and localized roots.
4. Verify each root with and without a query, a localized deep link, permitted and denied assets,
   sign-in, sign-out and exit to Main. Check unrelated paths and unsupported methods. A fresh binding
   ID distinguishes a new Worker configuration even on the same digest. The build probe only checks
   the primary hostname. It cannot prove that every edge route changed.

To withdraw a host, remove its entry, Web site origin and approval first. Omit the list when empty.
Redeploy Main Web and verify the old host no longer serves the product, Main, static assets or callbacks.
Inspect route removal separately. A stale route must still reach the Worker's refusal. Then remove
the retired registration on Account API and refresh Account Web. Keep the host under operator control
until withdrawal is verified. To switch between site and redirect, withdraw before reassigning.

Preserve `installed.json`. Once a product route has been attempted, even an empty configuration
requires a compatible Main archive. Code rollback reapplies today's profile and cannot restore a
retired route. Account changes must preserve registrations needed by active sites. Inspect pending
state before retrying an interrupted change.

## Interrupted migration

Before the first installer starts, the release tool persists the plan and store order in `installed.json`.
Run `bun run release status` with the original environment. Pending migrations return a nonzero status,
even if the installed processes remain healthy. Each store shows the last confirmed result and the
live count of this image's versions in its own dbmate ledger. An unavailable image, changed profile
or unreadable database leaves the observation unknown. Status never acknowledges completion.

Check the pending ID and the original configuration. Confirm any earlier installer has stopped.
For a failed concurrent index build follow the [Platform repair instructions](../../services/platform/db/migrations/20261230231050_main_lifecycle_feed.sql)
before retrying. Never edit the ledger. Use `bun run release resume <component> <plan-id>` with the
same environment to select the exact pending image, even if Actions has since rerun. Resume rechecks
each ledger and finishes outstanding work in order. An already-current ledger from before the job
cannot confirm the SDK installer. An interrupted installer can run again under its own migration rules.

Only operations sharing a pending store wait. After all stores confirm, history retains the plan and
per-store results. A retry checks the original receipt position even if other releases have since
appended to history. Until activation, status and deploy recheck each completed store. If the final
reply was lost, repeating migrate or resume with the completed plan only rechecks those ledgers.
A missing version or unavailable ledger keeps activation on hold. Resume never activates code,
reverses committed changes or admits a restored database.
Use the [restore procedure](../../docs/operations/database-restore.md) for damaged data.

## Recovery and compatibility

The operator directory records installed digests, previous artifacts, pending changes and history. Keep
this directory, GHCR digests and the Worker tar files through the rollback window. Deployment reuses the
current approved settings so a rollback cannot restore old credentials or re-enable a disabled gate.
A failed update attempts to restore the previous compatible artifact of that component. A failed first
deploy has no fallback. Repair the input and redeploy the component. An interrupted operation remains
visible through status. Check the actual process, retry or use rollback. Never delete history to clear a fault.

Retrying deploy with the pending plan can confirm an already live installation without activating
it again. Docker must report the selected image, configuration, run and attempt. A Worker must
report the pending binding ID. Dependencies, rollback compatibility and completed migration ledgers
are rechecked. Any new activation still requires the selected workflow attempt and digest.

A Vault Sync replacement interrupts sync briefly. Compose drains the previous process before starting
the next writer. The writer checks its database lock and journal before listening. Never use two writers
or run the disaster recovery job during routine updates. After a persistent format change, pause automatic
rollback, deploy compatible readers before new writers, and explicitly verify recovery with retained data.
Change the manifest's format boundary before incompatible writes. The ordinary command refuses a format
transition. Keep configuration compatible with both candidate and fallback. Verify the actual product journey
after activation. Healthy processes alone do not establish user-visible correctness.

### Vault attachment storage

Vault Web and Sync format 2 require encrypted attachment support. A format 1 writer cannot
reconcile erasure receipts for chunks. Never switch back after opening the new store.
The release tool rejects mixed formats and will not upgrade a preview database in place.
Use a fresh Vault database for this preview. Preserve the old version, backup and journal
reference together. Do not discard profiles, pending approvals, local drafts or any user data.

For an empty installation only, close new entry and stop Web and the sole Sync writer.
Fence the old database. Verify the absence of profiles, devices, approvals, sessions, revisions,
uploads and erasure receipts. Archive the inactive Vault records and operator state, keeping
release history and all other products intact. Retain the old database offline. Provision a fresh
database with the same isolated permissions. Preserve the current journal and its installation
identity. Deploy Sync first, check readiness and storage, then deploy Web. Capture a new backup.
For a nonempty installation stop and qualify a separate data transition before switching.
