# Find public listings on Fab

Use the [Fab Agent API](https://www.fab.com/llms.txt) to compare external listings before creating
Catalogue Subjects. From the repository root, use [the CLI](../../examples/assets/fab.ts) without
shop or Epic credentials. The same functions are available from `@rezics/distribution/fab`.

```sh
bun --no-env-file examples/assets/fab.ts search --query lantern --count 3
bun --no-env-file examples/assets/fab.ts sellers --query "$NAME"
bun --no-env-file examples/assets/fab.ts search --seller "$SELLER_ID" --rating 4.5 --exclude-ai
bun --no-env-file examples/assets/fab.ts details --id "$LISTING" --draft asset
```

Use a listing UUID from the results. Match the listing and seller IDs even when titles coincide.
Choose a page size from 1 to 24. Repeat the same search with `--cursor "$NEXT"` while `next` is
present. The reader treats the cursor as data and sends requests only to the public Fab agent paths.
It refuses redirects, limits each response to 2 MiB and skips results lacking explicit non-mature
status. A page can be empty after filtering. Respect provider rate limits.

Use Fab values for `--kind`, `--format`, `--license` and `--ue`. Use `--bundle "$LISTING"` to
inspect members and `--free` to filter advertised availability. Fractional minimum ratings are
checked locally after the provider's whole-number filter. Review individual formats, engine versions,
AI flags and license choices in the response. Omitted facts remain unknown.

Omit `--draft` to read details only. Choose `--draft pack` for a collection or bundle. The CLI
checks the draft against the bundled Catalogue release. Review the language, category and scope
before publication. The draft records the listing as an acquisition page. It never asserts that
the seller made the asset or that the caller holds a license. Accept terms and acquire files
separately on Fab. This reader cannot sign in, place orders, fetch paid files or publish records.
After acquisition, [inspect selected local files](INTAKE.md) and keep independent evidence of rights.
