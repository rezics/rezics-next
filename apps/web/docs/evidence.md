# Historical Web observations

These records describe the named revisions. They cannot establish results for a different snapshot.
Use [the current commands](../README.md#testing) and the [native journey guide](../tests/native/README.md)
for new evidence. Keep a failure with the source and inputs that produced it.

## Startup traces

The record at `40936547a4101` distinguishes two attempts.

- `1794067367118-boot.log` reached Vite SSR dependency re-optimization, then logged
  `bundling dependencies...` without a completion.
- `1794074596302-boot.log` reached the second message-readiness check in the localization hook.
  The trace omitted the child identity and next hook, leaving the exact pending operation unknown.

The installed `serve` configuration included a full route scan. Those logs do not prove the scan caused
either delay. The [current trace](startup.md#diagnose-startup) records the hook, child identity and
listener stages separately.

A separate timeout at `e5fd604190034f643a182acd908768d7fa64f831` used synchronous generation before
`016cc7320e6e0b7ab0690e6f1e7fa3bbb1e12f05`. Placement and operator imports ran before the first stage
was logged. That attempt says nothing about startup using the later producer.

## Personal outcomes

The [personal driver](native.md#personal-outcomes) at `d43cfa1685ef6` bound 23 original cases.
The record described limitations in its then-current source. It did not establish a passing outcome suite.

- The bundled release lacked the proposed `rezics:characterCount`. Advanced member filters and mounted
  Zone execution required native support. The Book Zone starter supplied no replacement renderer.
- The account slot omitted the UUID, the Subject slot omitted the copy count and scalar progress summary,
  and the progress intent carried no note.
- A return to Web `/security` was unavailable. Sign-out registered only the Web root.
  The driver left the actual navigation visible.
- The receipt heading did not expose a financial receipt identifier, download or separate entitlement marker.

These observations explain why the driver waits for served evidence and reports unavailable controls with
the actual URL, body or native refusal. The current suite owns its case list.

## Recorded typechecks

The earlier delivery notes recorded a local Web workspace typecheck at each revision below. None recorded
browser, screenshot or native acceptance from that compiler result. A fixture or review ID identifies what
to exercise. It carries no execution result.

| Recorded revision | Scope                                                |
| ----------------- | ---------------------------------------------------- |
| `68f16bf942b70`   | Fixed edition reader boundary                        |
| `1969959f6b609`   | Own Realm claim recovery                             |
| `328307222f071`   | Realm queue transport                                |
| `9d1414264d3e8`   | Moderation decision receipt and appeal               |
| `0c3bf9b180886`   | Exact revision image reader, 1,146 files in that run |
| `9e6297df56071`   | Reply upload recovery                                |
| `b3f924122fcd1`   | Realm publication Subject picker                     |

## Shell navigation

The public-render budget at `c64abe731c59e` counted three fixed destinations. The
[current sidebar](../src/shell/README.md#global-sidebar) has additional optional sections and private
windows. Count those separately from [the server-rendered shell](navigation.md).

## Collection producers

At `09980f12bfc83` the Collection workbench still needed native preview summaries, cover references,
presentation type and member facts, batch removal and transfer, and saved dynamic rules. A separate Like
or Report capability could not be inferred from a follow or pin. For current controls check
[Collection presentation](../../../docs/capabilities/library/collection-presentation.md) and
[the workbench](../src/library/collections/editor/README.md#collection-authoring-workbench).
Do not use the old list to decide whether a command is available.

## Board syndication

At `5eac6b7700a38` the documented `GET` and `HEAD /boards/<id>/atom.xml` behavior depended on current
anonymous visibility. The board and first newest page admitted up to 200 ordinary candidates plus five
pins. It sorted visible published openings by creation time and returned up to 20 titles, canonical links
and timestamps with `no-store`. Use [the current discussion routes](discussions.md) for Global and Realm
visits. [Author release syndication](../src/syndication/author-releases.server.ts) is a different feed.

## Realm review references

The board picker described at `c58416637154e` used a 250 ms debounce, 20-result Concept Scheme searches
and 20-result incoming `skos:inScheme` pages. Name filtering applied only to the loaded Concepts.
An empty local match could not establish that the scheme was empty. The native write rechecked membership,
the installed release, readability, lifecycle, admission and the saved head. The [current Realm setup](realm-management.md#realm-setup)
selects a Context. The old board controls and fixtures no longer describe that form.

The home presentation notes at `b34f0bd7c51ba` and publication notes at `4ca8688048624` compared
Lemmy's `crates/db_schema/src/source/community.rs` with Discourse's `app/models/category.rb`,
`app/models/group.rb` and `lib/guardian/category_guardian.rb`. The comparison distinguished reading
permission from posting permission. [Realm access](realm-access.md) and
[Realm management](realm-management.md) describe the service decisions used here.
