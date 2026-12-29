# Can a software release use the same index as a book?

[Current contract](../../architecture/scale.md#reusing-the-common-index)

2026-12-14 · Reviewed at `cfd91e21fe482` with bundled catalogue `1.0.21`.
[Architecture](../../architecture/scale.md#reusing-the-common-index) owns the decision.
[First public scope](../../products/scope.md#public-systems) owns availability.

A person should be able to find a screen reader by a shared Concept, distinguish its versions, rate
one release and discuss a review of that release. This checks whether the index can carry meaning from
one product into another. A successful book search or a fast page load alone cannot answer that question.

## What works across kinds?

The experiment compiled the bundled catalogue, checked its digest and ran two examples against all 41
concrete types. Each run used one type at a time. The last column repeats admission with Book and
SoftwareRelease together.

| Condition | Input accepted | Single type admitted, compiled and matched | Mixed admitted |
| --- | ---: | ---: | --- |
| Listed on platform P in market M | 21 | 21 | Yes |
| Classified with tag Concept C | 21 | 16 | Yes |
| Tag C after an in-memory change to the two software definitions | 23 | 18 | Yes |

The first two rows cover different sets of types. All 21 distribution cases, including Book, VideoGame,
SoftwareApplication and SoftwareRelease, matched P and M on the same statement and rejected P and M on
separate statements. This is a useful control for the [common distribution model](../../../packages/definitions/docs/software.md#platforms-and-distribution).

**The mixed query hides a gap.** The [filter](../../../packages/filter/src/filter.ts) admits a property
if any possible result type contributes the facet. Book supplies the tag facet. SoftwareRelease alone
returns `unsupported`. Five other types accept the tag as input yet lack it as a facet when queried alone:
`bf:Instance`, `rezics:AnimeRelease`, `schema:MediaObject`, `schema:MusicRecording` and `schema:MusicRelease`.
This finding concerns that specific typed condition. It does not establish the behavior of text search
or prove that every writable property should be a facet.

**The first software gap is in Definitions.** Neither [software type](../../../packages/definitions/catalogue/software.yaml)
declares a direct property targeting a Concept. Both inherit [distribution and copy support](../../../packages/definitions/catalogue/core.yaml).
Adding the existing `keywords` slot to their abstract base and the facet to both types in memory was
enough for both pure paths. Distribution stayed at 21. No Search code changed. Before adopting the change,
confirm the intended meaning of the [property](../../../packages/definitions/catalogue/classification.yaml),
which currently describes creative works, and its presentation. Joining a scheme, linking a broader
Concept and saying what a Concept stands for are different claims from assigning a tag to a release.

## What still depends on the target?

| User action | Evidence in the inspected revision | What remains to demonstrate |
| --- | --- | --- |
| Classify the release in the Wiki | Concept and ConceptScheme have identities. A tag points to a Concept. A [private or local assignment](../../capabilities/library/labels.md) has its own owner. | Select a cited statement on the exact release. Read it back independently, then find it with the same Concept ID in another language. Check the application and sibling release separately. |
| Rate the release | [Rating](../../../services/kernel/src/rating/votes.ts) resolves a [Semantic Subject](../../../services/kernel/src/semantic/adapters/rating-votes.ts). The [standard question](https://github.com/rezics/rezics-next/blob/fc6566211716783e69129908805c1fd44daef02b/services/kernel/db/rating/migrations/20261026175811_rating_votes.sql) asks about a work. The schema also permits a release question. | The inspected vote preflight checks units and resolves a target. It does not establish which questions apply to that type. Verify that a release question can be used and that an incompatible question cannot contaminate the work score. Check vote change, clear and separate [populations](../../../services/kernel/src/rating/docs/votes.md#questions-votes-and-populations). |
| Review in a Realm and reply | [Content](../../../services/kernel/src/content/commands.ts) fixes one Subject on a review. The [live review lookup](../../../services/kernel/src/content/live-review-read.sql) includes author and place. A review can cite a vote revision. A reply belongs to the thread. | Read the same review from its home and [Subject feed](../../../services/kernel/src/content/discussions-contract.md#subject-community-feed). Change the vote without silently rewriting the citation. Restrict the place and recheck both paths. |
| Find through a Zone and save in Library | [Zones](../../capabilities/zones/README.md) govern presentation. A [copy profile](../../../packages/definitions/docs/authoring.md#library-profiles) describes holdings. [Search](../../capabilities/search/conditions.md#one-request-and-configured-kinds) separates public projections from private producers. | When those sources are admitted, find the same release through the Zone and an authorized private view. Saving it must leave another account's hits, counts and order unchanged. A static route gives no evidence of enumeration. |

**One interface loses the distinction.** [Realm question management](../../../apps/web/src/ratings/question-management/page.tsx)
offers work, release, episode and character questions. In the [review composer](../../../apps/web/src/threads/review-vote-read.ts),
`readReviewRatingChoices` accepts only work questions in both the Realm and directory paths. A release
question therefore cannot be picked through these lists. This is a concrete limit on choosing a rating
to cite. It says nothing about posting a review without a score or reading an existing citation. If the
composer expands to other targets, it needs the applicable questions for that target. Simply removing
the filter would also expose unrelated questions.

There are two distinct reuse questions. Can a Realm host a review of a software release? Can the Realm
itself be the object under review? The first uses a Subject and a publication place. The inspected vote
and review paths require a Subject. They provide no general way to target an arbitrary native Realm, Zone
or Library object by its own ID. If that action is required, resolve the native identity through its owner
and exercise the existing capability against it. Creating a placeholder Subject or a separate Realm review
system would hide the missing contract. No general permission to review every resource follows from this.

## Smallest useful end-to-end check

Use one application, two releases and a book as a control. Use two accounts with different access.
Change only one release. Record the first step that fails for each kind separately, then repeat the
mixed request. Distinguish a missing declaration, an unsupported target, a denied action, an incomplete
projection and a complete empty result. Only the last establishes absence.

After the independent reads above, correct the tag and delay delivery of the earlier event. Then withdraw
the cited fact while a copy is stale. Check positive and negative results, order, counts and visible
evidence against [current disclosure](../../capabilities/search/filtered-lists.md#meaning-and-indexed-observations).
An older delivery must never restore withdrawn information. The sibling release and unrelated private
holding should remain intact. Measure publication work per edit, recovery time and the number of owners
requiring manual repair. These checks would expose the operational cost of sharing a fact across surfaces.

## Reproduce the definition and filter experiment

From the repository root, run the embedded JavaScript against the checked-out definitions.
Compare counts only with the same catalogue revision as the study.

```sh
bun -e "$(sed -n '/^```js$/,/^```$/p' docs/research/index/shared-index.md | sed '1d;$d')"
```

The candidate changes only the strings returned by `bundledSources()`. UUIDs are placeholders.
Input validation returns target obligations for later
resolution. Matching uses synthetic complete examples. No live target, grant, write, index publication,
database query, rating, review or browser journey was exercised.

```js
import { bundledSources, bundledDigest } from './packages/definitions/src/bundled.ts'
import { compileCatalogue } from './packages/definitions/src/compile.ts'
import { releaseDigest } from './packages/definitions/src/portable.ts'
import { checkSubjectInput } from './packages/definitions/src/validate.ts'
import { parseFilter, validateFilter } from './packages/filter/src/index.ts'
import { compileFilter } from './services/kernel/src/search/filter.ts'
import { holdsCurrentStatements } from './services/kernel/src/search/current-leaf.ts'

const a = '0193cb00-0001-7000-8000-000000000001'
const b = '0193cb00-0001-7000-8000-000000000002'
const otherPlatform = '0193cb00-0001-7000-8000-000000000003'
const otherMarket = '0193cb00-0001-7000-8000-000000000004'
const part = (id, content) => ({ property: { id }, value: { type: 'value', content } })
const sources = bundledSources()
const base = await compileCatalogue(sources)
if (releaseDigest(base) !== bundledDigest) throw Error('Baseline differs')
sources.schemas['core.yaml'] = sources.schemas['core.yaml'].replace(
  /(  DistributableSoftware:[\s\S]*?      - distributedOn\n)/, '$1      - keywords\n')
sources.schemas['software.yaml'] = sources.schemas['software.yaml'].replaceAll(
  'facets: distributedOn', 'facets: distributedOn keywords')
const tag = 'schema:keywords'
const market = 'rezics:market'
for (const release of [base, await compileCatalogue(sources)]) {
  console.log(release === base ? 'baseline' : 'candidate')
  for (const property of ['rezics:distributedOn', tag]) {
    const listing = property !== tag
    const statement = { ...part(property, a), qualifiers: listing ? [part(market, b)] : [],
      references: [{ parts: [part('schema:url', 'https://example.org/')] }] }
    const condition = { property, in: [a], ...(listing && { qualifiers: [{ property: market, in: [b] }] }) }
    const plan = types => {
      const f = parseFilter({ and: [{ type: { in: types } }, { statement: condition }] })
      if (validateFilter(f, release).length) return null
      const { leaves } = compileFilter(f, { prefix: 'audit' })
      return leaves.find(x => x.facet === 'statement')
    }
    const writable = [], typed = []
    for (const type of Object.keys(release.types)) {
      const input = { type, labels: { en: 'Sample' }, statements: { [property]: [statement] } }
      if (!checkSubjectInput(input, release).violations.length) writable.push(type)
      const leaf = plan([type])
      if (!leaf) continue
      const fact = (value, area) => ({ property, value,
        qualifiers: listing ? [{ property: market, value: area }] : [] })
      if (holdsCurrentStatements([fact(a, b)], leaf) !== true ||
          holdsCurrentStatements(listing ? [fact(a, otherMarket), fact(otherPlatform, b)] : [fact(b, b)], leaf) !== false)
        throw Error(type)
      typed.push(type)
    }
    console.log(property, { writable: writable.length, typed: typed.length,
      missing: writable.filter(t => !typed.includes(t)), software: typed.filter(t => t.includes('Software')),
      mixed: !!plan(['schema:Book', 'rezics:SoftwareRelease']) })
  }
}
```
