# Choose a product

Open [Products](../routes/products.tsx) at `/products`. Pick a task to go straight to that
product. Writing tools come first, followed by tools for checking sources and then for
organizing and exploring. On a phone the same choices appear in a single column.
Use Tab to move through them and Enter to open one. Back returns to the choice you made.

Bookmark a product after opening it. To get a link before leaving the directory, open
**Help & direct links**, select a product and choose **Copy link**. If the browser blocks
copying, copy the selected address manually. Escape returns to the copy button. Change the
language in the site menu before copying to get a link in that language.

A start link carries no work, account details or selected record. Sign in with the account
that owns the work to return to it. Individual products handle sign-in, permissions,
feature availability and recovery. To share an item, use that product’s sharing controls.

## Topic guides

A reading club can write chapter notes in a Zone. A games group can use the same tools
for its house rules. **Discover Zones** opens the current public directory or its
configured guide. **Create Zone** opens the starter choices. Books uses the same
[Zone configuration](../../../../docs/zones.md) and public access rules.

## Maintaining the directory

Use the [shell’s product names and start paths](../shell/product-navigation.ts) and
[icons](../shell/product-icons.ts). Keep one concrete task per product in each language
in [copy.ts](copy.ts). The [directory](directory.tsx) renders ordinary links without
preloading destinations or querying private work. The shell supplies session state.
The [product plan](../../../../docs/product-entries.md) describes which jobs belong together.

The optional [examples](guides.tsx) come from the [public directory](../../../../docs/zones.md#public-directory)
after hydration. Each refresh requests one anonymous directory window or checks the
configured Zone home. Show up to three entries in directory order. Never follow cursors
to fill gaps, guess a guide address or fall back to a broader directory when a binding
is unavailable. Keep product links and the two Zone actions usable without the sample.

On Back, restore a guide link only after its current disclosure. If it has disappeared,
return to **Discover Zones**. Preserve focus if the visitor has already moved on.
The [routed stories](../stories/discover/directories/products.stories.tsx) cover guest
and member visits, unavailable guides and withdrawal during a delayed return.
