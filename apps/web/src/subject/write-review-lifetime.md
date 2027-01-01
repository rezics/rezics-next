# Write review preparation lifetime

The review composer’s `ReviewPlaceChooser` captures the current QueryClient session observation, Subject, place,
locale and mounted return address.
A visit uses a successful signed-in record with a reader Subject. A missing CSRF token permits read-only preparation.

Change destination opens My Realms. A paged or unavailable directory also offers exact lookup.
Each request reads one native membership page of up to 20 entries. The opening or forward read
follows at most three empty continuations while visible and online. The
[cursor history](../search/visited-pages.ts) keeps eight previous addresses. Previous rereads
that window alone so newly hidden rows cannot bounce the reader forward.
The first-page action covers both moves on page two. Retry reads the failed address, while expired or repeated
continuations offer a restart. No membership rows are accumulated.

The [joined Realm lookup](../community/joined-realm-lookup.tsx) accepts an ID, an address such as
`r/reading-circle` or a Realm link via [realmPickerQuery](../community/realm-picker.tsx).
A complete ID or pasted valid reference starts one lookup after a 240 ms pause.
Typed address prefixes wait for Search. A pending membership can be checked three
more times on that same visit. Only the reader chooses a destination.
The [server](../community/joined-realm-actions.ts) resolves an address at most once, confirms the active Realm
and checks the signed-in reader's [membership and participation](../community/realm-page-model.ts).
Only a confirmed member can choose that result. The server supplies the reader Subject and a SHA-256 CSRF
fingerprint from the same Request that prepared each native read. The browser compares those values against its
visit before exposing choices. Editing the query withdraws the candidate and cancels a pending lookup.
Clearing the query restores the current page or resumes its interrupted read. Escape closes the chooser and
restores focus to Change destination without navigating.

The initial link opens the place admitted by the review list.
When the author picks a different place, the composer requests publication advice for just that place,
the current reader, work and review kind. The same visit ticket fences this read. On refusal keep the
editor and allow Retry or Stay. Only the route prepares a command key. An author with writing
can explicitly [save a browser copy](../threads/authoring.md#writing-a-work-review) for that place.
Changing to Global or another Realm uses the router so the current draft can block departure.
The composer checks current publication advice before exposing the form.
The command checks publication authority again when it writes.

Successful session replacements, errors, removal and changed route operands retire the visit synchronously.
Read tickets fence pending work, state changes and retries. Fetch and observer notifications preserve healthy work.
Connection cleanup allows React StrictMode to replay an effect without duplicating the user-triggered read.

The mounted chooser and its transport are exercised by `apps/web/tests/write-review-lifetime.test.tsx` and
`apps/web/tests/review-destination-journey.test.tsx`. The canonical form and the locked citation are exercised by
`apps/web/tests/new-thread-reader-journey.test.tsx`. The [mounted composer](../stories/book/works/review-composer.stories.tsx)
shows an unjoined public Realm, a joined Realm on page 500 and backward travel across a sparse page.
