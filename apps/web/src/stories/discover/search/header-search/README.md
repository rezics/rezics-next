# Header Search

The reusable region lives in `search/header-search/`. AppShell mounts it once. The same native input stays in the
pill, expanded panel and phone sheet. Route query and facet data enter through the ordinary GET form. ScopeChip
and ShellSearch remain re-exports for existing callers.
The [search interface contract](../../../../search/README.md) owns desktop centring, the compact transition, coherent
surface paint and control focus. Filters remains on the left of the second row.

General Search requires an admitted local action for scoped submission. Primary lists submit through
the current route's callback and keep private text out of suggestions and history. Removing the chip explicitly returns to global search.
Global suggestions never run with a scope. An optional scoped suggestion loader must enforce that scope itself.
No advanced search admission or Zone source is opened. `slots.ask` is empty and renders nothing.

The Search page owns one filter draft. Opening Filters in the header moves the editor into the panel.
Dismissing it returns the same draft to the desktop sidebar or phone sheet. On other pages, Search opens
an editor for the active preset when it has a general Search destination. Preview shows up to three matches
without leaving the page. Enter submits the full query to the localized Search page.

The stories use a suggestion boundary adapted from the existing search recording. Errors reject; loading stays
pending until cancelled. FiltersOpen uses SearchPage and its ordinary fake route boundary. Every state is reached
through its play. No story represents native authority or visual approval.

Two stories use the actual page shell and memory router. `patterns-header-search--list-boundary` starts
in private Labels, leaves an unfinished prefix behind, switches back to the committed text and uses
Delete to search globally. Browser Back restores the original prefix. The interaction also checks
composition, held keys and focus on the same field. `patterns-header-search--catalogue-handoff`
starts on a Realm, adds and removes a Book condition, drops and restores the Realm, then continues typing.
The embedded catalogue owns its existing Filters entrance.

Sheet and SheetKeyboardSubmission explicitly select the sheet presentation, with focus containment and Escape
return at either toolbar size. Other states choose presentation responsively. Expanded covers keyboard focus and
recent discovery; Suggestions covers active-descendant selection. Display-only URLs are retired; viewport and theme
variations use toolbar globals on the behavior story.
