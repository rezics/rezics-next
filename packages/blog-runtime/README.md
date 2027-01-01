# Independent Blog runtime

The [standalone app](../../apps/blog/README.md) and [Blog CLI](../blog-cli/README.md) share
the same [Bun entry points](src/index.ts). A deployment has one Page. The public site URL
supplies the canonical origin and optional path prefix.

```ts
import { buildBlog, createBlogHandler, loadBlogTheme } from '@rezics/blog-runtime';

const config = {
  siteUrl: 'https://press.example/notes',
  pageId: process.env.REZICS_BLOG_PAGE_ID!,
  webUrl: 'https://rezics.com',
  apiUrl: 'https://api.rezics.com',
  theme: await loadBlogTheme('./theme.js'),
};

await buildBlog(config, 'dist');
Bun.serve({ hostname: '127.0.0.1', port: 4100, fetch: createBlogHandler(config) });
```

Omit `theme` to render the Page's visual settings with the built-in designs. Keep
the host-provided navigation, actions, entry links, search controls, article body,
discussion link and footer when writing [custom themes](../blog-theme/README.md).
Server markup and the interactive document share the same reader. Custom layouts that
draw article covers directly can use `blogImageSource(entry.coverUrl, props.imageOrigin)`
from `@rezics/blog-theme` to resolve a native upload against the correct Web host. When packaging an
application as one script, embed the browser module as shown in the
[CLI bundler](../blog-cli/src/bundle.ts).

## Data source

`apiUrl` uses a fresh anonymous client per read. For local data, supply a
[BlogSource](src/source.ts) instead. Mark an unlinked project with `local: true` to omit
account actions. Supply ordered public summaries for the requested Page, apply filters
before reporting results and advance cursors through sparse windows. A null cursor
ends the listing. A detail read returns the selected body or null.

A source must reject withdrawn content and change the stamp whenever Page settings,
public revisions or scheduled releases alter what can be exported. The [exporter](src/static.ts)
compares every window and detail against the opening stamp. It rereads the first window
before replacing the output. Retry a failed export from the current Page. The
[withdrawal case](test/export.test.ts) covers a sparse first window, a late change and
removal of old HTML and search data on the next successful generation.

## Cost

A connected visit fetches one window of up to 20 summaries or one article. Static
generation walks the full cursor chain once, reads each document once and keeps bounded
buffers for the home, pages, archive, feeds, search and sitemap files. Total work grows
with the source records and their content. The previous generation remains on disk
while the replacement is written. RSS and Atom pages use the same article windows as
the static home listing. Follow each feed's `rel="next"` link until it is absent.

Selecting a parent option includes entries filed under its descendants.
Static search indexes titles, summaries and body text with spoilers omitted. Each file
closes at 20 records or after the first record reaching 512 KiB. One visit loads at most
five files, stops on the first matching batch and saves continuation in the next link.
A rare match can take a full traversal. Connected search uses Kernel filters and cursors.
For an HTML listing, the handler reads up to four consecutive windows while the results
are empty. It checks the same Page, publication stamp and visibility at each step. A remaining
continuation uses the last window's next link. Feed clients keep the original cursor chain.
