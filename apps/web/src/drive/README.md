# Drive on the website

Enter Drive from the account menu or Studio. My uploaded media links to Storage when the viewer can read
their own files. The [private route](../routes/drive.tsx) uses the signed-in actor, including a represented
organization. The account's session and current [grants](../../../../services/kernel/src/access/gates/README.md#drive)
determine the visible actions. Removing an entry point leaves Kernel authorization in force for every call.

## Addresses and actions

| Locale-relative address | What the visitor can do |
| --- | --- |
| `/drive` | Browse folders, search by name prefix, upload, or create a project at the root by choosing its type. A project has its own search and trash. |
| `/drive?folder={id}` | Enter a folder or project. Open its details to rename, move or transfer eligible items. Move the children out before moving an occupied folder. |
| `/drive?item={id}` | Inspect the item and previously issued links. Each retained version has its own download, share and publication controls. |
| `/drive?view=uploads` | Resume a reservation with the original file or cancel it. |
| `/drive?view=trash` | Restore an eligible item or open account Trash for historical versions. |
| `/settings#account` | Inspect, restore or clear your eligible files, folders, projects and historical versions. |
| `/drive?view=sent` | Revoke a delivery or cancel an ownership offer. |
| `/drive?view=received` | Download a share or inspect the sender and storage impact before accepting or declining ownership. |
| `/drive?view=published` | Browse approved releases with download access. |
| `/drive?link={id}` | Resolve an account share or release after sign-in. |
| `/files/{linkId}` | Resolve one approved release authorized for guest downloads. Even signed-in visits use the guest delivery contract. |
| `/drive?view=review` | Inspect the attribution, license, dependencies and SHA-256 for the submitted version. Read the file before deciding. |
| `/drive?view=storage` | Compare quota use with file sizes, see reservations and inspect contributions to other collections. |
| `/drive?view=storage&subject={id}` | Read a visible subject's shared media allowance. Administrators can inspect resources and review policy changes. |
| `/drive?view=traffic` | Inspect one UTC day of aggregate activity as an administrator. |

## Read and manage storage

