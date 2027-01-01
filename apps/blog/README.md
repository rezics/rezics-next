# Host a REZICS Blog

Use the Page UUID from its REZICS address. Enable Blog before serving readers.
The [standalone host](src/index.ts) uses the current anonymous Kernel reader.
Keep account credentials out of this process. The [publishing CLI](../../packages/blog-cli/README.md) owns local drafts, account commands and deployment hooks.

With the repository dependencies installed, run these commands in `apps/blog`.
Replace the two values with the public Page and the URL where readers will open the site.

```sh
export REZICS_BLOG_PAGE_ID="00000000-0000-4000-8000-000000000000"
export REZICS_BLOG_SITE_URL="https://journal.example/notes"
bun run start
```

The listener defaults to `127.0.0.1:4100`. Forward the path prefix unchanged, including
`/notes/` in the example. Use `HOST` and `PORT` to change the listener. Set
`REZICS_ORIGIN` for another Kernel origin and `REZICS_WEB_ORIGIN` for its corresponding
Web origin. They default to `https://api.rezics.com` and `https://rezics.com`.
Select a [trusted local theme](../../packages/blog-theme/README.md) with
`REZICS_BLOG_THEME=./theme.js`. A theme module executes in this process.

## Connected or static

The connected server checks access on each request. Keep the server's `no-store`
policy through any reverse proxy. Unlisted links can be shared directly. They carry
`noindex` and stay out of public feeds and static exports. Comments and following
open REZICS Web. A visitor signs in there and returns to the article discussion.

Run `bun run build` to export an enabled public Blog to `dist/`, or set
`REZICS_BLOG_OUTPUT` to a dedicated directory. An existing directory must be empty or
contain the previous build's `.rezics-blog` marker. A successful rebuild replaces its
entire contents. Keep source, uploads and hand-written files elsewhere.

Serve the directory under the configured URL, with directory indexes enabled and the
host's default HTML, XML, JavaScript, CSS and JSON content types. The export includes
`sitemap.xml`, `rss.xml`, `atom.xml`, localized article URLs, archive, site pages and
search data. Uploaded article images and covers resolve against the configured REZICS Web
origin. The site links to those images, so delivery still depends on the original publication.
Keep existing HTTPS URLs for externally hosted media, Page covers and avatars. Static
search and spoiler disclosure need JavaScript. Ordinary reading and archive links work without it.

**A static copy persists until you replace it.** Rebuild and deploy after a correction,
withdrawal, scheduled publication or audience change. Remove superseded files at the
destination and invalidate stale caches. If a Page becomes private or Blog is disabled,
remove the deployed copy immediately. The [runtime](../../packages/blog-runtime/README.md)
refuses new exports of that Page and preserves any earlier local build.
