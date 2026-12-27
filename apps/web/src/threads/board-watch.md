# Watch new discussions

Realm Home, Global and Realm discussion lists, and the managed classification directory use the
[same private watch](../../../../services/kernel/src/content/watches-contract.md#publication-watches-and-private-management).
A reader has one publication watch per place and publication kind. In-app notification preferences
and Thread watches for replies remain independent. To combine Bugs with a tag and an opening
Subject, use [Saved views](../community/realm-catalogue-navigation.md#saved-discussion-views).
Subscribing or unsubscribing there leaves the place watch and account notification settings unchanged.

## Choose the scope

Open **Discussion notifications** to check the current watch. A guest can sign in and return to
the same list. Watching all new discussions includes every option, regardless of list filters.

To watch Bugs and Releases together, select Bugs alone in the managed Realm directory and start
watching. Then select Releases alone and choose **Add this option**. Keep up to 32 direct assignment
options. A discussion published under either or both options can trigger one alert. Adding Releases
preserves pending Bugs alerts. Removing and re-adding Bugs starts a new interval for Bugs.

The [directory entry](discussion-watch-entry.tsx) supplies one direct assignment option and its
policy revision. Its title names the field and selected path. A combined filter, approval, hierarchy
expansion, empty field or URL alone supplies no watch authority. Moving an older discussion into a
watched option cannot trigger an alert. Moving it out cancels that match even if it moves back.
An independent matching option can still qualify.

The [control](board-watch/control.tsx) lists current options with their fields. Remove one from
a set, switch to the current option alone, switch to all new discussions from the place list,
or stop the entire watch. Removing the last option requires **Stop watching**. Settings opens the
visible options together using **Match any selected option**. A fully unavailable watch still
supports private removal.

If some options are unavailable, **Check current status** can refresh the list without changing
the watch. To stop watching just the unlisted options, choose **Keep only listed options**, review
the list and choose **Confirm removal**. The [single replacement](../../../../services/kernel/src/content/board-watch-write.sql)
preserves each listed option's original start time and any eligible pending alerts. Unlisted options
stay off even if access returns. Cancel to leave the watch unchanged. Losing access during review
closes the confirmation. After submission, an exact retry keeps the list you confirmed even if a
later status check shows a different list.

The [watch control and Settings](board-watch/choice-admission.ts) observe the signed-in reader’s
`realm.discussion_classifications` admission. Losing it clears option names, field names and links,
including any scope arriving from an earlier read. A public directory opening cannot restore these
details. When a watch shows choices, returning to the tab or reconnecting checks the watch itself.
The directory can stay open after the reader loses access to one protected Realm.
Restored access needs a fresh watch read. A reader can still stop the watch or switch to
the whole place with current watch advice. If the first watch read returns choices while the initial
access decision is pending, the control or Settings can reread the current page once on admission.

## Preserve a decision

The browser binds `GET /v1/publication-places/{placeId}/watch?kind=discussion` to the place,
selection, visit and signed-in session. Missing reader state hides watch commands while leaving
the list readable. Closing and reopening the popover within the same visit preserves the observed
watch revision and any pending change.

Each PUT carries that revision, requested state, current credentials and a fixed idempotency key.
A scoped watch sends the full `selection` with sorted `choiceIds` and the observed `policyRevision`.
Changing an active scope requires `replace: true`. A lost response can retry those exact operands or
inspect current state. A pending option change keeps its original key and operands during admission
loss. **Check current status** remains available, and exact retry waits for the private marker.
An acknowledged change triggers a fresh read. A conflict requires a new
observation. A changed place, directory target or reader retires late responses and actions.
