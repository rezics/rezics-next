# Choose a product

Open [Products](../routes/products.tsx) at `/products`. Pick a task to go straight to that
product. Writing tools come first, followed by tools for checking sources and then for
organizing and exploring. On a phone the same choices appear in a single column.
Use Tab to move through them and Enter to open one. Back returns to the choice you made.

Use **Reading** to find a book, resume a session, review a bookmarked passage or
check a loan. **Community** includes public discussions and Realms, personal feeds,
follows, drafts and published logs. The shortcuts move focus to the section without an
extra stop in Back history. A lock marks a destination that needs sign-in.

## Open an export

Choose **Imports** and type the source or format. **Escape** clears the filter.
Open the matching tool and use the action named under the source. For a Markdown
folder, choose your notebook first. The destination handles sign-in, access,
file review and any save. Back from a tool returns focus to its source link.

[Import choices](imports.tsx) share [Library formats](../library/personal-list-import/formats.ts)
with the list picker. Keep the text filter on the page. Link only to a fixed
entry or section. A private action inside a public product, such as importing
memos, needs its own sign-in decision. See the [source comparison](../../../../docs/research/product-visits/openfile.md).

## Choose an address

The product name opens its start on the main REZICS site. For a link to that start, open
**Help & direct links**, select a product or task and choose **Copy link**.

Some products also have their own websites. Choose an address under the product to open
that site, or use **Copy link** beside it. When several addresses are listed, each opens
the product on the displayed website. You may need to sign in again there. Bookmark the
one you want to return to. The main REZICS link remains available for every product.

Change the site language before copying to get a link in that language. If the browser
blocks copying, copy the selected address manually. Escape returns to the copy button.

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
in [copy.ts](copy.ts). [Task shortcuts](tasks.tsx) reuse the destination headings,
access rules and localized paths for both the link and the address picker. A shortcut
can carry a fixed section such as account bookmarks. Keep a user’s current passage,
filters and private file data out of the address. The [directory](directory.tsx) renders ordinary links without
preloading destinations or querying private work. The shell supplies session state.
The [product plan](../../../../docs/product-entries.md) describes which jobs belong together.

### Website availability

The [route loader](sites.ts) reads the [validated deployment](../../docs/public-pages.md#product-addresses)
once per visit. The [server projection](sites.server.ts) accepts only a request to Main.
It groups active sites by the named product that owns their exact start, preserving
declaration order. Installation, routing and the directory use the same product key. The result
contains just product keys and HTTPS origins. Redirects, Zone bindings, other entrances
and unused registrations stay out of the result. The projection makes no outbound calls.

The server renders the same result that the browser hydrates. The document and server
function use private, no-store responses. Back waits for a fresh declaration. A missing,
invalid or failed read leaves the ordinary links intact. The optional read has a
three-second deadline. Each website link and its copy control use the same localized start
on that origin, with no forwarded search or fragment. Website links omit the referrer.
Canonical and language links continue to use Main.

### Guide availability

The optional [examples](guides.tsx) come from the [public directory](../../../../docs/zones.md#public-directory)
after hydration. Each refresh requests one anonymous directory window or checks the
configured Zone home. Show up to three entries in directory order. Never follow cursors
to fill gaps, guess a guide address or fall back to a broader directory when a binding
is unavailable. Keep product links and the two Zone actions usable without the sample.

On Back, restore a guide link only after its current disclosure. If it has disappeared,
return to **Discover Zones**. Preserve focus if the visitor has already moved on.
The [routed stories](../stories/discover/directories/products.stories.tsx) cover guest
and member visits, multiple websites, unavailable guides and withdrawals on return.
The [projection fixture](../../tests/product-directory-sites.test.ts) checks the exact
public result and refusal on a sibling site or invalid deployment.
