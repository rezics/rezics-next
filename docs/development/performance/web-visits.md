# Measuring a Web visit

Record the first usable result and the completed action. A reader can see a chapter heading
while still waiting for the paragraph they saved. A member can see a public thread while
the action they need is still unavailable. End each clock at the result its user expects.

Use the [native Web runner](../../../apps/web/tests/native/README.md#production-search-shared-knowledge-and-discussion-journeys)
for the bundled client, account setup and matrix switches. Compare the same build mode, network
profile, language, viewer and population on desktop and phone. Keep cold, repeat and signed-in
visits separate. Report hydration, script transfer and server work separately from elapsed
input-to-result time. Shared chunks and overlapping requests cannot be added as serial savings.

Preserve each planned visit, including interrupted actions, refusals and steps a failure
prevented. Report counts alongside timings. A percentile of successful visits alone hides
missing results. These checks can localize delays. Measuring the
[field targets](../../areas/performance.md#product-experience-and-freshness) needs field visits.

## Start a search

Start the [startup clock](../../../apps/web/tests/native/search-startup.host.test.ts) on the
first click or tap. Record focus, composition start and end, submission, first usable ranked
page, exact destination and Back. A Traditional Chinese composition spanning hydration must
reach results once, with the complete query. Identify any deliberate hold in the measured
time. Compare English Enter after readiness and a repeat visit with the same cache.

After registration, check both the existing member and original guest queries. Account
creation can succeed while discovery is preparing. Report how long each reader waited,
all unsuccessful probes and the first sustained recovery.

## Edition, paragraph and return

Use [Continue](../../../apps/web/tests/native/hosted-book-resume.host.test.ts) and the
[sustained reading case](../../../apps/web/tests/native/hosted-book-sustained-next.host.test.ts)
to separate the costs of finding, opening and resuming a Book.

1. Follow the exact result through Work and Edition. Check the selected release, language,
   chapter occurrence and body revision. Measure the chapter heading, first readable
   paragraph and stable text independently. On a fresh Next, require the opening paragraph.
2. Save at depth. Time input to local feedback, acknowledgement and an independent private
   read. Compare the saved occurrence, revision, block and offset with the reader's account.
   Keep the visit open if a return lacks that identity evidence.
3. On a fresh phone tab and another desktop session, measure entry through sign-in, time to
   Continue and time from Continue to the exact aligned paragraph. Check focus, layout,
   Back and Forward. An All contents link must leave private position data behind.
4. Move through the same release repeatedly. Attribute late replies to the request that
   issued them. Change the current release, withdraw access and check the previous link.
   A new release can have another order. Preserve an eligible old placement and withhold a
   denied one. Never silently substitute a chapter with the same title.

## Read and reply as a member

In [linked reading](../../../apps/web/tests/native/linked-reading.host.test.ts), time a cited
Character, its work link, the selected local Context and the discussion independently.
Wait for the member's authorized view before measuring Next or a reply. Include that wait
in the complete member visit. Verify the exact parent even when it lies on a different page.
Back must recover the selected row, scroll and focus. A late public response cannot replace
the current private selection.

Open Following while Home is still loading. Check both Following windows after an intervening
membership or post change. For a vote, record visible feedback, acknowledgement, independent
private choice and eventual public count. For set, change and clear, a retry cannot undo the
next choice. Use the [native vote check](../../../services/kernel/test/content/discussion-vote-journey.test.ts)
to distinguish durable state from a paused counter.

## Author and guest

In the [Manuscript visit](../../../apps/web/tests/native/manuscript-publication-timing.host.test.ts),
drop the save response and retry. Verify the same key, exact bytes and one revision. Time the
author's publication status and the independent guest's first readable content separately.
A private correction must remain private until selected. Withdraw the work and recheck the
former direct address, its parent and the guest's bytes. Add
[Search publication](search-service.md#publication-work) for the separate discovery claim.

## Return from Inbox

The [Inbox visit](../../../apps/web/tests/native/inbox-return-timing.host.test.ts) opens a
specific reply and returns to its notification on phone and desktop, alone and with
overlapping Search traffic. Separate initial discovery and authentication from the timed
read. Check the viewer, reply ID, original row, focus, visible position and unread count.
Record mark actions independently of navigation. Check what remains visible if the reply
or the notification disappears before return.
