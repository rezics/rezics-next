# Keep resources offline

A trusted desktop or headless host calls [`createLocalLibrary(dataDir)`](local.ts) with its OS profile
directory and closes the reader when the host exits. The [resource contract](../../../docs/architecture/library.md)
keeps device bindings separate. This reader accepts only `local` and stores definitions in `resources.sqlite`.
Signing in leaves those records in place. A failed read means the source is unavailable. Only a missing
or retired resource returns `null` from `get`.

Use the [shared reader](../../library-contract/src/types.ts) to save one definition. After a lost reply,
repeat the same command and read the current definition by ID. A retry can return the original revision
after another edit or deletion. Review a conflicting edit against the current revision before submitting
a new command. Replace a target ID when changing its kind or repository. A path correction can keep the ID.
Remove all dependent components before retiring a repository.

## Cost

`find` seeks by live ID or by kind and ID. With `repositoryId`, it seeks distinct referring
IDs in the component index before reading drafts. At most 64 active component rows can
belong to one definition. Type and text filters then apply to that page.
It examines up to the requested limit (default 24, maximum 50)
and reads one extra row to detect continuation. Repeat the query with `cursor` set to `next` until
`next` is null. A whole candidate page can miss a substring. Every continuation advances past the
last examined ID, so a complete search visits the selected range once plus a one-row overlap per page.
Restart after an intervening change. Replays and rejected writes preserve the cursor.

One write transaction checks the receipt and current resource by key, compares up to 64 old and 64 new
targets, and checks repository references by ID. A reverse index finds the first remaining dependency
without enumerating other projects. Storage grows by one receipt per accepted command and a permanent
reservation per distinct resource and target identity. [Offline acceptance](../test/local.test.ts)
covers reopening, sparse search, retirement and rollback of a partial edit.
