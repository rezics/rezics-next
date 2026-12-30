# Screen detail showcase

The **Film and TV** Storybook stories use the mounted Subject routes and the original Observatory fixture in
`kernel/fixtures/anime-showcase.ts`. The companion film has its own original illustration and derived mock media. The main Film story opens at rest.
`FilmInteractions` exercises Cover, Details and Gallery without changing the initial verification story. The stories
use synthetic identities, text, scores, counts, evidence and relationships.

| Reference section or action                                                                  | REZICS surface and story                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Title, date, score, cover and watchlist                                                      | `Series`, `Film`, `SignedOut` and `RatingSources` show the shared identity, admitted rating, cover and Library actions. `CoverWithheld` uses `SubjectRead.summary.cover.withheld` and the shared reveal control.                                                                                                                                                                                                                                                                                                                                                                  |
| Trailer, Videos and Photos                                                                   | `Film` shows a production-specific cover and a Gallery preview with six mock clips and five original still crops. `FilmGallery` and `FilmInteractions` use the released `rezics:galleryImage` and `rezics:galleryVideo` properties, the canonical Gallery tab, the shared Artwork reveal and six labeled links to time ranges in the MDN sample video.                                                                                                                                                                                                                            |
| Synopsis and Storyline                                                                       | `Series` expands the original multi-paragraph `schema:abstract` document in place. `Film` reads a short `SubjectRead.subject.descriptions` value. `SparseSeason` has neither.                                                                                                                                                                                                                                                                                                                                                                                                     |
| Directors, writers, stars, Top Cast and Cast & crew                                          | `Series` shows two independently linked directors in native order and a voice role linked to its character through `wdt:P725` qualified by `wdt:P453`. `Credits`, `FilmCredits` and `Characters` open the native full views. SeriesInteractions opens Credits through More by keyboard and returns to Overview. The current Movie and TVSeries types release voice credits and characters. They have no released `schema:actor` property.                                                                                                                                         |
| Seasons and episodes                                                                         | `Series`, `Season`, `Contents`, `LaterEpisodeWindow` and `Episode` use the released inverse `schema:isPartOf` link window and exact continuation and return. `SparseSeason` shows an empty episode window, `FailedEpisodeRetry` recovers a 503, and `EpisodesWithheld` shows the existing partial disclosure state. `Film` has no episode region. Personal completion stays in `MemberProgress`.                                                                                                                                                                                  |
| User reviews, review scores and topical conversation                                         | `Series` and `Film` show the admitted review sample. `Reviews`, `Discussion` and `Lists` open the native community destinations. `RatingSources` exercises the supplied audience, realm and external figures. The community thread read carries review posts and vote citations. It has no aggregate review synopsis, critic ranking or generated themes.                                                                                                                                                                                                                         |
| More like this, Related interests, Top picks, related thematic carousels and More to explore | `Relations` and `Lists` exercise the released links and public collections. The Screen template has no editorial recommendation, personalized ranking or streaming-availability read. `Film` and `Series` show only supplied related works.                                                                                                                                                                                                                                                                                                                                       |
| Details and Technical specs                                                                  | `Series`, `Film`, `Details` and `FilmDetails` cover the dated, linked or scalar facts admitted by the release, including `schema:datePublished`, `schema:inLanguage`, `schema:duration`, `schema:url`, `schema:genre` and `schema:productionCompany`. The native Details and Sources views own additional names and evidence. The Movie and TVSeries property lists have no `schema:countryOfOrigin` or `schema:locationCreated`, distribution windows or format specifications for sound, colour and aspect ratio. `Film` exercises their absence with otherwise dense metadata. |
| Parents guide, Trivia, FAQ, Awards, Box office, Related news and rental links                | Movie and TVSeries support no released advisory fields or narrative Parents Guide view. The selected definitions also have no published `schema:contentRating` or `schema:award` fact for these kinds. The Film scene exercises their absence with valid synopsis, Gallery and Details. Reader suitability still applies in `CoverWithheld`. The film's public offers read is an exact empty fixture, and the private order/access route remains available.                                                                                                                       |
| Contribute to this page and source evidence                                                  | `Series` and `Film` keep permission-gated editorial and assertion entry links, including Sources. Existing **Screen Correction Visit** stories cover exact current-context evidence, denied edits and return. `FailedPageRetry` uses the mounted page failure state.                                                                                                                                                                                                                                                                                                              |

## Follow a character between works

Open `Characters` from the series and compare it with `FilmCharacters`. Nagi leads the series at 24.
In the film she is 25 and has two voice credits. The driver leads the film and appears in its live-action
prologue. The two appearances and 111 cast credits have independent lists. Switch to full spoilers to
reveal one more trait on Nagi's profile, then hide spoilers to remove it without hiding her portrait.

## Find the last episode

In `Episode`, the second window opens at episode 21. Choose episode 22, return to its highlighted
membership and open **Season ratings** from the episode to inspect the season’s own reviews.
`ChooseNearbyEpisode` covers the keyboard return. In `DirectEpisode`, a guest opens episode 10 without
a prior list visit. Browse the first window horizontally or choose **See all** beside discussion.
Choose **Later entries** and then episode 21. The list stays open and the return link targets that window.

In `EpisodeWithVideo`, episodes 12 and 13 use the sample stream. Browse the same list beside the
player and switch to chapters or transcript. Closing returns focus to the control that opened it.
The series reuses its local landscape illustrations as sample episode artwork.

In `Season`, swipe the range choices on a phone. The first group lists episodes 1–5 vertically.
Choose 16–20, open The Winter Triangle and go Back. The same range and row should be in view.
Choose 21–22 and open the finale. Its return restores 21–22 with a light background on episode 22.
The next return leads to Season One on the series page. `PublicEpisodeReturn` exercises that
journey on the mounted router. In `PublicRecovery`, retry the failed read and follow the right
arrow past an empty range. `RecoverLaterEpisode` checks that the finale is still available.
Use `SeriesWithSpecialAndPartialOrder` and `SpoilerChoice` to compare non-numeric, unnumbered
and concealed entries.

## Film reference coverage

The initial IMDb reference at 1280 × 900 contains eight top-level Details rows, including its company-credits
destination. It offers six video tiles and five visible image tiles plus a link to all photos. The 390 × 844
layout shows six video tiles in its rendered section and four image tiles in its photo crop. The reference
publishes 142 videos and 1,310 photos. The cast overview has 18 credited people and a 99+ label. User reviews
show three featured reviews, and the Parents Guide preview presents five advisory categories. Box office and
Tech specs each have four rows.

The Film Demo supplies eight released Details fields, with four independently rendered language values. Its
production-company row has a real Credits destination beside the independent company link. Six independent Video works with optional external viewing links and five image attachments populate the current Gallery read. The native Gallery contract has no aggregate or
continuation for a larger unseen photo or video catalogue. The synthetic Cast fixture has 111 exact credits
and the native Subject read exposes a 12-occurrence relation preview. The Credits route retains the full
population and its native continued query. Film has three featured review slots and seven synthetic reviews
in its published story dataset. Revenue figures, format specifications and safety advisories have no released
Screen source for this story.

The cover was generated with the built-in image generator from an original brief for an illustrated evening
city bus on a coastal seawall, with a morning star, amber windows and an unmarked letter. The Gallery stills
use crops of that illustration. Storybook's static media transport owns the still derivatives. The external
sample links exercise the native outbound video control with [MDN's video example](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/video#try_it).
