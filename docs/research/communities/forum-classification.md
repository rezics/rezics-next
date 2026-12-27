# Can a community use one index for sections and tags?

[Current contract](../../realm-classification.md) · [Replacement assessment](forum-replacement.md)

One list can present both choices if the query keeps their meanings separate. Equating
a section and a similarly named tag loses discussions in both directions. A complete
forum replacement also needs a way to classify, move and return to a discussion.

## A public example

On 27 December 2026 a signed-out reader opened the OpenAI Developer Community
[Categories](https://community.openai.com/categories) and [Tags](https://community.openai.com/tags)
and followed the links below. Compare the first 30 rendered topic rows per view using
topic IDs, section paths and displayed tag links. These were separate, changing windows.
They show counterexamples to equivalence. They cannot estimate overall prevalence.

| View | First 30 rows |
| --- | --- |
| [ChatGPT](https://community.openai.com/c/chatgpt/19) | 16 directly in the parent, 13 in Feature requests and one in Bugs |
| [ChatGPT → Feature requests](https://community.openai.com/c/chatgpt/feature-requests/24) | Nine with the tag `feature-request` and 21 without it |
| [feature-request](https://community.openai.com/tag/feature-request/213) | 18 in that child and 12 elsewhere across eight section paths in total |
| [Section and tag together](https://community.openai.com/tags/c/chatgpt/feature-requests/24/feature-request/213) | All 30 matched both conditions. Twelve IDs appeared in neither single-filter window. |

Even combining both loaded windows could not fill the intersection. Reproduce the
distinction with three synthetic discussions in the [acceptance example](../../areas/content/classification.md#one-list-many-views).
Do not rely on a changing public topic or its order for a regression fixture.

## Which behavior matters?

Inspected [Discourse source](https://github.com/discourse/discourse/tree/0251c030af58829c98771eb4434427f2b7f71fde)
at `0251c030a` under [GPL-2.0-or-later](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/README.md#copyright--license).
These observations describe behavior. No upstream implementation or assets are included.

- [Topic](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/app/models/topic.rb#L257-L280) has one category and a set of tags.
  [Category permissions](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/app/models/category.rb#L393-L402) distinguish seeing,
  replying and starting a topic. [Tag validation](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/lib/discourse_tagging.rb#L76-L111)
  can require values or restrict combinations.
- [Categories](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/frontend/discourse/app/components/discovery/categories-display.gjs#L16-L69)
  can emphasize subcategories or recent topics. [Tags](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/frontend/discourse/app/templates/tags/index.gjs#L117-L158)
  gives readers another way to locate a value. Its [counts](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/app/models/tag.rb#L209-L215)
  depend on visibility and settings.
- The [tag route](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/frontend/discourse/app/routes/tag/show.js#L111-L157) can use the same
  [list](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/frontend/discourse/app/templates/discovery/list.gjs#L24-L77) as a category.
  The query applies [category scope](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/lib/topic_query.rb#L840-L881) and
  [tag selections](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/lib/topic_query.rb#L1368-L1438) on the server.
  This permits a common result row while retaining independent selectors.

## Where the REZICS reader stopped

At [80bcdbf967](https://github.com/rezics/rezics-next/tree/80bcdbf96701676f6fb344e308a5ac1a2ae61eea)
the Web fixture at 390 and 1280 CSS pixels showed a catalogue category over published
Subjects. Selecting Works left the Realm discussion links intact. The Tags view required
sign-in and its own grant. With admission, the selected tag survived directory paging.
Starting a discussion from there carried the Realm and left the tag unselected.
Those fixtures show navigation. They provide no evidence of live grants or database cost.

An isolated exercise of the [reader at that revision](https://github.com/rezics/rezics-next/blob/80bcdbf96701676f6fb344e308a5ac1a2ae61eea/services/kernel/src/content/realm-thread-tags.ts#L84-L190)
substituted ordered candidates and current disclosure decisions. Follow all returned
continuations and compare with the known eligible rows. Keep one current opening per
directory key except in the last case.

| Ordered input | Eligible | Reached |
| --- | --- | --- |
| Nine current tags | 9 | 6 then 3 |
| Nine tags, two stale in the first eight | 7 | 6 with no continuation |
| Fourteen current discussions | 14 | 12 then 2 |
| Fourteen discussions, one stale in the first thirteen | 13 | 12 with no continuation |
| One tag with only its eighth opening current | 1 | Absent from the directory, present by direct selection |

The reader required visible lookahead for a continuation. The last row also shows why
fixing only the outer cursor would be insufficient. The witness search within one value
has its own stopping point. These cases establish a failure mode for complete traversal,
without measuring frequency or latency.

## Replacement boundary

The installed [linked reader](../../../services/kernel/src/content/realm-discussions-contract.md#linked-discussion-subjects)
now tracks both the Subject directory and remaining witnesses. The
[managed reader](../../../services/kernel/src/content/realm-discussions-contract.md#combine-filters)
can intersect Realm choices with one original opening Subject before paging. Public browsing
has a separate, initially closed exposure. The examples above describe the earlier failure
and retain the decisive cases for the new readers.

Read the [workflow comparison](forum-replacement.md) before proposing a forum rollout. Email,
plugins, inbound link preservation and historical moderation
records require separate review for a specific migration.
