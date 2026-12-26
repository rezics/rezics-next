# Books, Search and presentation in Storybook

Check discovery, authoring, search results, Home and curation. [Coverage map](README.md)

## Book Library visit

`apps/web/src/stories/library/reading/book-library-catalogue.stories.tsx` mounts the public `/books` entry and its installed destination
compositions. `PublicEntry` and `MemberShelfHandoff` cover the public entry and signed-in shelf handoff.
The public envelopes are illustrative. The member shelf uses the recorded Library transport.

`apps/web/src/stories/discover/search/book-results.stories.tsx` mounts global Search constrained to Books.
`CompleteBookList`, `Empty`, `Sparse` and `UnavailableRecovery` cover the result and recovery states.
All eight locale, phone390/desktop1280 and light/dark globals apply. Native acceptance is tracked separately.

The illustrated Books Zone index is `apps/web/src/stories/zones/discovery/books.stories.tsx#Index`
at `zones-books--index`.

`apps/web/src/stories/book/works/the-meridian-register.stories.tsx#InlineChapterReturnsToPublishedWindow`
uses the installed Reader and the synthetic Meridian catalogue. Story
`pages-book-catalogue-stress--inline-chapter-returns-to-published-window` opens chapter 561 with Enter from
the second Published Volumes window, reads the exact chapter text, and uses Back to work to restore the same
ranked rows and focus the originating volume. The explicit Reader link carries the cursor and row ID.

## Reader, authoring and admitted Search entries

| Route and journey | CSF exports | Story IDs |
| --- | --- | --- |
| Auth `/signup`, registration advice, field validation, pending submission, verification retry and acknowledged creation | apps/auth/src/stories/account/sign-up/sign-up-entry.stories.tsx#Ready, apps/auth/src/stories/account/sign-up/sign-up-entry.stories.tsx#FieldErrors, apps/auth/src/stories/account/sign-up/sign-up-entry.stories.tsx#CreationPending, apps/auth/src/stories/account/sign-up/sign-up-entry.stories.tsx#VerificationFailure, apps/auth/src/stories/account/sign-up/sign-up-entry.stories.tsx#CreationAcknowledged, apps/auth/src/stories/account/sign-up/sign-up-entry.stories.tsx#AdviceRetry | `pages-account-sign-up--ready`, `pages-account-sign-up--field-errors`, `pages-account-sign-up--creation-pending`, `pages-account-sign-up--verification-failure`, `pages-account-sign-up--creation-acknowledged`, `pages-account-sign-up--advice-retry` |
| Auth `/signup`, preserve the authorized continuation and account-switch addresses for a viewer who already has a session | apps/auth/src/stories/account/sign-up/sign-up-entry.stories.tsx#AlreadySignedIn | `pages-account-sign-up--already-signed-in` |
| Web `/drafts`, private inventory, empty, exact resume retry and viewer mismatch | apps/web/src/stories/community/authoring/own-drafts-route.stories.tsx#Inventory, apps/web/src/stories/community/authoring/own-drafts-route.stories.tsx#Empty, apps/web/src/stories/community/authoring/own-drafts-route.stories.tsx#ResumeRecovery, apps/web/src/stories/community/authoring/own-drafts-route.stories.tsx#ViewerMismatch | `pages-community-own-drafts--inventory`, `pages-community-own-drafts--empty`, `pages-community-own-drafts--resume-recovery`, `pages-community-own-drafts--viewer-mismatch` |
| Shared `/settings#shelf`, choose a default for opening books | apps/web/src/stories/account/preferences/settings-shelf-defaults.stories.tsx#BookOpening | `pages-account-settings-shelf-defaults--book-opening` |
| Shared `/settings#shelf`, Library type discovery and unsaved layout draft | apps/web/src/stories/account/preferences/settings-shelf-defaults.stories.tsx#TypeLayoutDraft | `pages-account-settings-shelf-defaults--type-layout-draft` |
| Web `/books/$id/read`, direct publication selection and resuming an exact member checkpoint | apps/web/src/stories/book/reader/installed-reader.stories.tsx#PublicationSelection, apps/web/src/stories/book/reader/installed-reader.stories.tsx#ContinueReading | `pages-book-installed-reader--publication-selection`, `pages-book-installed-reader--continue-reading` |
| Web `/knowledge/new`, Subject chooser and signed-out return with the exact Subject | apps/web/src/stories/content/knowledge/knowledge-create-entry.stories.tsx#ChooseSubject, apps/web/src/stories/content/knowledge/knowledge-create-entry.stories.tsx#SignedOutHandoff | `pages-knowledge-create-entry--choose-subject`, `pages-knowledge-create-entry--signed-out-handoff` |
| Web `/search/characters`, default platform closure | apps/web/src/stories/discover/search/character-search-entry.stories.tsx#Closed | `pages-discover-character-search--closed` |

