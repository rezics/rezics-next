# Reading an atlas

A reader opens a release on its own page or inside another work. **Expand map** keeps the sheet,
calendar, marker list and exploration tools together. Choose a child in **Explore inside**, use the floor
picker to move between levels or follow the arrow on a marker to a linked sheet. A breadcrumb returns
to the last visit to that ancestor. **Back** retraces the actual route, including portals and event jumps.
The last 64 visits retain date, branch, layers, marker search, selection, visited filter, zoom and center.
Returning to a different drawing requests its exact Post again. When the same portal remains available,
Back returns focus to that portal. After a jump from a place history it returns focus to the
event row if still available. A new gesture during the read takes precedence.

The [Worlds directory](gallery.md) offers a release preview without a playthrough. Opening the
selected place there uses the same dated scene as a shared link. A [Studio preview](studio.md)
starts at the chosen date with later events withheld. Neither preview can copy a share link.

Use **Find a place** on the active drawing. For example, a search for a platform name can find the
station that leads to it, even if several stations share a name. The arrow identifies the destination
when its name is visible. **Locate** brings the selection into view. **Source post** opens the exact
Post revision on Main in another tab so the atlas stays open. A selected ordinary marker
opens at its original position in that drawing. The link uses the original map occurrence
and marker order even when the atlas hides earlier markers. A marker behind a spoiler layer,
chapter or choice, including a condition on an ancestor sheet or the selected event, stays
out of the Post link. The Post uses its own layers and can show places outside the atlas's
date or branch. An edit to the Post leaves the cited revision pinned. Close the Post tab to
resume the atlas with its date, branch and selection intact.

Open **Timeline** to use the calendar slider or enter an integer date. Each sheet and marker binding has its own inclusive
display interval and optional branch. Every ancestor must also be present on that branch and date.
A branchless item applies to all branches available to its parent. The timeline search finds
visible sheets and authored events. It searches event notes and dates too. Events are
ordered by date, then author order. Undated events follow in author order and use the reader's current
date for both eligibility and navigation. An event has to be visible now and its destination has to exist on
the selected branch at the effective date. Opening it selects that date, sheet and marker, clears marker
search and shows the event note and current Subject. The [Post map](../threads/subject-boards/maps.md)
search also includes disclosed marker names, notes and current Subject names on that drawing.

## Follow one place

At Old Town the city pin and platform entrance share a location ID. The first event assigned to
the other drawing used to disappear from **Events here**, even as the same private note followed
the reader. Group the disclosed timeline by [atlasTarget](../../../../packages/document/src/atlas.ts).
Only an explicit location ID joins appearances. Names, coordinates, portal links and equal marker keys
on different sheets cannot establish that connection. When events lead to different drawings, show
their destination sheets. Leave the section out when no events qualify.

