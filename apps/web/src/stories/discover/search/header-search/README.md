# Header Search

The reusable region lives in `search/header-search/`. AppShell mounts it once. The same native input stays in the
pill, expanded panel and phone sheet. Route query and facet data enter through the ordinary GET form. ScopeChip
and ShellSearch remain re-exports for existing callers.
The [search interface contract](../../../../search/README.md) owns desktop centring, the compact transition, coherent
surface paint and control focus. A focused catalogue field describes the current selection below the keyword.
The summary is bounded even when the request carries many tag exclusions.

General Search requires an admitted local action for scoped submission. A catalogue uses its own Search
action with or without a title. **Search REZICS** explicitly leaves that catalogue. Private lists submit through
the current route's callback and keep private text out of suggestions and history. A list or resource scope chip
can still be removed. An optional scoped suggestion loader must enforce that scope itself.

The Search page owns one filter draft. Opening Filters in the header moves the editor into the panel.
Dismissing it returns the same draft to the desktop sidebar or phone sheet. On other pages, Search opens
an editor for the active preset when it has a general Search destination. Preview shows up to three matches
without leaving the page. Enter submits the full query to the localized Search page.

The stories use a suggestion boundary adapted from the existing search recording. Errors reject and loading
stays pending until cancelled. FiltersOpen clears the query and uses Backspace and Delete before opening the
same applied type and genre in SearchPage. Its play checks the retained draft after closing and reopening.
No story represents native authority or visual approval.

In the actual page shell and memory router, `patterns-header-search--list-boundary` starts
in private Labels, leaves an unfinished prefix behind, switches back to the committed text and uses
Delete to search globally. Browser Back restores the original prefix. The interaction also checks
composition, held keys and focus on the same field. `patterns-header-search--catalogue-handoff`
starts on a Realm, toggles the Book choice below the field, drops and restores the Realm, then continues typing.
The embedded catalogue owns its existing Filters entrance.

Sheet and SheetKeyboardSubmission explicitly select the sheet presentation, with focus containment and Escape
return at either toolbar size. Other states choose presentation responsively. Expanded covers keyboard focus and
recent discovery. Suggestions covers active-descendant selection. Viewport and theme
variations use toolbar globals on the behavior story.
