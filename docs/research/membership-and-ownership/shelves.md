# Organizing a collection across different types

[Current contract](../../capabilities/library/README.md)

Compare shared lists with type-specific shelves, personal scores and owned copies. [Library and Collections](../../capabilities/library/README.md)

## Comparison

| App | License | Front end | Layouts | Size control | Progress on the card | Layout remembered | Selection | Phone |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Kavita | GPL-3.0 | Angular 22 | Grid only. A list enum exists but is unused. Dashboard carousels. | None (theme variables) | 5px bar only while 0 < read < total; unread corner triangle | n/a; filter and sort in URL | Hover checkbox, then click toggles; shift range; long press; top bar | About 2 columns (inferred); filter drawer; menu becomes a modal |
| Komga next-ui | MIT | Vue 3, Vuetify 4 | Grid, list (a `table` enum is unused); overview rows | Slider 130–200px, default 150 | 10px bar on in-progress books; unread-count or check badge | Per view key in localStorage; filters URL-only | Hover circle, then click toggles; long press opens a sheet with "Select"; select all / add page | Grid forced at 3 columns below 600px; sheets; bottom selection bar |
| Komga classic | MIT | Vue 2, Vuetify 2 | Grid only; A–Z bar | None | 6px bar; unread tick or count | Per library in localStorage, mirrored to URL | Hover circle, shift range | 2 columns |
| Stump | MIT (web); `apps/expo` GPL-3.0 | React 19, Tailwind 4 | Grid, table with column picker; fanned series stacks | 6 named presets mapped to columns per device class | Bar under the cover plus "NN% · N pages left" / "Completed" | Per view in localStorage; density global; filters in URL | None in the web app | Default 2 columns (1–4); table allowed |
| Audiobookshelf | GPL-3.0 | Nuxt 2, Tailwind | Grid drawn as shelf rows (wooden or plain, set by admin); collapse series | 9 presets (60–220) on a floating −/+ pill | Bottom-edge bar, yellow in progress, green finished | Global in localStorage, mirrored to URL | Hover radio, then click toggles; shift range; app bar replaced | Columns from a width formula; tab strip |
| Jellyfin web | GPL-2.0+ | React 18, MUI 6 (plus a legacy JS app) | Grid with image types (poster, thumb, banner…), list; legacy has 6 view styles | None (CSS % widths) | Bar in footer only when partly played; check or unplayed count | Per library and tab in localStorage | 550ms long press or "Select" menu entry; top bar with ⋮ | 3 portrait columns; toolbar wraps |
| Suwayomi WebUI | MPL-2.0 | React 19, MUI | Compact grid, comfortable grid, list | Item-width slider 100–1000px, in settings | None; unread and downloaded badges (off by default) | Server: display global, sort and filter per category | Toolbar select-all; shift or long-press range; FAB | Width formula; options bottom sheet; bottom nav |
| Koodo Reader | AGPL-3.0 | React 19 | Card grid, list, cover-detail cards; 2×2 collection mosaics | Scale slider 0.6–2.0 | Text "New", "37.25%", "Done" | Global (localStorage plus sync) | Hover check, menu, shift range | No phone layout |
| Readest | AGPL-3.0 | Next.js 16, Tauri | Grid, list, per-shelf carousel; group mosaics; rule-based shelves stacked | Auto columns by breakpoint, or a manual number | "NN%" text; FINISHED / ON HOLD chips | Local settings plus URL; shelf definitions synced | Select button, 500ms long press, select all; bottom bar | Auto 3 columns; long press; pull to refresh |
| BookOrbit | AGPL-3.0 plus §7 terms | Vue 3.5, Tailwind 4 | Grid, list, table (26 columns, presets, density); series stack cards | Cover-size slider 100–280px plus gap slider | 3px bar, status icon; overlays chosen by the user | Mode global (local); cover size per view; optional server sync | Select toggle, shift range from anchor, "select all N matching"; bottom pill | Table becomes grid below 768px; display bottom sheet; first tap reveals actions |
| BookLore | AGPL-3.0 | Angular 21, PrimeNG | Grid, table | Scale slider 0.5–1.5×; 2/3/4-column buttons on phone | Up to 3 stacked bars | Server: global plus per library or shelf, overridden by URL | Hover checkbox, Ctrl and shift | 2/3/4 column presets |
| Calibre-Web | GPL-3.0 | Flask, Jinja, Bootstrap 3 | Grid, editable table (separate page) | None | None (a read tick only) | Server `view_settings` per view | Table only: checkbox, select all | 2 columns; sort hidden on phones |
| Calibre-Web-Automated | GPL-3.0 | Same as Calibre-Web | Adds rule-based "magic shelves" | None | Detail page only | Same as Calibre-Web | Table toolbar, shift range | 3 columns; sort as a scrolling chip row |
| BookWyrm | Anti-Capitalist v1.4 | Django, Bulma | Table only; shelf strips on the profile | None | None on the shelf | n/a; sort and filter in URL | None | Table rows become labelled stacked cards |
| Ryot | GPL-3.0 | React Router 7, Mantine 8 | Grid only | None | 4px bar at the bottom edge | n/a; filters in URL; saved presets on server | Bulk mode per collection; select all matching | 2 columns |
| Yamtrack | AGPL-3.0 | Django, HTMX, Alpine, Tailwind | Grid, table | None | Status-coloured strip that is also the progress bar; "12 / 24" | Server, per media type (layout, sort, status) | None | 2 columns; table scrolls sideways |
| Seanime | GPL-3.0 | React 19 SPA, Tailwind | Grid, carousel, sections per status | None | 4px top bar (CURRENT only); "3/12" badge | Home sections on server; other views in memory | None | 2 columns; hover popup hidden |

