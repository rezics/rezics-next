# Choose a product

Open [Products](../routes/products.tsx) at `/products`. Tab moves through the
choices. Enter opens one. Use a section shortcut to move the focus without
adding a stop to Back. A lock marks a choice that requires sign-in.

## Choose shortcuts

Open **Shortcuts** on Products or beside a product or task result. The
picker starts with your search. Check the action under the name, add up to
six links, move the one you want first to the top and choose **Save**.
A pin marks it in the results. A lock means opening it requires sign-in.

[Try the sample menu](https://storybook.rezics.com/?path=/story/discover-products--writing-shortcuts).
Add **Dialogue** and **New private note**, open Dialogue and use the grid
next to its name to start a private note. To restore the usual menu, remove
your shortcuts and save.

Guest [shortcuts](shortcuts.tsx) stay in this browser on this site. Signing
in opens a separate menu for that account. Its saved order syncs by
default. Check status, pause or resume beside **Shortcuts** on Products.
When paused or without access to account sync, your changes stay local.

Save works offline while your account is available. Return to Products or
open a product menu when connected. The [sync adapter](shortcut-sync.tsx)
shares the whole order, including removals. If both menus changed, compare
their ordered lists on Products and choose which one to keep. If the menu
changes while you are editing, your choices stay visible. Close and reopen
the editor to work from the latest order.

Only [current directory destinations](shortcut-targets.ts) can become
links. Each site supplies its own labels and applies its usual access checks.
If a local shortcut has disappeared, review the remaining links and save
to keep those shown. An unrecognized incoming menu cannot replace yours.

The [GitLab and Notion comparison](../../../../docs/research/product-visits/toolpins.md)
informs the choice of actions. The [store](shortcut-store.ts) uses one
[Web Lock](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API)
per menu so a local save and an incoming update cannot both replace the
same order. Browsers without Web Locks keep local editing. The
[storage event](https://developer.mozilla.org/en-US/docs/Web/API/Window/storage_event)
updates other tabs. The writing tab refreshes its own links immediately.

## Find a tool

Choose the search field at the top or press **Ctrl+K** (**Command+K** on Mac).
With **This page** selected, enter a product, task, source or format and press
Enter. This searches the directory. Choose **Search REZICS** to look up
published content.

[Try a reading plan in Storybook](https://storybook.rezics.com/?path=/story/discover-products--reading-plan)
as a sample guest. Search for **choose chapters** or **reading order**.
With the site in Simplified or Traditional Chinese, try **读书计划**, **讀書計畫** or **閱讀計劃**.

- To start from a title, open **Reading plan** under **Reading**. Choose
  a work, then [choose chapters](../library/collections/README.md#chapter-plans)
  in your edition. You can download the plan. Sign in to save a private list.
- Already have a file? Search for **reading plan JSON**. Follow **Open an export**
  to open the file in Lists. Back returns to the file result, even when another
  link opens the same tool.

The section links also take you straight to related tools.

- **Writing** includes New private note, Journal, Templates, notebooks, tables and drafts.
- **Reading** takes you to books, saved passages and loans. For study cards,
  open **Account bookmarks**, then choose **Study cards**. **Review log**
  finds this same entry. To keep a **fanfiction tracker** on your own,
  choose **Fic → My shelf**. **Find fic** searches your earlier notes.
  **Find a story for me** and **Routes and endings** share
  [Compare](../features/catalogue/subject-comparison/endings/README.md).
- **Community** includes discussions, Realms and personal feeds. Open
  **Author updates** for the reading queue.

Choose **Show all products** to start again. Back from a tool restores the
last filter and choice in the same directory visit. Reloading, changing
language or changing session starts fresh. A copied link omits the filter.

[Find](find.tsx) matches the displayed and English names, action hints and
file types and selected destination headings. For example, **Saved boards**
finds Rank even when the product is displayed as **排行**. The translated
heading beside the product tells you which action to look for once inside.
Choose the file result only if you have an export to open.

The directory keeps at most 80 characters for one history entry
in the current router. It never searches a person's notes or library. The
[comparison](../../../../docs/research/product-visits/findtool.md) illustrates
why two links to one tool can still describe different tasks.

[Shortcuts](shortcuts.tsx) matches the same English and local destinations as Find.
Match one action at a time. **Book club** and **共读** in Simplified Chinese
lead to Lists with **Reading dates**, while **Group comparison** leads to Rank.
A start link carries no meeting ID or comparison data. A year in books opens
Reading Insights after sign-in. For **My year in fic**, open [Fic](../library/fic/README.md)
in Lists and choose **My year**. That summary uses the current Fic shelf.

## Open an export

Choose **Imports** and type the source, format or original filename.
**Escape** clears the filter.
Open the matching tool and use the action named under the source. Several
JSON exports lead to Notes. Choose **Open table file** for a table backup.
For completed templates, choose **Import rows → Choose memo JSON** to
review answers as records. To recover the memos as notes, use
**Import & export → Import files** in Notes instead. For a Markdown
folder, choose your notebook first. The destination handles sign-in, access,
file review and any save. Back from a tool returns focus to its source link.

Match the file to the task. The [second download](../../../../docs/research/product-visits/fileway.md)
can have a number before the extension. Check which copy you chose in
the receiving tool.

- For `rezics-fic-link.json` from Connect, `rezics-fic.json` or a later part such as
  `rezics-fic-2.json`, go to **Fic → Import and export**. Check each part in Fic.
- For a spreadsheet export, search for **TSV**, **semicolon** or its source.
  Follow **Research table → Import rows**, set **Separator** before choosing the
  file and [check the columns](../../../../docs/capabilities/knowledge/research-table.md#bring-in-a-spreadsheet).
  A `.tsv` name suggests this action. The reader still starts on **Comma**.
- For `club.research-table.json` or another [starter](../../../../examples/opportunities/README.md),
  follow **Research table → Open table file**. The filename alone cannot validate a table.
- For `rezics-unfinished-page.json`, open **New private note** in the same account.
  Choose **Open draft file** while the editor is blank and review it before continuing.
- For a memo progress record, open the original file first.
- Choose **Import a Bangumi collection** for works. For episode marks,
  select the season in **Progress** and open **Compare episode marks**.
  A private pairing record needs the original episode file first, then
  **Resume from progress** in the same session.
- Choose **Shelf file** to recheck a location in **Copies → Check shelf**.
  An earlier observation is a suggestion during a new count.
- Choose **Benchmarks · Decision sheet** to review a sheet against current
  public reports. Saving the reviewed copy in this browser is separate.

For a saved study set, follow **Study cards → Transfer cards →
Transfer a saved set**. A card file stops at **Transfer cards**.

[Import choices](import-choices.ts) share [Library formats](../library/personal-list-import/formats.ts)
with the list picker. [Use the filename](../../../../docs/research/product-visits/filemap.md)
only as a hint. Keep the text filter on the page. Link only to a fixed
entry or section. A private action inside a public product, such as importing
memos, needs its own sign-in decision. See the [source comparison](../../../../docs/research/product-visits/openfile.md).

## Choose an address

The product name opens its start on the main REZICS site. For a link to that start, open
**Help & direct links**. Check the product or task and choose **Copy link**.
The first matching tool is selected for you. A single matching export can
also suggest its tool when the same start appears in the picker. You can
choose another product or task before copying.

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
configured guide. The examples below these actions come from public Zones.
Sign in to open the starter choices in **Create Zone**. Books uses the same
[Zone configuration](../../../../docs/capabilities/zones/README.md) and public access rules.

## Maintaining the directory

Use the [shell’s product names and start paths](../shell/product-navigation.ts) and
[icons](../shell/product-icons.ts). Keep one concrete task per product in each language
in [copy.ts](copy.ts). When people know a feature by its name inside the
product, reuse the destination’s translated label in [Find](find.tsx).
Share [task names](story-terms.ts) and [result order](tasks.tsx) with the
shortcut picker. Prefer an action over a passing mention in a description.
Keep named product matches first. Leave examples out of the search terms.
Each label describes one action. Keep private titles and saved searches out
of the directory. [Task shortcuts](tasks.tsx) reuse the destination headings,
access rules and localized paths for both the link and the address picker. A shortcut
can carry a fixed section such as account bookmarks. Keep a user’s current passage,
filters and private file data out of the address. The [directory](directory.tsx) renders ordinary links without
preloading destinations or querying private work. The shell supplies session state.
The [product plan](../../../../docs/products/entries.md) describes which jobs belong together.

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

The optional [examples](guides.tsx) come from the [public directory](../../../../docs/capabilities/zones/README.md#public-directory)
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
