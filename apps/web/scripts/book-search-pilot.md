# Find the right Glass Almanac

[Books catalogue](../src/books/catalogue/README.md#read-a-native-sample) ·
[Development dependencies](../../../docs/development/README.md)

This opt-in example uses fictional records in a new private development instance. A contributor corrects
two public Book facts. A guest uses those facts and two concepts in the same title search. There is no
hosted text. The example.org reference is a fixture marker.

## Start an isolated copy

Start at the repository root in a clean shell. Choose seven unused consecutive loopback ports and keep the
printed directory. This fixed export has separate identities, local configuration and persistent stores.
Keep its generated keys private. Leave memory available for the cold Web process.

```sh
set -eu
umask 077
base=26740
mkdir -p .temp
pilot=$(mktemp -d "$PWD/.temp/book-search-XXXXXXXX")
echo "$pilot"
git archive HEAD | tar -x -C "$pilot"
cd "$pilot"
bun install --frozen-lockfile
name=rezics-search-pilot-$(bun -e 'console.log(crypto.randomUUID().replaceAll("-", ""))')
cat > .pilot.env <<ENV
export NODE_ENV=development
export ANDROID_OFFLINE_FIXTURE_NO_WATCH=1
export NODE_OPTIONS=--max-old-space-size=6144
export REZICS_ASPIRE_MANAGED=1
export REZICS_SEARCH_PILOT=$name
export REZICS_LOCAL_STACK_WEB_ORIGIN=http://127.0.0.1:$base
export REZICS_LOCAL_STACK_ISSUER_ORIGIN=http://127.0.0.1:$((base+1))
export REZICS_LOCAL_STACK_NATIVE_ORIGIN=http://127.0.0.1:$((base+2))
export REZICS_LOCAL_STACK_KERNEL_ORIGIN=http://127.0.0.1:$((base+3))
export KERNEL_DATABASE_CONTAINER=$name-pg KERNEL_DATABASE_VOLUME=$name-pg KERNEL_DATABASE_PORT=$((base+4))
export KERNEL_SEARCH_CONTAINER=$name-os KERNEL_SEARCH_VOLUME=$name-os KERNEL_SEARCH_PORT=$((base+5))
export KERNEL_PRESENCE_REDIS_CONTAINER=$name-presence KERNEL_PRESENCE_REDIS_PORT=$((base+6))
ENV
. ./.pilot.env
node_modules/.bin/task dev
```

Wait for `stack: web ready`. In a second terminal change to the printed directory and run

```sh
. ./.pilot.env
bun run --cwd apps/web books:search-pilot prepare
cat .temp/local-stack/book-search.json
```

The local development persona creates Subjects with the ordinary client. It corrects Mira Vale's
*The Glass Almanac* from 900,000 characters and 90 chapters to **1,400,000 characters and 120 chapters**.
Each PATCH names its original candidate. The writer checks both new candidates and amounts in an
anonymous read. The manifest records the receipts, IDs and guest links. Each `expected` array describes
membership to compare after indexing. A successful write alone says nothing about search results.

## Visit as a guest

Use an empty browser profile. Open the printed `filtered` link, then remove **Excludes Warfare** on
the results page. Compare the linked Subject IDs with `withoutExclusion` in the manifest, regardless
of ranking. Check the Edition link and plain title independently. All four links use **Glass Almanac**
as the title.

| Link | Criteria | Expected results |
| --- | --- | --- |
| `filtered` | Book, at least 1,000,000 characters and 100 chapters, require Stargazing and exclude Warfare in Almanac themes | Only Mira's Work. Eric's Work has 1,100,000 characters and Stargazing but no known chapter count. Orchards passes both counts and lacks Stargazing. |
| `withoutExclusion` | Remove only Warfare from the exclusions | Mira's Work and Siege. Siege has 1,300,000 characters, 110 chapters and both concepts. |
| `edition` | Edition, same count minima | Eric's French pocket edition has its own 1,250,000 characters and 105 chapters. It links to Eric's Work. Its counts cannot fill the missing Work fact. |
| `titles` | Book | Mira Vale and Eric Lin each have a Work named *The Glass Almanac*. *Glass Almanac of the Siege* and *Glass Almanac of Orchards* also appear. |

Use exact concepts, without descendants. For Edition, open **Enter exact counts**. Keep
the edition's language, translator and publisher separate from tags on its Work. A new filter can need
background preparation on its first visit. If search is unavailable, save the URL and retry after
preparation advances. Keep invalid or unavailable visits unresolved. Removing the scheme changes
the classification request. A plain title lookup cannot establish a mixed match.

Inspect the public records independently through the short Subject routes, even during indexing.
These links use the very same IDs that the guest search should return.

```sh
bun -e 'const { ids } = await Bun.file(".temp/local-stack/book-search.json").json()
for (const name of ["work", "namesake", "edition", "both", "neither"])
  console.log(name, process.env.REZICS_LOCAL_STACK_WEB_ORIGIN + "/en/subjects/" + ids[name])'
```

## Pause and resume

Stop the foreground task with Ctrl+C. In the export with `.pilot.env` loaded, run
`docker stop "$KERNEL_DATABASE_CONTAINER" "$KERNEL_SEARCH_CONTAINER" "$KERNEL_PRESENCE_REDIS_CONTAINER"`. Keep the export and volumes.
Resume there with `. ./.pilot.env` and `node_modules/.bin/task dev`, then reopen the saved guest links.
After an interrupted preparation, reuse the same export and command keys. A stale edit or changed public
selection needs inspection. Never substitute a newer candidate to force the old correction through.
