# Read two Editions in local development

[Books catalogue and coverage](../src/books/catalogue/README.md#check-a-proposed-catalogue-sample) ·
[Development dependencies](../../../docs/development/README.md) · [Hosted reading](../../../services/kernel/src/content/hosted-chapters.md)

Use this small fictional catalogue only in its **own** development stack. All text was written for this
exercise. The ISBN collision comes from the [native ISBN journey](../tests/native/book-isbn-return.ts).
It makes the lookup ambiguous on purpose. Keep the deployed services, shared data and other pilots untouched.

## Create a private instance

Start in the repository root with seven unused consecutive loopback ports. Change the first port if needed.
Keep the printed directory for the second terminal. The source export isolates local configuration,
media and development identities. PostgreSQL and OpenSearch use dedicated volumes. Redis runs in memory.
The static export disables Vite file watchers. Reserve enough memory for a cold development Web process.
Leave the development environment file and account keys in this private export.

```sh
set -eu
umask 077
base=26310
mkdir -p .temp
pilot=$(mktemp -d "$PWD/.temp/books-XXXXXXXX")
echo "$pilot"
git archive HEAD | tar -x -C "$pilot"
cd "$pilot"
bun install --frozen-lockfile
name=rezics-pilot-$(bun -e 'console.log(crypto.randomUUID().replaceAll("-", ""))')
cat > .pilot.env <<ENV
export NODE_ENV=development
export ANDROID_OFFLINE_FIXTURE_NO_WATCH=1
export NODE_OPTIONS=--max-old-space-size=6144
export REZICS_BOOKS_PILOT=$name-pg
export REZICS_LOCAL_STACK_WEB_ORIGIN=http://127.0.0.1:$base
export REZICS_LOCAL_STACK_ISSUER_ORIGIN=http://127.0.0.1:$((base+1))
export REZICS_LOCAL_STACK_NATIVE_ORIGIN=http://127.0.0.1:$((base+2))
export REZICS_LOCAL_STACK_KERNEL_ORIGIN=http://127.0.0.1:$((base+3))
export KERNEL_DATABASE_CONTAINER=$name-pg KERNEL_DATABASE_VOLUME=$name-pg KERNEL_DATABASE_PORT=$((base+4))
export KERNEL_SEARCH_CONTAINER=$name-os KERNEL_SEARCH_VOLUME=$name-os KERNEL_SEARCH_PORT=$((base+5))
export KERNEL_PRESENCE_REDIS_CONTAINER=$name-presence KERNEL_PRESENCE_REDIS_PORT=$((base+6))
ENV
. ./.pilot.env
REZICS_ASPIRE_MANAGED=1 node_modules/.bin/task dev
```

Wait for `stack: web ready`. In a second terminal change to the printed export directory.
The writer uses the stack's own development account through the ordinary Subject and Post clients.
The pilot checks its local stores and origins. Its development author client requests
`thread:read` so it can load the receipt for its own private draft. It issues Book-scoped permission
for each revision, declares the body language and publishes the selected chapters. Keep all local
account and service files private.

```sh
. ./.pilot.env
bun run --cwd apps/web books:pilot prepare
books="$PWD/.temp/local-stack/books"
echo "$REZICS_LOCAL_STACK_WEB_ORIGIN/en/books"
```

## Use a fresh browser profile

1. Open Books. Once the header is ready, search for **The Lantern Ferry** and press Enter. Choose
   **Ada Marsh**. Otis Reed wrote a different book with the same title. On his German print Edition
   **Contents → Chapter records** lists *The Boatbuilder*. **Read online** explains the absence of hosted text.
2. From Ada’s Work use **Choose an edition**. The English Web serial and Louise Vidal’s French pocket
   paperback each point to this Work through `schema:exampleOfWork`. Open the English title,
   choose **Read**, then **Next chapter**. *A Light Below* ends with a dry pair of boots.
3. In another guest profile enter **0-306-40615-2** in Books. The lookup normalizes to **9780306406157**.
   Expand **Current facts** for both entries and follow the **French · Pocket paperback** title.
   Check **Louise Vidal (Translator)**. Choose **Contents → Read online → La marée basse**.
   Save its exact reader URL. Only this version adds a ticket inside the left boot.
   **Previous chapter** opens *Le billet de trop*.
4. In Books open **The Sounding Bell** and read *The Missing Minute*. Keep the exact reader URL.
   Share the two stable Editions with other observers before starting the author actions.

## Record one observation per input and state

Keep the original directory and its development identity on a retry. The writer reuses its command
keys. Running `prepare` cannot undo a later withdrawal. The three manifests follow the
[coverage contract](../src/books/catalogue/README.md#prepare-an-anonymous-observation).
`title.json` selects Ada and both Editions. `isbn.json` submits the ISBN for the same Editions.
`all.json` includes the other Work, the print record and a fifth promised body for the separate withdrawal.
The label language is English on every row. Each target names its actual body language. Retain
the original manifests across the change. Observe the public results once search has caught up.
An author receipt alone cannot prove discovery or reading.

```sh
bun run --cwd apps/web books:coverage "$REZICS_LOCAL_STACK_KERNEL_ORIGIN" "$books/all.json" > "$books/before.json"
bun run --cwd apps/web books:coverage "$REZICS_LOCAL_STACK_KERNEL_ORIGIN" "$books/isbn.json" > "$books/by-isbn.json"
```

In the prepared instance expect three Editions and five readable bodies in `all.json`, including
the control. The ISBN list promises four bodies across two Editions. Keep a failed observation
if either number is smaller. Record the stage and retry only if its condition changes.

## Verify a private save and withdraw the control

**This command withdraws the Bell contents and revokes its disclosure.** Use it once on a fresh
export prepared above, in place of the two manual author actions below. Wait for complete anonymous
coverage first. The command requires the export's own development stores and Web bindings. It creates
one ordinary synthetic reader in that stack. It does not change grants or open gates.

```sh
bun run --cwd apps/web books:pilot verify-withdraw-revoke
```

The command reads the original six Subjects and five chapters through the coverage client. It checks
the Bell and French controls and binds the Bell release to the writer's recovered receipts. It saves
the first visible Bell paragraph at offset zero only after confirming an empty checkpoint. A second
sign-in starts with the Subject alone and must restore the same revision, position and chapter bytes.

After withdrawal, only the Bell association may disappear. Its old public address and the private
resume must still work. The new release must have empty contents. After revocation the old address
must withhold the body. A third sign-in must recover the same saved position with unavailable resume
and no document. The original second French chapter must remain readable.

Exit zero confirms these API observations. Check browser navigation and scrolling separately.
Keep the stage messages only. A failure stops the sequence and leaves any completed changes in the
disposable stack. Use a fresh export for another complete run.

## Withdraw and revoke manually

Run these actions in order on your own copy. Use an empty guest profile for each saved link.

- `bun run --cwd apps/web books:pilot withdraw` publishes empty contents on *The Sounding Bell*.
  Older exact links keep their selected release subject to current permission. Run the same coverage
  command with `all.json` and a new report name. Exit 1 preserves the fifth promised chapter as
  `association / unlinked`. Through Books, the title still opens with no online chapters. The old
  address shows an earlier publication while the author’s permission remains valid.
- `bun run --cwd apps/web books:pilot revoke` withdraws the author's disclosure of that exact source
  revision. The same address should now show no body. Follow **Open the current publication** to
  empty contents. Open the saved French chapter to check that it still displays the same text.

Ctrl-C stops the application. In the same export, load `.pilot.env` and start the same development stack
to return. Keep the manifests with their own database. Use a new export and ports for a pristine run.
