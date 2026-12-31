# Open a result in Web

Use `rezics_view` from the [CLI, MCP or SDK](README.md) with the `api` topic. It prepares one
destination offline. The person chooses whether to open it. Access, current availability and
every change remain with the Website and signed-in viewer.

The operator can supply the main Website as `REZICS_WEB_ORIGIN` or SDK option `webOrigin`.
Use a canonical HTTPS origin. Local development also accepts HTTP on localhost, 127.0.0.1
or [::1]. Keep credentials, paths, query strings and fragments out of this setting. The result
includes `path`, `review` and, only with this setting, `url`. Without it, give the site-relative
path to the trusted host. Never infer a domain from the Kernel or a returned record.

Use only identities already verified as publicly disclosed and filters the reader has chosen
to put in a link. The offline schema checks the shape of an ID. It cannot establish its
visibility. A private search result, shelf or Collection read alone is insufficient. Keep
private work in the same trusted session, including selections and the order of recommendations.

## Compare two public editions

Use the two confirmed **edition** Subject IDs in the requested order. Avoid substituting a
shared work ID. For example, with `LEFT` and `RIGHT` set by the host after public inspection,

```sh
export REZICS_AGENT_TOPICS=api
echo '{"tool":"rezics_view"}' | bun examples/agents/cli.ts rezics_capabilities
jq -cn --arg left "$LEFT" --arg right "$RIGHT" \
  '{locale:"en", target:{kind:"compare",left:$left,right:$right,view:"different"}}' |
  bun examples/agents/cli.ts rezics_view
```

The [comparison](../../apps/web/src/features/catalogue/subject-comparison/address.ts)
supports `all`, `different`, `shared` and `single`. Recheck the selected identities and current
facts there. To reopen the first page of a public search for French editions with Japanese
labels preferred over English, use

```sh
echo '{"locale":"en","target":{"kind":"search","typeId":"bf:Instance","languages":["ja","en"],"resourceLanguages":["fr"]}}' |
  bun examples/agents/cli.ts rezics_view
```

The search admits `schema:Book`, `schema:BookSeries` and `bf:Instance` with optional
`sort:"rating"`. Choose the page locale and each language from the eight Website locales.
`languages` orders display preferences. `resourceLanguages` applies a language facet to the
resources. These refinements can need additional Search grants.

For the [public character bands](../../docs/capabilities/search/conditions.md#book-character-bands)
use `typeId:"schema:Book"` with `characterBands` and optional label languages. For example,
`["under-100k","1m-plus"]` keeps the two ends of the range. This form excludes resource
filters and sorting. Enter other criteria in Search. Never silently drop a criterion when
giving someone a link.

## Check evidence

Each row gives fields inside `target`. Use the same top-level `locale` as above.

| `kind` | Public selection |
| --- | --- |
| `subject` | `subjectId` for the canonical overview |
| `graph` | `subjectId`, optionally `direction` (`in`, `out`, `both`), `depth` (1 or 2) and `node` for the selected Subject |
| `sources` | `subjectId`, optionally `observation` with both `provider` (`vndb` or `bangumi`) and the exact `digest` |
| `lists` | `subjectId`, optionally `order` (`popular` or `recent`) for the public directory |
| `collection` | `collectionId` of a public list |
| `publication` | `documentId`, `revisionId`, `publicationId` and `sourceSha256` from the same public `knowledge_get` document |

A publication link pins the exact source revision and publication. Keep the disclosed body
digest and copy projection digest out of this field. If the exact read is unavailable,
stop and review the current disclosure. A live replacement requires a new choice.

## Return a chapter plan to Lists

Start from [Download plan](../../apps/web/src/library/collections/plan/save.tsx) after the
reader selects public chapter placements. A personal assistant can propose reordering these
placements locally. Keep the source file and result in a private workspace. The following
example uses two entries in an approved file and proposes the second before the first.

```sh
jq -ce 'select(.format == "rezics.reading-plan/1" and (.plan | length) == 2) |
  {locale:"en",target:{kind:"reading_plan",plan:[.plan[1],.plan[0]]}}' "$SOURCE_PLAN" |
  bun examples/agents/cli.ts rezics_view
```

Keep the returned `file` object separate from `url`. Offer only that object as a UTF-8 JSON
file to the reader. In **Lists → Open a reading plan**, select the file, check the order,
sign in and choose **Review plan**. The [native importer](../../apps/web/src/library/collections/plan/import.tsx)
checks current placements. Saving a private list is a separate decision.

The file holds 1–13 ordered entries, including deliberate repeats. Each entry carries a
chapter `subjectId` and a `destination` with its `context`, `holderId` and placement `statement`.
Preserve the optional `series` and `origin` references and the pair `language` and
`languageStatement`. Never invent a missing placement from a title. The separate
[`reading_plan` tool](README.md#pick-a-book-with-a-personal-agent) proposes book selection
criteria. Those criteria cannot be imported as chapter coordinates.

## Resume private work

Use a target with only `kind`. **Read next** (`read_next`), **Bookmarks** (`bookmarks`),
**Journal** (`journal`) and **Studio** (`studio`) start on their ordinary pages. Select the
private item there. For `library_operation`, return to Library and use the private
operation details link from the original result to review the phase, deadlines and outcomes.
A missing receipt leaves the outcome unresolved. Do not resubmit an uncertain change.
These links carry no account, private record, task ticket, cursor, grant or confirmation.
