# Write review preparation lifetime

The review composer’s `ReviewPlaceChooser` captures the current QueryClient session observation, Subject, place,
locale and mounted return address.
A visit uses a successful signed-in record with a reader Subject. A missing CSRF token permits read-only preparation.

My Realms reads one native membership page per deliberate request. Empty pages with a continuation keep
More Realms available. Later pages offer a return to the first page. Escape closes the chooser and restores focus to Change
destination without navigating. The server supplies the reader Subject and a
SHA-256 CSRF fingerprint from the same Request that prepared the native read. The browser compares those values
against its visit before exposing choices. The initial link opens the place admitted by the review list.
When the author picks a different place, the composer requests publication advice for just that place,
the current reader, work and review kind. The same visit ticket fences this read. On refusal keep the
editor and allow Retry or Stay. On success, discard the prepared command key. An author with writing
can explicitly [save a browser copy](../threads/authoring.md#writing-a-work-review) for that place.
Changing to Global or another Realm uses the router so the current draft can block departure.
The composer checks current publication advice before exposing the form.
The command checks publication authority again when it writes.

Successful session replacements, errors, removal and changed route operands retire the visit synchronously.
Read tickets fence pending work, state changes and retries. Fetch and observer notifications preserve healthy work.
Connection cleanup allows React StrictMode to replay an effect without duplicating the user-triggered read.

The mounted chooser and its transport are exercised by `apps/web/tests/write-review-lifetime.test.tsx` and
`apps/web/tests/review-destination-journey.test.tsx`. The canonical form and the locked citation are exercised by
`apps/web/tests/new-thread-reader-journey.test.tsx`.