## Patterns most apps share

1. **The cover grid is the primary layout.** It is the default in 15 of 16 apps; BookWyrm, a table, is the exception.
2. **A second, text-dense layout is common.** 10 of 16 offer a list or table beside the grid:
   - Komga next-ui, Jellyfin, Suwayomi, Koodo and Readest have a list.
   - Stump, BookLore, Calibre-Web and Yamtrack have a table.
   - BookOrbit has both.
3. **Grid size is controlled by the reader in 8 of 16 apps.** The mechanisms differ:
   - A px slider: Komga, BookOrbit, Suwayomi.
   - A scale slider: Koodo, BookLore.
   - Named presets: Stump (6, mapped to columns per device class), Audiobookshelf (9 steps).
   - Columns: Readest uses auto columns or a manual number; BookLore uses 2/3/4 buttons on phones.
4. **Phone grids sit at 2–3 columns, and nobody forces a list on phones.**
   - 3 columns: Komga, Jellyfin, Readest, CWA.
   - 2 columns: Kavita, Stump, Ryot, Yamtrack, Seanime, Calibre-Web, BookOrbit at default size.
   - Komga forces the grid on phones; BookOrbit swaps the table for the grid below 768px; BookWyrm turns table rows into labelled stacked cards.
5. **Progress is a thin bar on the cover edge.** 10 apps do this: Kavita, Komga, Audiobookshelf, Jellyfin, Ryot, BookOrbit, BookLore, Yamtrack, Seanime and Stump.
   - Several show it only while the item is in progress and hide it once finished (Kavita, Komga, Jellyfin, Seanime).
   - A count as text ("3/12", "12 / 24", "NN% · N pages left") is the second signal (Seanime, Yamtrack, Stump, Readest).
   - An unread or new-units count badge marks items with unread or unwatched units: Kavita, Komga, Jellyfin, Suwayomi, Seanime.
6. **Titles clamp to 1–2 lines.**
   - 2 lines: Komga, Stump, Suwayomi, Koodo, Seanime, BookOrbit.
   - 1 line: Kavita, Jellyfin, Ryot, Yamtrack, Readest, Audiobookshelf.
   - Audiobookshelf and Komga make the secondary line show the active sort key ("Added …", "Finished …", "Last progress …"). This explains the order without adding columns.
7. **Covers keep a fixed cell ratio.** Mismatched covers are handled in one of three ways:
   - Contain over a blurred copy: Audiobookshelf, BookOrbit.
   - Crop: Komga, Jellyfin, Stump, Suwayomi, Yamtrack.
   - Let the reader choose crop or fit: Readest, BookOrbit, Komga classic.

   Stretching (Kavita's default `object-fit: fill`, BookLore portrait covers) is the outlier. Missing covers get a generated panel with the title and author in Audiobookshelf, Readest, BookOrbit, BookWyrm and Koodo.

8. **The layout choice is remembered.**
   - Per view, library or media type: Komga, Stump, Jellyfin, Yamtrack, BookLore, Calibre-Web, BookOrbit (cover size).
   - Globally: Audiobookshelf, Koodo, Readest, Suwayomi.
   - On the server, so it follows the reader across devices: Yamtrack, BookLore, Calibre-Web, Suwayomi, BookOrbit (opt-in).
   - In local storage only: Komga next-ui, Stump, Jellyfin modern.
9. **Sort and filter state lives in the URL.** This is so in 11 apps: Kavita, both Komga UIs, Stump, Audiobookshelf, Readest, BookWyrm, Ryot, BookLore, Yamtrack, Calibre-Web, and Jellyfin (tab only).
   - When the URL carries no state, three apps fall back to stored preferences: Audiobookshelf, BookLore, Readest.
   - Active filters show as a badge or chips with a reset (BookOrbit, Komga, Jellyfin, Ryot, Seanime).
10. **Selection has a common shape.**
    - Desktop: a checkbox on the cover on hover. Once anything is selected, a click toggles instead of navigating (Kavita, Komga, Audiobookshelf, Koodo, BookLore).
    - Shift-click selects a range in 8 apps.
    - Touch: a long press of 300–1000ms (Kavita, Jellyfin, Readest, Suwayomi; Komga via a sheet).
    - An explicit Select button: BookOrbit, Readest, Suwayomi.
    - The most common bulk action is setting the status. BookOrbit and Ryot can extend the selection to "all N matching" the current query.
11. **Per-item menus open three ways:** a kebab (always shown, or on hover), right-click, and long press. The status actions, add to collection and Select are the common core. On phones the menu becomes a bottom sheet or modal (Komga, Kavita).
12. **Empty states split into "nothing here" and "nothing matches".**
    - Separate wording plus a "Clear filters" button: Komga, Audiobookshelf, BookOrbit, Stump, BookWyrm, Suwayomi, Kavita.
    - A call to action on an empty library: Yamtrack, Readest, BookWyrm, Seanime, Audiobookshelf (admins).
13. **A "continue" entry point appears in 10 apps.** It is a row, carousel or section ahead of the full shelf: Audiobookshelf, Jellyfin, Kavita, Komga, Stump, Seanime, BookOrbit, Readest, Ryot, Yamtrack.
14. **Explicit statuses come from the trackers.**
    - Yamtrack has exactly REZICS's five: Planning, In progress, Completed, Paused, Dropped.
    - Seanime uses AniList's statuses; BookWyrm has 4; Readest 4; BookOrbit 8; BookLore 9.
    - The comic and book servers derive unread / in progress / read from progress instead, so they cannot express paused or dropped.
    - Grouping by status appears as tabs (BookWyrm, Suwayomi categories with counts), as sections with counts (Seanime "All lists"), as a status filter (Yamtrack), or as group-by-status (Readest).