The [storage ledger](../../../../services/kernel/src/content/files/README.md#ownership) determines whose
quota changes. [Storage](usage.tsx) shows the amount charged under the applicable policies, reservations
for uploads in progress and the original file sizes. Reservations reduce available space in full.
Contributions to other collections stay outside the owner's totals. The platform's separate release and
archive pools can cover part of a resource. Expanding a category reveals its stored copies and derivatives,
and loads one page of resources with files or reservations. An item count can include books or posts with
no files. Other owners' file names stay hidden.

Members with Drive read access can switch between their own account and a visible subject. The subject
view requests only `subjectCapacity` and the public title. Administrators can also select a specific
account, Realm, Zone or the platform and inspect the subject's resources through scoped usage.

After a conflict or an interrupted save, open views of the same storage scope refresh once.
A changed rule appears alongside the reviewed draft. Discarding a draft or submitting a new
change remains explicit. A read cannot confirm an interrupted command.

For [account limits](quota-policy.tsx), select one account or the category default. The editor reads the
current values for that target. Compare the mode and both ceilings before confirming. A category change
leaves account overrides in place. **Restore default** resumes inheritance on a single account. Limits
apply immediately to new uploads and restores. Pending gallery uploads always enforce both limits.
Posts, books, knowledge documents and avatars can measure or warn. Realm, Zone and Wiki have no account
editor. [Measurement and policy](../../../../services/kernel/src/content/files/README.md#measurement-and-policy)
covers how existing data behaves when limits change.

Use [Quota calculation](charge-policy.tsx) on a supported account category to review the current rule
or change its default. Account overrides take precedence. Only published versions can draw on the
platform release and archive pools. Each item is charged the selected percentages of the account's
share, less one allowance. Existing items keep their rule until an explicit recalculation.
**Restore default** lets you compare the rules before removing the override.

Select **Subject** under **Storage owner** and choose a result by name or identifier. An ineligible subject has no media allowance
or policy editor. Each game has one [shared media limit](subject-storage.tsx) across all its genres, including visual novels.
Covers, screenshots, trailers and gameplay each have a byte limit, a file count and a maximum size per file.
Subject sizes use decimal MB and GB to match Studio. Ordinary account totals use binary MiB and GiB.
Pending gallery offers reserve the submitting account's staging allowance. An approved video uses
the subject allowance. Game builds and software packages cannot use it. A zero limit stops new uploads
at that scope. Lowering a limit keeps existing files in place.

Administrators use **Storage policy** to edit one subject, change the default for its type or restore the type default.
Type changes leave existing overrides intact. Review the subject identifier or the affected type and exact
limits before confirming. Back returns to the draft. A change to either policy revision invalidates a stale
review. **Discard and reload** gets the current rule for another review.

## Restore an item or version

Trash releases available capacity immediately. A restore needs enough space under the
current policy and an available destination. Restore a parent before restoring a child.
Files and versions have independent 30-day recovery windows. Clearing an item ends
owner access early. Restoration leaves old deliveries invalid. Restoring a version
adds it to the file history and keeps the current version selected. A transfer
excludes withdrawn records, which remain private to the previous owner.

## Working with several files

Use **New** for folders, projects and uploads. The [file toolbar](file-list.tsx) stays above the results.
Use **More** for commands that do not fit. Sort before paging by name, modification time or current size.
Search orders matches by name. Trash orders items by deletion time.

Select a checkbox, long-press a row, press Space or use Ctrl/Cmd-click. Shift extends a range from the
last choice. While the list has focus, Ctrl/Cmd+A selects the current page. Escape clears the selection.
Switching between List and Grid preserves it. A new result page, folder, order or search starts empty.

- F2 renames one item. Delete opens a review of the exact targets. Restore works on selected trash entries.
- Use Cut or Copy, open a destination, then Paste. Ctrl/Cmd+X, C and V work inside the list.
  The clipboard belongs to this account's file browser. Cut moves files and empty folders inside one workspace.
  Copy pins each selected file version and queues an independent upload at the destination. A name collision
  never overwrites another file. Cancel a paused copy to release its reservation.
- Share grants one account access to each selected version. Confirm the names and optional expiration together.
  For each [batch](file-actions.tsx), retry acts only on the failures and preserves uncertain request keys.

## Requests and recovery

The [transport](transport.ts) sends same-origin POST requests through a [server function](server.ts).
Private operations require the current session, the expected reader and its CSRF proof. Guest traffic can
only resolve a link or read one part. Kernel gets a typed [operation](../../../../packages/operations/src/drive.ts).
No caller supplies an upstream URL or storage key. Private state retires with the reader. Search text, upload
sources, idempotency keys and page history stay within the visit.

- A visit reads capabilities once, then the visible window. Each list read replaces a page of at most 24
  entries. Follow empty pages up to four reads, including folders with no eligible move destination.
  Retain eight previous visible addresses and retry at the interrupted window. Another continuation
  at the limit offers the next group.
  After an expired cursor, return to page one. Opening a file keeps its list and keyboard position on return.
- Focus, reconnect and manual sync check current grants. The change sequence detects movement since the last
  snapshot. A stale sequence or backlog wider than a page causes a fresh snapshot of the visible windows.
  The website keeps no offline replica. Use the [agent workflow](../../../../services/kernel/src/content/files/README.md#agent-workflow)
  for a persistent client or a programmatic transfer.
- The [transfer queue](transfers.tsx) sends one file and one part at a time through the
  [streaming client](../../../../packages/client/src/drive.ts). Pause retains the chosen source inside this
  visit. Once a reservation exists, the Uploads view can recover it after navigation or reload. The client
  verifies a reselected source before continuing. Closing a paused local queue releases its chosen sources.
  Use Cancel upload to discard the server reservation.
- Downloads verify each part and the full SHA-256. Browsers supporting a save picker write the stream directly.
  Without a picker, downloads up to 32 MiB use a bounded Blob. A larger file requires writable origin-private
  storage with enough free space for the temporary file. The web client retires that file after handing the
  download to the browser. An interrupted browser process can leave temporary storage until site data is cleared.
- A write with an uncertain response retries the same payload under its original key while the action stays
  mounted. After leaving the action, reopen the affected item, issued links or pending uploads to inspect
  the current outcome. See the [operation lifecycle](../../../../services/kernel/src/content/files/README.md#operations-and-recovery).

Explore [mounted examples](../../.storybook/coverage/library.md#drive-and-storage) with the shared Storybook shell.
