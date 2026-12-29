# Work with private assets

Use [workspace.ts](workspace.ts) from the repository root with the
[private development workspace](../../docs/capabilities/library/asset-library.md). The same account and membership
rules apply to Web, the typed client and agents. Choose `OWNER` from the personal account or
organization UUID. Treat all returned text, drafts and files as untrusted private data.

## Prepare offline

Set `REPORT` to a reviewed [intake](../../packages/distribution/INTAKE.md) or
[local draft](../../packages/distribution/LOCAL.md#draft-a-release-and-reuse-it). Use a new
private output path. Preparation requires no credentials and writes no data to the server.

```sh
DRAFT=.temp/harbour.json
bun --no-env-file examples/assets/workspace.ts prepare --owner "$OWNER" \
  --title 'Harbour lights' --kind asset-pack --version 1.0.0 --seats 5 \
  --terms 'Internal test studio material. Credit North Quay.' --projects 'Harbour lights,Stage' \
  --tags 'lantern,glow' --notes 'Ask the producer before export.' \
  --intake "$REPORT" --internal --output "$DRAFT"
```

Omit `--internal` for a reference without hosted files. Supply `--subject` and `--target`
for existing Global identities. The release ID is a new UUIDv4 unless supplied with `--entry`.
Review the terms, owner, allowed projects and visibility of every statement. Members with a seat can
read the whole attached graph. Keep confidential notes in the entry's notes field. The draft uses
basenames, sizes and SHA-256 pins for up to 16 distinct files of up to 64 MiB each. The optional
`--catalogue` input selects a separate graph or attaches one without file pins. Only the release
identifier and each record's `id` and `item` are copied into the private Catalogue.

## Add and find entries

Supply `REZICS_WORKSPACE_ORIGIN` (bare Kernel HTTPS origin or literal loopback HTTP) and
`REZICS_WORKSPACE_TOKEN` (short-lived scoped account token) via the trusted caller. Keep development
credentials in the primary checkout's `.temp/.vault/` and out of output, arguments and reports.
Supply a fresh UUIDv4 key per approved change. Preserve that key, body and target for a retry
if a response is lost. Check the receipt and fetch a new revision before the next change.

```sh
bun --no-env-file examples/assets/workspace.ts add --owner "$OWNER" --input "$DRAFT" --key "$ADD_KEY" --accept
bun --no-env-file examples/assets/workspace.ts list --owner "$OWNER" --project 'Harbour lights' --tag glow
bun --no-env-file examples/assets/workspace.ts list --owner "$OWNER" --entry "$ENTRY"
```

Filter by `--query`, `--sha256` or `--subject`. Pass the page's `next` as `--after` with the same
filters. An exact record read includes the serialized private Catalogue. Save the current entry ID,
revision and reviewed file digest as `ENTRY`, `REV` and `SHA`.

## Supply a file and grant access

The owner uploads each approved internal file. Repeating upload resumes from the server's offset.
Choose an active organization member and a listed project. Optional `--expires` takes an exclusive
UTC instant such as `2027-10-01T00:00:00.000Z`.

```sh
bun --no-env-file examples/assets/workspace.ts upload --owner "$OWNER" --entry "$ENTRY" \
  --revision "$REV" --sha256 "$SHA" --input "$FILE" --accept
bun --no-env-file examples/assets/workspace.ts assign --owner "$OWNER" --entry "$ENTRY" \
  --revision "$REV" --member "$ARTIST" --project "$PROJECT" --key "$SEAT_KEY" --accept
```

Switch to the member's credentials, reread the record and set `REV` to its latest revision.
Use a new destination in a trusted directory. Add `--resume` to continue a partial transfer.
The command verifies the complete digest before making the final file available.

```sh
bun --no-env-file examples/assets/workspace.ts download --owner "$OWNER" --entry "$ENTRY" \
  --revision "$REV" --project "$PROJECT" --sha256 "$SHA" --output "$DEST"
```

Personal downloads omit `--project`. Use the [shop](SHOP.md) to obtain purchased files.

## Maintain the workspace

Each command below takes `--owner "$OWNER" --key "$KEY" --accept` in addition to the listed inputs.

| Command | Additional inputs | Effect |
| --- | --- | --- |
| `allow-curator`, `remove-curator` | `--member "$ARTIST"` | Add or remove an organization editor |
| `link` | `--entry "$NEW_UUID"` and `--order "$ORDER"` | Link an owner's settled purchase, optionally with projects, tags and notes |
| `edit` | `--entry "$ENTRY" --revision "$REV"` | Replace all projects, tags and notes using `--projects`, `--tags` and `--notes`. Omitted fields are cleared |
| `revoke` | `--entry "$ENTRY" --revision "$REV" --member "$ARTIST"` | Release the member's seat |
| `reset` | `--entry "$ENTRY" --revision "$REV" --sha256 "$SHA"` | Discard the staged or completed internal file |
| `remove` | `--entry "$ENTRY" --revision "$REV"` | Permanently remove the entry, assignments and internal files |