Reuse the binding lookup at each event's effective date. Grouping costs linear time and space
for [at most 256 events](../../../../docs/capabilities/places/atlas.md#location-and-time).
Marker selection now looks up one group instead of scanning every event. A scrollable list keeps
the entire group reachable in date and author order. It needs no extra source reads, Subject
lookups or journal data. Each jump still depends on the destination Post and layer controls.

**Reference decisions.** The [World Anvil Chronicles guide](https://www.worldanvil.com/learn/chronicles/chronicles)
describes moving from an event to a location and using different maps over time.
[Kanka's marker guide](https://docs.kanka.io/en/latest/entries/maps/markers.html) describes showing a
linked entry beside a selected marker and controlling marker visibility. In
[Leaflet.markercluster 1.5.3](https://github.com/Leaflet/Leaflet.markercluster/blob/v1.5.3/src/MarkerClusterGroup.js),
`zoomToShowLayer` waits for the marker to become visible before completing a move. These references
inform the two-way journey and the timing of focus. REZICS keeps the history beside the selection,
uses an explicit jump and waits for a fresh drawing before restoring focus. Automatically opening
layers or fetching the other maps to build previews would bypass reader choices or add unrelated
access requests.

## What opens

A sheet behind a spoiler, including one on an ancestor, keeps its title, floors and drawing closed.
A chapter or choice hint can be met by a known chapter position or confirmed story choice in the reading
context. Unmet hints keep content closed until an explicit reveal. A spoiler flag always needs a reader action.
Revealing a sheet, binding or event leaves every other gate and native spoiler layer intact. **Hide atlas
spoilers** clears those manual reveals. Post layers have their own switches. These controls are reading
preferences. They cannot grant access to a release, Post, attachment or Subject.

The reader requests only the active sheet's exact revision and block. A failed read offers retry and
leaves sheet navigation available. A withdrawn Post removes the drawing, list, marker details, attribution
and source link together. If just the image fails, the accessible index still works. A Subject uses the
shared current preview and has a destination only when available. Atlas event titles are independently
authored. Neither the timeline nor search loads other sheets to find Post text.

## Sharing and progress

Set the date and branch before selecting a marker. Changing either clears the selection.
Choose **Share this view** below the drawing to review the version, audience, place and date before copying.
The preview starts without your reveals, chapter or choices. A hidden place keeps its name closed, but the
address contains the branch and place identifiers. Use neutral keys. Readers still need access to the
original Post. **Open this view** opens the same destination as **Copy link** in another tab.
Public scenes use Main even when shared from a dedicated Worlds site. If the clipboard is
unavailable, select the address in the recovery field. **Copy version link** in the header
opens the version at its default starting point. A Realm link still needs an admitted viewer.
The recipient's browser keeps its own account and journal for the destination site.

A pinned sheet link with a date opens with events up to and including that date. Otherwise
**Hide later and undated events** sets the same limit at the current date before the reader opens
the timeline. It removes later stops from the Back trail so a return cannot bypass the limit. It
lasts only in the mounted reader. The limit applies to **Events here**, search, reveal prompts,
previous and next. Earlier dates and portals keep it. Choose **Show full timeline** to include later and undated events and use the full calendar.
**Return to shared view** restores the opening sheet, date, branch, ordinary layers and marker with manual
reveals cleared. The link selects a place and time, even when several events coincide there. Opening
from the gallery, resuming a playthrough and reading an embedded map keep their usual timeline.

The limit controls presentation. Readers with access can inspect [released text and locators](../../../../docs/capabilities/places/atlas.md#what-is-shared).
An editor’s preview checks the exact revision as published, even for an earlier release. Withdrawal
closes access to the release history. A link cannot enable a spoiler layer or carry a reader's
chapter, choices, private notes, search, zoom or checks.

Visits and notes belong to the selected playthrough. An explicitly shared target ties appearances together
across sheets. Otherwise the sheet and marker key identify the target. Counts cover distinct targets in
enabled layers before search or hiding visited items. Filtering and travel leave progress intact. Preview
mode has no playthrough, note editor or sharing action. An [unfinished note](progress.md#resume-a-map-note)
stays at the entrance where you began it. Return to that sheet and playthrough to resume.

## Acceptance

From [Public directory](../stories/community/authoring/world-atlas.stories.tsx), go to the second
page and preview Lantern Bay at midnight. Limit events to −5, search for Platform 6 and select
Old Town. Check that the signal and transfer appear together. The tram stop with the same name,
the midnight gates, the undated ticket and the hidden call must stay out. Open the transfer,
check Main entrance and go Back. Repeat in the reader with a saved note and with a missing station plan.

Open [Steps to the ferry](../stories/community/authoring/world-atlas.stories.tsx) at −5. Check the
selection, copy the link with a private note saved and reopen it as another reader. The +2 ferry event
appears only after choosing the full timeline. Visit it and return to the shared view. Repeat with the
clipboard blocked, a newer draft, a withdrawn release and a missing drawing.

Open a link to a closed marker inside a gated floor. Reveal the floor, binding and layer one at a time.
Follow its portal, change dates, open an event, then retrace the route and compare the drawing position and
selection. Repeat with the list on a phone and with the keyboard in the expanded view. Check that a second
appearance of a shared target uses the same check and note. Switch playthroughs and accounts. Withdraw the
original Post and return to the sheet. No cached Post data should survive that new access decision.
