# REZICS Blog themes

`@rezics/blog-theme` renders the same Page and published revision in Web, the appearance preview and the
[independent site](../../apps/blog/README.md). A designer changes the Page's appearance. A site operator can
also supply a React layout for their deployment.

## Design a Page

Start with `blogThemePresets.journal` for a chronological stream with a masthead, or `blogThemePresets.folio`
for a cover grid and side navigation. Both fit the available column. The header folds above the content when
the preview or device is too narrow for a sidebar. `defaultBlogTheme` selects Journal.

Use `parseBlogTheme` from `@rezics/blog` before previewing, importing or saving edited JSON. It returns
[BlogThemeSettings](../blog/src/theme.ts) or throws. Pass the settings to the `setTheme` Page command with the
current `expectedVersionId`. Keep the previous settings until the write succeeds. The optional `name` describes
the design and stays separate from the public Page title.

- `theme` controls headline typography and image treatment. `surface`, `accent`, `font` and `measure` control
  the paper, color, prose and line length. The renderer adjusts hard-to-read link colors for the selected surface.
- `listing` selects `stream`, `grid` or the compact `index` of titles and dates. `header` selects `masthead` or
  `sidebar`. `cover` shows images wide, in the text column or hidden. Authored images inside a document keep
  their own disclosure behavior.
- `home` orders `intro`, `links` and `posts`. Keep `posts` once. The other sections are optional. Up to twelve
  curated `links` may point to HTTPS URLs or root-relative paths. A leading slash starts at the current host's
  root, even when the blog lives in a subdirectory. Use an absolute HTTPS address for a fixed cross-site target.

## Author a layout

From a [CLI project](../blog-cli/README.md), run `rezics-blog theme` to create `theme.js`. Replace its contents
with a factory such as this one. The CLI supplies React's `createElement` and the SDK, so the project can run
without installing workspace packages.

```js
export default ({ defineBlogTheme, BlogFrame, BlogContents, createElement: h }) =>
  defineBlogTheme({
    name: 'Margin',
    css: `
      .margin { margin: auto; max-width: 62rem; padding: 4%; }
      .margin header.site, .margin .menu { display: flex; flex-wrap: wrap; align-items: center; gap: 1rem; }
      .margin header.site { border-bottom: 2px solid var(--destination); padding-bottom: 1em; }
      .margin .name { margin: 0 auto 0 0; font: bold 1.5rem Georgia, serif; }
      .margin a { color: var(--destination); }
      .margin .blog-content { padding-block: 2rem; }
    `,
    View(props) {
      const { page, view, homeHref, navigation, actions, footer } = props;
      const name = view.kind === 'home' ? 'h1' : 'div';
      return h(
        BlogFrame,
        { page },
        h(
          'div',
          { className: 'margin' },
          h(
            'header',
            { className: 'site' },
            h(name, { className: 'name' }, h('a', { href: homeHref }, page.name)),
            h('nav', { className: 'menu' }, navigation),
            actions,
          ),
          h('div', { className: 'blog-content' }, h(BlogContents, props)),
          h('footer', null, footer),
        ),
      );
    },
  });
```

Try `rezics-blog dev --theme ./theme.js` and open an entry from the first page. Follow a category into search,
open the next window and return home. Inspect a phone width, a missing cover and a Page with no published
entries. `rezics-blog build --theme ./theme.js` applies the same module to a public export.

The independent runtime loads this module as trusted server code and appends its CSS after the shared styles.
Only load code you trust. A Page's stored JSON cannot supply a module, CSS or HTML. A workspace theme can
import `defineBlogTheme` and export the returned object directly. [BlogThemeFactory](src/index.ts) describes the
portable form. Keep the view usable in server-rendered HTML. Host controls and the supplied document body
handle any required client behavior.

## Embed the reader

Load `@rezics/blog-theme/styles.css` and render `BlogView` with [BlogViewProps](src/types.ts). A host supplies
one admitted listing window or an exact revision, URLs, locale, controls, pagination, empty state and discussion.
Use `entryHref` and `optionHref` to preserve the host's language and routing. Pass `design` only in an independent
deployment. A custom `View` receives ordinary props and can render `BlogView` for the built-in design.

`BlogFrame` sets the palette, layout attributes and scoped reader styles. `BlogContents` preserves the complete
reading column. For a fully custom column, carry over the listing controls, empty state and pagination, and
render the article's supplied `body`, `afterBody` and `comments` exactly once. Keep `homeHref`, `navigation`,
`actions` and `footer` reachable on every view. The host owns sign-in, disclosure and access decisions.

When `body` is omitted the built-in view renders `DocumentBody` from `@rezics/editor/reader`. Use
`renderBlogImage` and `renderBlogMedia` with a localized or hydrated `DocumentBody` in Web. For an independent
deployment set `imageOrigin` to the REZICS Web origin and use `blogImageRenderer(imageOrigin)` in your body.
Use `blogImageSource(entry.coverUrl, imageOrigin)` for a custom cover. Both helpers preserve external HTTPS
links and resolve native Blog uploads against Web. Only loopback preview origins can use HTTP.

A static HTML string alone cannot operate React disclosure controls. The [runtime reader](../blog-runtime/src/body.tsx)
provides the interactive body for connected and static sites.