The closed Character Search story covers the current refusal. Admitted Character and Release Search coverage
depends on current-reader binding in their installed Web producers.

## Presentation editor

| Route | State | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/curate/presentation.tsx | populated | member, owner or curator, suspended | missing |
| apps/web/src/routes/curate/presentation.tsx | empty | member, owner or curator, suspended | missing |
| apps/web/src/routes/curate/presentation.tsx | long content | member, owner or curator, suspended | missing |
| apps/web/src/routes/curate/presentation.tsx | preparing / unavailable | member, owner or curator, suspended | missing |
| apps/web/src/routes/curate/presentation.tsx | error | member, owner or curator, suspended | missing |

## Home

| Route | State | Viewer | Desktop | Phone |
| --- | --- | --- | --- | --- |
| apps/web/src/routes/index.tsx | populated | anonymous | apps/web/src/stories/feeds/home/home-feed.stories.tsx#SignedOut | missing |
| apps/web/src/routes/index.tsx | populated | member | apps/web/src/stories/feeds/home/home-feed.stories.tsx#SignedIn | missing |
| apps/web/src/routes/index.tsx | populated | suspended | missing | missing |
| apps/web/src/routes/index.tsx | empty | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/index.tsx | long content | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/index.tsx | preparing / unavailable | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/index.tsx | error | anonymous, member, suspended | missing | missing |

## Search results

`apps/web/src/stories/discover/search/search-rating.stories.tsx#MemberBookReturn`
(`pages-discovery-search--member-book-return`) opens a Book with Enter and checks the restored Search address,
query, results and title focus after Back on phone and desktop. SignedOut and SignedIn check both recorded Books
through an illustrative discovery response. SignedOut also opens the index and rating explanation. Facets loads
genre choices. ActiveFacet opens the Book by pointer and checks title focus and the selected genre after Back.

NoResults keeps the signed-out reader's unrestricted query visible. MemberNoResults opens an exact Book search
and follows the localized recovery link with Enter. Only the type selection expands to books, series and editions.
Back restores the original address, query, recovery link and input focus. Both stories check the empty status
inside the Search dialog, separate from Home and the blank composer in EmptyQuery.

| Route | State | Viewer | Desktop | Phone |
| --- | --- | --- | --- | --- |
| apps/web/src/routes/search.tsx | populated | anonymous | apps/web/src/stories/discover/search/search-rating.stories.tsx#SignedOut | missing |
| apps/web/src/routes/search.tsx | populated | member | apps/web/src/stories/discover/search/search-rating.stories.tsx#SignedIn | missing |
| apps/web/src/routes/search.tsx | populated | suspended | missing | missing |
| apps/web/src/routes/search.tsx | empty | anonymous | apps/web/src/stories/discover/search/search-rating.stories.tsx#NoResults | apps/web/src/stories/discover/search/search-rating.stories.tsx#NoResults |
| apps/web/src/routes/search.tsx | empty | member | apps/web/src/stories/discover/search/search-rating.stories.tsx#MemberNoResults | apps/web/src/stories/discover/search/search-rating.stories.tsx#MemberNoResults |
| apps/web/src/routes/search.tsx | empty | suspended | missing | missing |
| apps/web/src/routes/search.tsx | long content | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/search.tsx | preparing / unavailable | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/search.tsx | error | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/search.tsx | empty query | member or visitor as applicable | missing | missing |
| apps/web/src/routes/search.tsx | results | member or visitor as applicable | missing | missing |
| apps/web/src/routes/search.tsx | no results | anonymous | apps/web/src/stories/discover/search/search-rating.stories.tsx#NoResults | apps/web/src/stories/discover/search/search-rating.stories.tsx#NoResults |
| apps/web/src/routes/search.tsx | no results | member | apps/web/src/stories/discover/search/search-rating.stories.tsx#MemberNoResults | apps/web/src/stories/discover/search/search-rating.stories.tsx#MemberNoResults |
| apps/web/src/routes/search.tsx | facet type active | member or visitor as applicable | missing | missing |
| apps/web/src/routes/search.tsx | sort changed | member or visitor as applicable | missing | missing |
| apps/web/src/routes/search.tsx | facet index not ready | member or visitor as applicable | missing | missing |
| apps/web/src/routes/search.tsx | phone filter layout | member or visitor as applicable | missing | missing |
