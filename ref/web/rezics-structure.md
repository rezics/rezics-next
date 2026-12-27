# Rebuilding Web around the next action

This guide applies the [placement rule](../../docs/development/feature-design.md#information-placement)
to the [observed pages](reference-structure.md). The [journey inventory](route-inventory.md) maps the wider
Web surface to the people who use it. The [product overview](../../docs/README.md) describes the objects they
work with. Each feature owns its read and action rules. The [release gates](../../docs/scope.md) still apply.

## The first review

Open the same Realm as a reader, a moderator and an organizer. The reader can reach discussion four.
The moderator can open an assigned queue without passing through appearance settings. The organizer can
change a rule, check the result on the public page, then return to unfinished work. Those three walks test
placement, discovery, authority and return. Check each walk before changing the navigation.

### Page layout

| Entry | First screen on desktop | First screen on a phone |
| --- | --- | --- |
| Account menu → Accounts | Current identity and personal settings, then a directory of organizations and operated accounts. Each row gives identity, relationship and an explicit destination when permitted. | Compact identity and settings link, then the first actionable row. Keep the relationship with the row. Move exceptional explanations next to the affected account. |
| Account menu → Settings | Current account, section rail and one focused form. Keep Reading, Display, Notifications, Privacy, Profile, Public activity, Verification and Account deep links. Security opens the existing Auth destination. | The section menu opens beside the current heading. Reopening a visited section restores the same viewer's draft. |
| Realm home | Compact public identity, join/follow and start discussion, then a readable discussion list. About and rules sit beside it. Show useful catalogue and publication previews with links to their full pages. | Put the discussion list directly after the identity and actions. Offer rules and discovery from named links. Keep first participation possible without hover. |
| Realm → Manage Realm | Replace the banner and public links with a small Realm identity, return link, dedicated navigation rail and the selected task. Overview starts with actionable work. | Show the Realm, section menu, return and first action. Closing the menu preserves the current form. |
| Create or account menu → Studio | Resume an exact draft or start a work, then recent works with publication state, last change when known and next action. The editor takes over the main canvas when opened. | Start with Resume or Create. Open the outline from the workspace menu and return to the same chapter. |

Use one [shell navigation host](../../apps/web/src/shell/README.md#current-workspace-navigation). In a dedicated
workspace the local rail replaces the browsing list. Keep a short way out and a consistent
account control. Avoid two competing sidebars. Preserve the current shell in reading mode. Use the
[shared rows, menus, forms and disclosures](../../packages/ui/docs/overlays.md#navigation-selection-and-working-context).
The route owns unsaved state above the responsive navigation. Only the selected section starts its detailed read.

### Accounts and identity

Keep `/accounts` as a directory. Personal verification belongs with the person. Give authorized reviewers a
separate Review entry using the reviewer decision. The [inventory](../../apps/web/src/accounts/management/data.ts)
alone does not supply it. Preserve the existing verification-page path to review. A user with no organizations
or responsibilities still has a useful account page. Show creation only when available.

At five or more loaded rows, let a reader find a visible name or handle across both lists. Jump to the
particular role and occurrence so a repeated account keeps its direction and its available actions.
Keep organization and responsibility paging independent. Preserve pending transfers and deletion blockers on
the affected rows. A membership label never grants management. Open the [current target](../../docs/accounts.md)
before presenting its commands. Do not imply that opening an organization signs the reader in as that organization.
Leave credentials, connected applications and automation management with their owners.

### Realm operations

Both public Realm addresses open the same signed-in workspace at `/realms/$id/manage`. Its `section`
parameter selects the task. [Management navigation](../../apps/web/src/community/realm-page-lifetime.md)
rechecks each grant on entry. Managers can use Manage Realm. A reviewer who can only act on reports can
open the relevant queue directly. A reader can still report a problem from the public page.

| Section | Decision and destination |
| --- | --- |
| Overview | What needs attention? Open the permitted reports queue, next reading event or unfinished setup. Use direct links when no trustworthy total exists. With no work, offer View Realm. |
| Community | Review membership, bans and access from separate destinations. Keep current permissions on each command and pending case. |
| Moderation | Reach the relevant reports and appeals within the current Realm and return to the same queue after review. Respect the existing workbench scope. |
| Publishing | Manage the reading schedule, selected publications and rating questions where admitted. Link to the owning editors. |
| Insights | Inspect activity and open the matching time window or queue when supported. |
| Settings | Give appearance and rules focused forms. Separate destructive lifecycle actions from routine saves. |

Check setup, bans, reports, roster and resource access independently. A queue grant must never start a setup read.
Keep [current visit and recovery behavior](../../apps/web/src/community/realm-page-lifetime.md) across the move.
Return to the original address, locale, list and opener if still valid. Direct visits have a safe View Realm link
when readable. My Realms lists memberships. An exhaustive managed-Realm switcher needs a separate authorized
inventory that includes non-member operators. Until then enter from each eligible Realm.

### Two uses of Questions

A reader who wants to ask about a chapter starts beside the [Discussion preview](../../docs/catalogue/community.md#subject-discussion-and-questions).
The link opens the questions in that Subject's feed. The reader can still share the filtered address.
A Realm manager who sets a scoring criterion uses Publishing and opens `/realms/$id/questions`. Returning
to the editor after a refusal must preserve the proposed wording for the same authorized manager.
Test the [reader feed](../../apps/web/tests/subject-community.test.ts) and the
[editor lifetime](../../apps/web/tests/question-management-lifetime.test.tsx) separately.

### Studio

Authors enter the creator center in [Studio](../../apps/web/src/studio/workbench.md#writing-workbench).
Group Overview, Works, Drafts, Publication history, Insights and Replies to my writing. Separate device-only work from
account drafts. Link `/drafts` and the [Book inventory](../../apps/web/src/studio/works.md#hosted-author-inventory)
without implying a partial list covers all homes. Offer creation on a confirmed empty list and a local retry on
failure. A work opens its own outline, editor, revision comparison and preview. After an explicit release, open
the exact published chapter as a reader. Return to the author's selected draft. A public profile is a separate
destination. Sales, payouts and gated formats stay under their existing scope.

## Discovery

**Find an encyclopedia entry.** In Discover, open [Encyclopedia](../../apps/web/src/features/catalogue/README.md#encyclopedia).
Readers can look up an entry by name, inspect the public selection and open the corresponding discussion.
Contributors can check the history against current proposals, inspect a cited field and compare Global with
the selection in a particular Context. From the encyclopedia an author can also review
[withdrawn proposals](../../docs/catalogue/text.md#prepare-and-recover-an-authored-contribution)
and check the restore deadline for each one. The import queue is scoped to a source and a Context. Don't use its
counts as an estimate of pending contributions across the encyclopedia.

1. **Continue a discussion list.** After the three-item home preview,
   offer All discussions in the same Realm, with newest and hot order, continuation, exact thread links and
   return to the same result. Reuse the row design from [Global](../../apps/web/src/threads/publication-discussions.ts).
   Its loader deliberately accepts only Global. Bind the Realm reader to its own publication place and recheck
   each returned item. A denied or unavailable Realm never falls back to Global.
2. **Browse by category.** Place categories beside Latest in this Realm. Use a name,
   brief purpose, representative Subjects and a follow action where supported. The phone stacks the directory
   before Latest. On a long shelf a reader can jump by title, open the entry or go straight to the discussion
   in this Realm. Both paths lead back to the selected row. Share the category without a paging cursor.
   The [directory](../../apps/web/src/community/realm-catalogue-navigation.md#realm-discussions-and-categories)
   covers Characters, Works and Concepts. Keep Latest usable when the selected category is empty or unavailable.
   Leave the discussion list available in Realms that have yet to choose an encyclopedia Context.
3. **Browse by tag.** Start with the [admitted Concept directory](../../services/kernel/src/content/realm-discussions-contract.md#realm-discussion-tags).
   A tag opens matching discussions here. A distinct link can open the Concept itself. Retain independent
   directory and result cursors, restart expired selections explicitly and label lower bounds as “at least”.
   A previous page is available only on a path the reader followed. Turning back one list preserves the other.
   A reader can filter names on this page or look up another Concept. Check the chosen Concept against the
   current Realm before displaying a tag or matching discussion. Keep group labels and directory-wide sorting
   for a source that provides them. Never rank a six-tag window as the complete directory.

Keep Global, the Realm directory, [Zone filters](../../docs/zone-sections.md#discovery-sources) and private
Library labels distinct. Cross-Realm tag rankings, a combined category and tag query, and category-specific
posting rates need new definitions and reads. Avoid converting categories into posting permissions.

## Data that changes a decision

Start with current state. Show a disclosed member total, publication status or reaction summary where available.
Unknown, partial, delayed and withheld values have different meanings. Use zero only for a confirmed zero.
Keep [private follower counts](../../docs/library/private-follow-counts.md) separate from membership and readership.

| Question | Available evidence and next action |
| --- | --- |
| What did people start discussing here? | [Discussion activity](../../apps/web/src/insights/participation/README.md) counts disclosed opening posts by first publication, including a pin only once on the page. Managers can open the conversations. Replies, private drafts, joins and departures are outside this measure. |
| How many people follow the Realm? | Manage Realm → Insights → Realm followers opens a private total for this Realm. Library checks access again and keeps the manager's own following count separate. |
| What needs a moderator? | [Report insights](../../apps/web/src/insights/README.md) separates filings, decisions and the current pending queue. Each depends on permission to read discussion reports in this Realm. A report about the Realm itself has a different queue. |
| What did I publish? | Studio opens a work's publication history. Compare releases and withdrawals and open the exact version. Device drafts, incomplete imports and private edits stay in the writing workflow. |
| Which of my posts have replies? | [Replies to my writing](../../apps/web/src/insights/README.md#replies-to-my-writing) filters one page of discussions or reviews by public reply status. Open a conversation to read it. This snapshot has no period filter. |
| Who read it? | The application has no verified audience measurement for this view. Reading progress, Footprints and author visits remain private. A discussion about the same Subject need not address the work or a particular version. |

For time comparisons, use 7 or 28 complete UTC days and the preceding equal period. Show the period bounds, observation
time and coverage. Each source controls its own continuation. A page of events can establish a lower
bound. An incomplete read with no events leaves the total unknown. A subsequent read can change following
a correction, removal, disclosure change or index update.

Before adding readership, completion, retention or membership history, define the population and collection
authority, deduplication key, corrections, erasure, visibility threshold and retention. Recheck access to
each detail. Keep unimplemented measures out of live navigation.

## Delivery and evidence

Use the [journey inventory](route-inventory.md) to find the renderer and the first interaction to check.
Check desktop and phone, full and empty data, long labels and keyboard use. Test through the mounted route
for Back, reload, departure and loss of access. A Storybook recording exercises the interface. A claim about
persistence or authorization also needs the owning service and a current native read.

The public Realm addresses, account profiles and work URLs remain useful direct destinations. Test entry
from each, then change the viewer and confirm that navigation, previously loaded rows and pending actions
belong to the new visit. On a management page, open and dismiss the phone menu while a form is dirty.
Returning to the same admitted section keeps that form. Losing the grant removes it.

For discovery, seed more than three discussions and an item the reader cannot see. Continue from Home,
open the fourth readable item, then return to the same list. Check that a second Realm cannot see the first
one's rows and that unrelated Realm growth adds no per-Realm reads. For publishing, start with a partial
inventory, resume a draft, publish and confirm the exact chapter as a different eligible reader.

Keep [source integration and acceptance](../../docs/development/delivery.md#implementation-and-acceptance)
separate. Track completed journeys, known failures and the revision used for checks. A story count alone says
nothing about how far a person can get.
