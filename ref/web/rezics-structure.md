# Rebuilding Web around the next action

This proposal applies the [placement rule](../../docs/development/feature-design.md#information-placement)
to [four observed pages](reference-structure.md) and the journeys around them. It proposes routes, layout
and data work for review. It changes no [release gates](../../docs/scope.md), APIs or application behavior.
The [product overview](../../docs/README.md) explains which objects people work with.

## The first review

Open the same Realm as a reader, a moderator and an organizer. The reader can reach discussion four.
The moderator can open an assigned queue without passing through appearance settings. The organizer can
change a rule, check the result on the public page, then return to unfinished work. Those three walks test
placement, discovery, authority and return. A visual refresh of the existing row would leave all four unresolved.

### Page layout

| Entry | First screen on desktop | First screen on a phone |
| --- | --- | --- |
| Account menu → Accounts | Current identity and personal settings, then a directory of organizations and operated accounts. Each row gives identity, relationship and an explicit destination when permitted. | Compact identity and settings link, then the first actionable row. Keep the relationship with the row. Move exceptional explanations next to the affected account. |
| Account menu → Settings | Current account, section rail and one focused form. Keep Reading, Display, Notifications, Privacy, Profile, Public activity, Verification and Account deep links. Security opens the existing Auth destination. | Current section title opens the section menu. Reopening a visited section restores the same viewer's draft. |
| Realm home | Compact public identity, join/follow and start discussion, then a readable discussion list. About and rules sit beside it. Show useful catalogue and publication previews with links to their full pages. | Put the discussion list directly after the identity and actions. Offer rules and discovery from named links. Keep first participation possible without hover. |
| Realm → Manage Realm | Replace the banner and public links with a small Realm identity, return link, dedicated navigation rail and the selected task. Overview starts with actionable work. | Show the Realm, section menu, return and first action. Closing the menu preserves the current form. |
| Create or account menu → Studio | Resume an exact draft or start a work, then recent works with publication state, last change when known and next action. The editor takes over the main canvas when opened. | Start with Resume or Create. Open the outline from the workspace menu and return to the same chapter. |

Use one [shell navigation host](../../apps/web/src/shell/README.md#current-workspace-navigation). Give it a
workspace mode in which the local rail replaces the browsing list. Keep a short way out and a consistent
account control. Avoid two competing sidebars. Preserve the current shell in reading mode. Use the
[shared rows, menus, forms and disclosures](../../packages/ui/README.md#navigation-selection-and-working-context).
The route owns unsaved state above the responsive navigation. Only the selected section starts its detailed read.

### Accounts and identity

Keep `/accounts` as a directory. Personal verification belongs with the person. Give authorized reviewers a
separate Review entry using the reviewer decision. The [inventory](../../apps/web/src/accounts/management/data.ts)
alone does not supply it. Preserve the existing verification-page path to review. A user with no organizations
or responsibilities still has a useful account page. Show creation only when available.

Keep organization and responsibility paging independent. Preserve pending transfers and deletion blockers on
the affected rows. A membership label never grants management. Open the [current target](../../docs/accounts.md)
before presenting its commands. Do not imply that opening an organization signs the reader in as that organization.
Leave credentials, connected applications and automation management with their owners.

### Realm operations

Both public Realm addresses should lead to one management hierarchy, proposed as
`/realms/{id}/manage` with addressable sections (locale prefix omitted). Remove the old `?view=settings`
contract from producers, return helpers, fixtures and tests together. Keep ordinary public view URLs for reader
tasks. Use an explicit Manage Realm link for managers and a direct moderation link for narrower roles.
An account with both can enter either task. Keep the member's ability to report a problem on the public page.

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

### Studio

Make the creator center the entrance to the existing [Studio](../../apps/web/src/studio/README.md#writing-workbench).
Group Overview, Works, Drafts, Publication history and Insights. Keep device-only work clearly separate from
account drafts. Link `/drafts` and the [Book inventory](../../apps/web/src/studio/README.md#hosted-author-inventory)
without implying a partial list covers all homes. Offer creation on a confirmed empty list and a local retry on
failure. A work opens its own outline, editor, revision comparison and preview. After an explicit release, open
the exact published chapter as a reader. Return to the author's selected draft. A public profile is a separate
destination. Sales, payouts and gated formats stay under their existing scope.

## Discovery

1. **Continue a discussion list.** Replace the detour to Characters after the three-item home preview.
   Offer All discussions in the same Realm, with newest and hot order, continuation, exact thread links and
   return to the same result. Reuse the row design from [Global](../../apps/web/src/threads/publication-discussions.ts).
   Its loader deliberately accepts only Global. Bind the Realm reader to its own publication place and recheck
   each returned item. A denied or unavailable Realm never falls back to Global.
2. **Browse by category.** Put a directory next to a separately labelled Latest in this Realm list. Use a name,
   brief purpose, representative Subjects and a follow action where supported. The phone stacks the directory
   before Latest. Open a category to browse its Subjects, then a Subject to read or start a discussion here.
   With [Characters alone](../../services/kernel/src/community/realm-categories.ts), link straight to Characters.
   Add the directory when there are distinct populations. Keep the discussion list usable with none.
3. **Browse by tag.** Start with the [admitted Concept directory](../../services/kernel/src/content/README.md#realm-discussion-tags).
   A tag opens matching discussions here. A distinct link can open the Concept itself. Retain independent
   directory and result cursors, restart expired selections explicitly and label lower bounds as “at least”.
   Group labels only with an actual grouping source. Add search, name and count order across the full population
   when the producer supports them. Never rank a six-tag window as the complete directory.

Keep Global, the Realm directory, [Zone filters](../../docs/zone-sections.md#discovery-sources) and private
Library labels distinct. Cross-Realm tag rankings, a combined category and tag query, and category-specific
posting rates need new definitions and reads. Avoid converting categories into posting permissions.

## Data that changes a decision

Start with current state. Show a disclosed member total, publication status or reaction summary where available.
Unknown, partial, delayed and withheld values have different meanings. Use zero only for a confirmed zero.
Keep [private follower counts](../../docs/private-follow-counts.md) separate from membership and readership.

| Proposed measure | Population and action |
| --- | --- |
| Realm participation | Count confirmed joins and departures separately. Count new discussions separately from replies. Open the permitted discussions for a period to plan the next event. |
| Realm moderation | Show cases still open now and age of the oldest eligible case. Count resolutions by decision date separately. Open the matching queue, with access checked again. |
| Creator publishing | Separate releases from withdrawals and drafts. Open a work to inspect the exact published version. |
| Creator response | Count permitted replies to the selected work or release using explicit associations. Open the conversations that need a response. Keep general discussion of the same Subject separate. |

Propose 7 and 28 complete UTC days with previous equal periods, coverage and refresh time. Define each event's
owner, deduplication key, handling of corrections and erasure, visibility threshold, retention and scope before
collection. Use bounded aggregates and authorized drill-downs. Do not infer history by subtracting cached totals.
Reach, unique readers, completion and retention need a separate audience measurement design. Private progress,
Footprints, drafts and author visits supply none of these. Keep unavailable features out of live navigation.

## Delivery and evidence

Begin the rows below in parallel wherever files are independent. One Web integrator owns shared route registration,
shell changes and the navigation vocabulary. Feature owners work in their modules against the agreed boundaries.
Recheck the [observations](reference-structure.md) on the implementation base. Each row separates source evidence
from the checks still required. No proposed journey is marked passed.

| Outcome and owner | Specified behavior | Backend in source | Interface observed or in source | First decisive check |
| --- | --- | --- | --- | --- |
| Shell and UI | One contextual navigation region | Existing session and operation decisions | Context host in Studio, Book and Knowledge | Enter two workspaces. Switch width with a dirty form, dismiss by keyboard and return without losing input. |
| Accounts and Auth | Directory, settings and review have different audiences | Current inventory, target admission and separate reviewer read | Mixed ready page, other states use a different renderer | Use the real route for every story state. Compare member, operator, pending transfer and reviewer. Return to page two. |
| Community Web and Access | Scoped Realm workspace | Per-action checks exist. Complete operator inventory missing | Public view list still includes Settings | Exercise both addresses, direct links, moderator-only access, revocation while saving and the public result. |
| Content and discovery Web | Continue to the next discussion in place | [Place list](../../services/kernel/src/content/routes.ts), Characters and granted tags exist. Broader groups and ranks missing | Preview detour and fixture-only count sort | Seed four discussions and a restricted one. Open the fourth, return, change viewer and check counts and links. |
| Studio and Content | Resume, publish, read and return | Paged Book inventory, revisions and release reads | Editor and drafts exist separately | Start with a partial page, resume one draft, publish and confirm the exact chapter as a second reader. |
| Data owners and Web | Time windows and actions above | No matching end-to-end analytics read identified | Current snapshots only | Reconcile duplicate delivery, withdrawal, late changes and an empty period against source records. Revoke access during a read. |

Run a wider route review alongside these changes. Map each reachable destination to its audience, first action,
return path, real renderer and Storybook coverage. Start with [Library](../../apps/web/src/library/library-nav.tsx)
where state filters, pins and tools compete, then [Subject views](../../apps/web/src/features/pages/view-tabs.tsx)
and profiles, followed by search, Collections, Zones, editing and moderation. Keep legitimate local switches such
as volumes and chapters. Log a disposition per journey, including those kept unchanged.

For each replacement compare desktop and phone, sparse and full accounts, long translated labels, keyboard,
slow reads, failure and recovery. Test through the mounted application for permissions, persistence, Back and
reload. Check that unrelated Realm growth adds no per-Realm reads. Remove the replaced paths and assertions
in the same increment. Track completed journeys and regressions separately from the number of stories.
