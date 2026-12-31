# Bangumi Game first publication date

The type-4 [category](README.md#bangumi-people-works-and-games) selects the work first.
Games, applications and add-ons can carry a cited `schema:datePublished` from their
shared Game template. Only games receive game environment, player count and source genres.
Selected-family envelopes use `cross-media-entities@17+bangumi@18` so a change in either
mapping refreshes the selected row.

Accept one unqualified ISO Gregorian `发行日期` value (`YYYY`, `YYYY-MM` or `YYYY-MM-DD`).
Preserve its precision and cite the exact Bangumi subject URL. Withhold duplicates, invalid
dates and qualified platform, market, edition or region dates. The top-level `date` does
not supply a fallback, release identity or work relationship. Type-3/6 dates and TVAnime
original runs retain their own rules.

Ordinary registration remains proposal-only. Explicit local showcase review
intent uses the existing finite publication manifest and journal to authorize
separate current acceptance and adoption commands. Selected-family records
retain the `bangumi_cross_media` alias, exact provider key and unversioned source
state when no provider revision exists. A corrected source refresh offers a new
candidate on the acknowledged UUID; sealed commands and independently adopted
facts remain unchanged. Missing or unsupported dates do not retract facts.
Reopen, exact unknown-send replay, source admission and facts fences continue
through the existing importer and publication journey.

- Touches: one admitted type-4 work and at most one cited
  `schema:datePublished` candidate.
- Bound: one shared Game-field scan visits at most 64 top-level fields, at most
  16 combined diagnostic entries, and the
  existing 65,536-character infobox plus 64 KiB projected source/command
  envelopes. The parser does not recursively evaluate wiki syntax or fetch a
  linked page.
- Growth check: `services/importer/tests/bangumi-game-publication.test.ts`
  covers ordinary and selected-family proposals, qualified omission and a
  corrected partial date. `services/kernel/test/imports/bangumi-game-publication.test.ts`
  covers the acknowledged UUID, independent acceptance/adoption, exact current
  value/citation and the facts fence. Native acceptance remains deferred to
  integration.
