# Page data check

A page can be empty because the reader omitted data, the API returned nothing
or the source fixture is missing. [The checker](../page-data-check.ts) compares
each browser section with the request its reader uses. Only a declared SQL
probe can establish a missing seed.

## Compare a visit

Start with a page outcome in the [Storybook coverage map](../../apps/web/.storybook/coverage/README.md).
Follow its route, viewer and selected tab into the reader. In the
[manifest](../page-data-sections.json), pair the rendered rows with the same
native request, response field and authority. The check compares presence.
Use the story and reader to review identity, order, wording and interactions.

| Storybook visit | What to compare |
| --- | --- |
| [Home](../../apps/web/.storybook/coverage/discovery.md#home) | Compare the [feed request](../../apps/web/src/features/pages/home-feed-read.ts) with Discover, then select Following as a member. Catalogue fallback is a different outcome. |
| [Root shell](../../apps/web/.storybook/coverage/accounts.md#root-shell) | Locate Library in the primary links and Collections in the opened Account menu. Exposure returns [operation groups](../../apps/web/src/kernel/exposure.ts). |
| [Search](../../apps/web/.storybook/coverage/discovery.md#search-results) | Compare hits and kind shortcuts from one [discovery response](../../apps/web/src/search/search-request.ts) per visit. |
| [Public directory](../../apps/web/.storybook/coverage/collections.md#public-directory) | Use the [Collection filter and order](../../apps/web/src/search/public-collection-directory/request.ts) and count only directory entries. |
| [Library](../../apps/web/.storybook/coverage/library.md#library-overview) and [Following](../../apps/web/.storybook/coverage/library.md#following) | Compare tracked entries in shelf order and follow targets on their own page. These member reads have distinct scopes. |
| [Subject](../../apps/web/.storybook/coverage/subjects.md#subject-by-id-and-slug) | Open release and rating disclosures on the overview. The rating picker excludes the global baseline. Compare [named views](../../apps/web/.storybook/coverage/subjects.md#named-subject-view) with the selected [profile node](../../packages/composition/profiles/platform.json) or [discussion page](../../apps/web/src/features/pages/subject-discussion-read.ts). |

Set `subjectView` on a section to visit a named view for the same seed, for
example `credits?node=credit-schema-author`. Overview fragments stay on the
overview. Sections at the same address share a browser visit. Identical
passive requests share one response within that visit. Set `native.publicRead`
when the reader fetches public data even in a member browser. A missing
response field is an API error unless the requested property is absent from
a valid Subject statements map.

## Run against the right database

Start with [the local stack](../../docs/development/local-stack.md) and the
[cross-media seed](../datasets/cross-media-seed.ts) used for that database.
Run from the repository root in the [approved environment](../../docs/development/verification.md#check-placement).

```sh
bun scripts/page-data-check.ts --base-url <web> --kernel <kernel> --seed-artifact <file>
```

| Input | Selection |
| --- | --- |
| `--base-url`, `--kernel` | Required Web and Kernel origins. |
| `--manifest` | Defaults to [page-data-sections.json](../page-data-sections.json). |
| `--seed-artifact` | Defaults to `../page-data-stack/.temp/cross-media-seed/result.json` relative to the repository root. |
| `--database-url` | SQL connection. Otherwise uses `DATABASE_URL`, then `services/kernel/.env`. |
| `--auth-origin` | Local sign-in origin, overriding `AUTH_ORIGIN` and the default `http://127.0.0.1:4200`. |
| `--storage-state` | Browser state for the member persona. |
| `--member-token` | Member Kernel bearer. Otherwise checks `PAGE_DATA_CHECK_MEMBER_TOKEN` or local sign-in. |
| `--invocation` | Invocation label for the report. |

Keep credentials and session material private. Bind each seeded page by its
declared provider source key and expected native Type. The checker reads
`readings` and VNDB tag bindings under `publicTags.currentBindings.concepts`.
One resolved Subject ID drives the browser route, native request path and body
and SQL parameters. Missing, malformed, ambiguous or wrong-Type identities leave
all affected probes unrun. The evidence records provider, source key, expected
Type, artifact and reason. Treat this as unavailable evidence, never a product 404.

## Read the result

Each output row starts with `page persona section CLASS`. Exit 0 means a complete
run without defects, 1 means at least one defect, and 2 means an incomplete
otherwise clean run or an invocation failure. Missing evidence cannot certify a
pass. The seeded full manifest is expected to complete in under five minutes.

| Class | Interpretation |
| --- | --- |
| `DATA` | The native response has data and the settled reader renders it. |
| `EMPTY` | Both are empty and no declared SQL check proves an expected seed missing. |
| `UNAUTHORIZED` | An explicit unauthorized state, including anonymous 401/403. |
| `UNAVAILABLE` | A native `index_not_ready`, preparing or unavailable state, unobserved reader, pending work or unavailable evidence. |
| `API` | Native request or serialization error, authenticated 403, or rendered data despite an empty native result. |
| `WEB` | A successful native response contains relevant data and the settled reader is empty. |
| `SEED` | Both sides are empty, the manifest declares an expected relation and its matching read-only SQL count is zero. |

A candidate count alone cannot prove an API defect. A missing SQL observation
cannot prove a seed defect. Collection discovery uses collection kind, limit 24,
`collectionDirectory: { order: "recent" }` and no `kindPage`. Failed HTTP reads
retain a bounded problem code or constrained validation pointer if available.

## Diagnose a reader timeout

Navigation waits for a committed document, then a shared reader deadline covers
redirect settlement, transient execution-context recovery and all sections on
that page. The defaults are five seconds for navigation and requests, 2.5 seconds
for the reader and five seconds for SQL connection, query and statement limits.
Each observation uses the current main document’s query-free URL and
`performance.timeOrigin`. Unrelated preparation text and delayed resources need
not block a settled section.

- A settled empty reader records `browserProbe=run` and `reader=empty`.
  `browserProbe=unrun` leaves the reader unobserved. Check the timeout, missing
  section, busy reader, context replacement or lost target reason. Native and
  SQL probes still complete independently.
- `independentNative=unsettled` means the independent native request yielded no
  HTTP response. A native 200 does not establish that the browser action started.
  The action can be unstarted, started, settled or failed.
- `browserServerFn` counts same-origin request starts, HTTP responses, completed
  or failed transports and pending requests without retaining URLs or payloads.
- Home’s `data-home-feed-mounted` becomes true when the client effect reports
  its mount. False means the notification was not observed. An absent marker
  leaves mount status unknown. Treat a missing selected section as a selector
  mismatch only after a true marker.

## Diagnose member access

Browser sign-in waits for the issuer document, the visible email, password and
Sign in controls, the callback redirect, the Web session cookie and the visible
account control. Main-document observations include status, origin and path.
Redirect queries and underlying errors could contain authorization operands and
are omitted. Diagnose the observed stage before attributing failure to a server
hop or asset.

For member Home, following feed, follows and Library shelf reads, preflight the
required scope claims. Kernel still validates the bearer. Without a supplied
bearer, the checker uses the existing local Website key in
`.temp/local-stack/keys.json`, persona sign-in and the installed
`rezics-website` authorization-code client with PKCE S256 and ES256. The API
resource comes from `AUTH_AUDIENCE` or Kernel’s local environment and defaults
to `https://api.rezics.test` locally.

Only request `feed_item:list`, `follow:list`, `library_entry:list` and
`progress_session:list` as needed. An identity-only login token lacks these
scopes. Never enlarge a client, consent or grant for a check. Missing key,
registration, consent or scope leaves those probes unrun with
`member-authority-unavailable` and an incomplete run. Do not retry anonymously.
A scoped bearer’s actual 403 remains an API result. Other authenticated native
reads retain their identity token path. Browser sign-in remains independent. See
[Access](../../services/kernel/src/access/authorization-contract.md#grant-rule),
[Accounts](../../docs/capabilities/accounts/access.md#effective-permission) and
[Auth’s Website client](../../services/auth/website.md#website-client).

[Focused Chromium fixtures](../page-data-check.test.ts) exercise redirects,
reader state, pending browser calls, missing mounts and member sign-in. The
selection `bun test scripts/page-data-check.test.ts --test-name-pattern 'member browser'`
holds an issuer script pending while exercising the visible form and returned
session. It creates no seed, database or native grant. A live stack requires
independent evidence.
