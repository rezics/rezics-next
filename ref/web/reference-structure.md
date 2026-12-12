# Where readers, managers and authors enter

Browser review on 2026-12-12. The REZICS observations use English Storybook fixtures at 1440 × 900 and
390 × 844. The source comparison uses `53fd26db2d778`. The deployed build revision, live account permissions
and native data were not verified. These observations describe the starting point.
See the [workspace guide](rezics-structure.md) for current decisions and the
[journey inventory](route-inventory.md) for regression checks.

At this revision, 194 TypeScript files under `apps/web/src/routes` match `create(File|LazyFile)Route\(`.
There are 590 `*.stories.tsx` files under `apps/web/src`. Neither count measures unique pages or completed
journeys. One route can serve several tasks and several stories can exercise the same page.

## Observed pages before the rebuild

| Entry and viewer | What comes first | What the next step exposes |
| --- | --- | --- |
| [Accounts](https://storybook.rezics.com/?path=/story/pages-account-accounts--signed-in), signed in | Personal identity, three equally styled links, organizations, then responsibilities. The phone stacks the three links before the first organization. | Personal verification, reviewing other applications and preferences compete for priority. The [story](../../apps/web/src/stories/account/account-access/accounts.stories.tsx) requires the review link. Its loading, denied and unavailable examples use another component. |
| [Realm Settings](https://storybook.rezics.com/?path=/story/realms-readers-across-languages-settings--manager), manager | Public banner, identity, membership and seven links, then Settings, Home, reports and tools. The links wrap onto two lines on the phone. The first phone screen ends before the appearance form. | [Manager assertions](../../apps/web/src/stories/realms/readers-across-languages/readers-across-languages-settings.stories.tsx) require Settings in public navigation. A separate member case expects it hidden. The current markup already uses links. Changing ARIA roles alone would leave the same problem. |
| [Categories](https://storybook.rezics.com/?path=/story/realms-readers-across-languages--categories), guest | Same banner and links, then Characters with one example, The fox. | [Home](../../apps/web/src/community/realm-community/feed.tsx) offers Categories after an incomplete discussion preview. [Categories](../../apps/web/src/community/realm-page.tsx) leads to Characters. Someone looking for the next discussion loses the thread list. |
| [Tags](https://storybook.rezics.com/?path=/story/realms-readers-across-languages-tags--directory), guest fixture | Flat list with exact counts and count/name sort. The list becomes one column on the phone. | The [example data](../../apps/web/src/stories/realms/readers-across-languages/readers-across-languages-tags.stories.tsx) and [native result](../../services/kernel/src/content/README.md#realm-discussion-tags) differ in audience, completeness and count precision. |

## Outside references

The two LINUX DO pages were open in a signed-out desktop browser at 2320 × 1311. The header offered Log In.
These observations cover the visible directories. Phone behavior, signed-in states, empty results and return
position on that site remain unverified.

- [Categories](https://linux.do/categories) pairs a scannable category directory with a separate Latest stream.
  Entries have a visual marker, name, description, optional subcategory links and posting rate. Topic rows
  have an author image, title, category, tags, activity and time. A reader can pick a place or go straight to
  a conversation. The two lists do not imply that a topic on the right belongs to the category on the left.
- [Tags](https://linux.do/tags) offers count and name order above named groups. Linked labels and adjacent
  counts fit in a compact grid. The same tag can occur in several groups. Preserve one identity per term.
  A label should still work without a count. Avoid copying that site's categories or treating a Realm's
  catalogue as a list of posting destinations.
- [Goodreads](https://www.goodreads.com/book/show/157993.The_Little_Prince) links discussions and questions
  separately from the book. Its [questions page](https://www.goodreads.com/book/157993/questions) names the
  book, invites a question and separates answered and unanswered entries. [Douban Books](https://book.douban.com/subject/1084336/)
  previews short comments, reviews and a forum in the book page. Both give a reader a useful starting point
  before asking them to leave the work. These were desktop observations without submitting a question.
- [GitHub Discussions](https://github.com/orgs/community/discussions/categories/codespaces) keeps a selected
  category visible beside the matching conversations. [Discourse Meta](https://meta.discourse.org/categories)
  gives categories named destinations. Keep the place visible when a reader narrows the list.
- [YouTube Studio](https://support.google.com/youtube/answer/2673341?hl=en-WS) connects recent publications,
  unanswered comments and performance. [Reddit Mod Insights](https://support.reddithelp.com/hc/en-us/articles/15484468824980-Mod-Insights)
  separates community activity from reports and removals. These are help-page observations. The useful
  distinction is whose decision a measure informs. A creator revisits a work. A moderator opens a queue.
- The [WAI-ARIA tabs pattern](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/) describes panels that alternate
  in place. The [GOV.UK design system](https://design-system.service.gov.uk/components/tabs/) discusses
  repeated tasks and content hidden behind tabs. REZICS owns the [placement rule](../../docs/development/feature-design.md#information-placement).

The earlier [20-product comparison](../../docs/research/subject-page-ia-current.md#comparative-product-evidence)
includes Douban Books, Bangumi, Bilibili, Qidian and Goodreads. It supports short previews with routes to deeper
material. The [community comparison](../../docs/research/community-platform-comparison-codex.md#who-manages-what)
distinguishes local authority from site staff. These studies cover different tasks and include access limits.
They supply no usage percentages for the proposed navigation.

## Source precedents

The [previous codebase](https://github.com/rezics/rezics/tree/95167ceab7173dc1c5fb0ee70568c5c95f1dba8d)
was read locally at that revision (AGPL-3.0 license text). Under `apps/web/features/`,
`realms/realm-settings-workspace.tsx` filters section links by capability,
`settings/components/settings-workspace.tsx` supplies a return destination and
`create/pages/studio-overview-page.tsx` separates recent workspace items from contributions. Retain those
distinctions. Recording the author's last visit could support resuming work, but says nothing about the audience.
The proposal uses the current [shell](../../apps/web/src/shell/README.md#current-workspace-navigation)
and current permission owners. No implementation was copied.
