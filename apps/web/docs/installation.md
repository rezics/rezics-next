# Install a Web product

Open the product in the desired language and use the browser’s install command or **Add to Home Screen**
when available. Choose the product start before saving a plain bookmark. A bookmark can keep the address
of the current page, including its selection. An app installed from the manifest opens the localized
workspace. For example, installing Dialogue from a shared Japanese reply starts at
`/ja/studio/conversations`. Access and sign-in are checked again on launch.

Use the [product addresses](public-pages.md#product-addresses) for first-party sites.
The launch stays on the origin serving the page. Canonical links and shared records keep their own
addresses. A browser can limit separate installations when scopes overlap, especially for Studio and
Dialogue, Notes and Research, or the main REZICS app. Separate approved origins avoid that overlap.
[Browser guidance on multiple apps](https://web.dev/articles/building-multiple-pwas-on-the-same-domain)

Installation adds no offline access. For an enrolled device draft, keep the separate
[Studio offline bookmark](../src/studio/drafts.md#device-drafts). Its worker controls only `/studio-offline/`.

## Add or change a start

1. Use the [product paths](../src/product-entry-config.ts) and the [localized shell names](../src/shell/product-navigation.ts).
   Keep each product key stable. The [manifest ID](https://www.w3.org/TR/appmanifest/#id-member)
   is `/_apps/<product>` on the current origin, independent of language. Never use a document title,
   account, Zone name, selection, query or fragment to identify an installation.
2. The [shell](../src/shell/product-manifest.tsx) advertises one link on a settled route. A change of
   product replaces it. A pending or failed route withdraws it. Other settled pages retain the
   [default REZICS manifest and icons](../../../packages/brand-tools/web.mjs), including themed Zones.
   In a separate sign-in document for an exact product start, use `ProductManifestLinks` with the same
   approved product and locale.
3. The [provider](../src/product-manifest.server.ts) runs after origin admission and before asset,
   session and page handling. GET and HEAD at `/_apps/<product>/<locale>.webmanifest` require an
   exact current product and language. An in-place site may request only its own product.
   The response is uncached and requires no session, storage or Kernel reads. Withdrawing the host
   stops subsequent requests, including launches. It cannot remove a saved icon from a device.
4. Keep the explicit [scope](https://www.w3.org/TR/appmanifest/#scope-member) at the localized start.
   Web redirects a trailing slash away. Browsers match prefixes, so some nested routes overlap.
   Shared readers outside the prefix can open in a browser. Never use scope to grant access.

For a new route, exercise the [shell and provider together](../tests/product-manifest.test.ts).
Inspect the browser’s parsed manifest before and after an in-tab switch. Open its start URL and
check that it returns to the product in the same language with no previous private selection.
