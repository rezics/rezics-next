# Build and rehearse product releases

For installed Browser and Vault builds, see [Application releases and automatic checks](applications.md).
Use this tool for builds and staging. Send the exact candidate to
[rezics/ops](https://github.com/rezics/ops/blob/main/docs/deployment.md) for production planning, deployment, migration or rollback.
Read [ops instructions](https://github.com/rezics/ops/blob/main/AGENTS.md) before touching production.

The [Product build workflow](../../.github/workflows/product-build.yml) accepts one component per dispatch.
It publishes an image to GHCR or archives Cloudflare Build Output, then attaches a JSON manifest.
It has no deployment credentials. A push never deploys these products. Keep the existing
[source qualification](../../docs/development/release.md) and [product exposure](../../docs/scope.md) decisions.

Run the release tool from the repository root on one trusted Linux operator host. Use the pinned Bun,
GitHub CLI with Actions read and dispatch permission, Docker with Compose supporting raw env files,
GNU tar and flock. For Workers, install Node and run `bun install --frozen-lockfile --filter rezics` at the
repository root to install the pinned [Cloudflare CLI](https://developers.cloudflare.com/cf/ci/).
Authenticate to GHCR for private pulls and to the intended Cloudflare account. Use separate operator
credentials for staging. Protect main, dev, workflow dispatch and package write access.
A workflow run is a supply chain input. Do not deploy untrusted branch code.

## Daily use

```sh
bun run release build vault-web
bun run release plan vault-web 123456789
bun run release deploy vault-web 123456789
bun run release status
bun run release rollback vault-web
```

Replace the example number with the successful workflow run ID printed in the Actions URL. Build defaults
to main. A `--ref dev` build is staging-only. Plan and deploy target staging. For production use the exact
main candidate rehearsed in staging. Compare the digest again after any workflow rerun. Neither a build nor a plan activates code. Plan downloads the candidate, checks the run and dependency
graph, validates the selected Compose configuration or performs a Worker dry run, and checks live dependencies.
The CLI never upgrades a neighbor. Missing capabilities must be deployed by their owner first.

See the [component catalogue](catalogue.ts) for ports, dependencies and Worker names.

Staging uses its own domain, Worker names, storage, database, Docker network and host ports increased by
10000. Each Docker component has its own Compose project. Use the [catalogue](catalogue.ts) to declare
new targets and their wire capabilities, add a matching workflow choice and supply their build and runtime.
Native builds prepare the offline SQL project with `bun tools/release/prepare-sql.ts` against a temporary
PostgreSQL container before building the image. The CLI handles hosted services. Installed apps, extensions and store signing keep their own distribution
procedures. Retain their supported protocols until old clients have a safe upgrade path.

## First staging deployment

1. On the operator host set `REZICS_RELEASE_HOME` to a durable private absolute directory outside Git.
   Development defaults to the primary checkout's `.temp/.vault/releases`. Run `bun run release init`
   for staging. Use `--domain` for a different staging domain. Init creates a new directory and never overwrites an existing issuer. Back it up
   securely. Use one operator directory per environment across updates. Do not print or commit profiles.
2. In the new directory complete `account-api.env` with the Turnstile secret, verified sender and mail
   provider credentials, and `account-web.json` with the matching site key and a working privacy contact. Use one-line raw
   values without shell quotes in Docker files. Follow [Account configuration](../../services/auth/production.md).
   The generated profile registers Vault independently of Main. For Account alone remove both Vault client
   settings. Keep each environment's keys separate. Increment `configRevision` when changing settings.
   If 3100 is occupied, set `accountPort` in `config.json` and point the ingress at the new port.
3. Prepare the four databases and a dedicated journal. The example below runs on the Docker host.
   It creates a new **private** PostgreSQL cluster with four owners and no host database port. With managed
   databases, create the isolated network yourself and replace all generated URLs with your TLS connections.
   Keep the Vault database on direct connections or session pooling. Do not mount a different journal
   on an existing Vault installation. Store the journal and its independent backup on durable storage.

```sh
export REZICS_PROFILE="$REZICS_RELEASE_HOME/staging"
docker compose --project-name rezics-staging --file tools/release/database.yaml up --wait
docker volume create rezics-staging-erasures
```

4. Configure proxied DNS, TLS, origin firewall rules and the [example reverse proxy](Caddyfile).
   Only admit trusted edge traffic. Preserve Host and accept the client IP header only from that edge.
   Exclude request bodies, bearer values, cookies, query strings and OAuth redirects from logs. Apply
   rate limits at the edge to login, registration, pairing and unauthenticated polling. Respect
   [Vault transport limits](../../services/vault/README.md#first-start). Keep private Auth listeners on 3101 and the Docker-only session listener on 8083 off public routes. Cloudflare routes Auth pages to the Worker and native endpoints to the
   issuer origin. Neither the Main Worker nor a running Main API is required for the beta.
5. Dispatch `account-api`, `account-web`, `platform`, `vault-sync` and `vault-web` builds. Run
   `bun run release migrate account-api <run-id>` before first startup. This explicit job applies Platform
   and Auth migrations from the selected image. Each Account API activation produces public scope
   bindings under its image digest. Workers read only the bindings of the last verified Account release.
   Rehearse and back up data before subsequent schema changes. An ordinary deploy never invokes this job.
   Use the same Account API candidate for migration and activation. Sync initializes its own fresh database.
6. Deploy Account API and Web, then Platform, Sync and Vault Web. The generated Platform profile starts closed. Register the first human
   and complete [governance bootstrap and direct grants](../../services/kernel/src/access/gates/README.md#hosted-vault).
   Run the operator scripts with `governor.env` in an isolated process, never in the listener.
   Set `VAULT_ACCESS_ENABLED=true` in `platform.env`, increment the config revision and redeploy just
   Platform. Setting it to false suspends hosted admissions without changing grants. For immediate
   isolation stop the private listener. Protected requests fail closed. Do not disable local export.
7. Run the [hosted Vault journeys](../../docs/goals/vault.capabilities.md#hosted-approval) with synthetic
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

Start the [current baseline](../../services/kernel/README.md#database-changes) with empty stores.
For an installation with earlier pre-release migration history, provision separate empty databases
and keep the original stores and [backups](https://github.com/rezics/ops/blob/main/docs/recovery.md) isolated. Do not apply the baseline
over existing objects or copy an earlier dbmate ledger. Use the same migration job for later increments.

Keep older consumers working through the rollback window. Ship Account API before dependent Account
pages and hosted Vault clients. Share a random 32-byte VAULT_SESSION_SECRET only among Account API,
Vault Web and Vault Sync. The latter two use VAULT_SESSION_ORIGIN=http://account-api:8083 internally.
Never publish this listener or permit direct requests from browsers.

## Adding Main

Keep the API and worker credentials separate from Auth credentials. Configure `main-api.env` and
`main-worker.env` using the existing Kernel [HTTP configuration](../../services/kernel/src/server-host.ts)
and [worker configuration](../../services/kernel/src/worker.ts). Follow the [Main admission prerequisites](../../services/platform/README.md#future-main-admission). Use a separate kernel database, independent receipt, route and session keys, and the configured Auth
issuer, audience and JWKS URL. Provide the [private Auth transport](../../services/auth/production.md)
for worker continuations. Enable Main registration with the exact site origins and a separate Website
public key set on Account. Refresh the mounted catalogue projection when changing the registration.
Use a private `main-web.json` with AUTH_ISSUER, API_RESOURCE, WEBSITE_CLIENT_ID, WEBSITE_CLIENT_KEY
(the serialized private JWK), SITE_ORIGINS, PUBLIC_ORIGIN, KERNEL_ORIGIN and TURNSTILE_SITE_KEY.
The tool supplies the registered WEBSITE_SCOPES. Provision the Worker storage in the intended account.
The standalone Account build omits optional links to an unlaunched Website.
