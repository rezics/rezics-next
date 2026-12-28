# Reference library

This directory keeps reusable, dated product-structure evidence. The
[workflow](../docs/development/reference-audit.md) maps a reference batch to a REZICS design and verified implementation.

Use one directory per domain. Group multiple relevant products and page types in each batch. Keep these distinct:

- **Reference structure:** dated source links, viewer and viewport, page and section order, item types, fields,
  actions, destination and state behavior. Label blocked or inferred parts.
- **REZICS structure:** alternatives, chosen layout and routing, shared components, domain-specific configuration,
  required data and permissions, and the coverage to implement.
- **Verification:** links to the actual Stories, acceptance and revision as they land. Do not declare unavailable
  native or mobile behavior verified.

Keep raw reference material and temporary captures in the Git-ignored `.reference/`. Keep original summaries and
normalized structural notes here, not third-party bundles, assets, or full source dumps.
This library is research and design evidence; production behavior remains in the owning product documents.

## Batches

- [Browser workspaces and mixed resources](browser/workspace.md) (desktop, mobile and agent interactions).

- [Books Zone: reference structure](zone/books/reference-structure.md) and [REZICS design](zone/books/rezics-structure.md)
  (KadoKado, WebNovel and WebNovel Urban).
- Games Zone: [Steam and GOG page structures](zone/games/first-party-structure.md) and
  [REZICS design](zone/games/rezics-structure.md).
- Software Zone: [Flathub and Snap Store page structures](zone/software/first-party-structure.md) and
  [REZICS design](zone/software/rezics-structure.md).
- [Web navigation study](web/reference-structure.md) and [rebuild proposal](web/rezics-structure.md)
  (Accounts, Realm discovery and operations, Studio and the wider route review).

- [Account access review](web/account-access.md) (Apple, Google and GitHub).
- [Title navigation and review scores](web/title-reviews.md) (IMDb, with the Games Zone comparison).
- [Finding a previous thought while writing](web/memo-entry.md) (Memos, flomo and Craft).
- [Sort, View and actions on a selection](web/toolbars.md) (Library, Search and Studio).

- Web Library: [Recognizing a private upload](web/media-inventory.md).

- [Component composition](web/component-composition.md) (GOV.UK, USWDS, GitHub Primer, Shopify and Storybook).

- [Product handbook navigation](handbook/navigation.md) (GitHub Docs and Cloudflare Docs).
