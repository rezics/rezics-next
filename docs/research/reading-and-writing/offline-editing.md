# When can an offline writer safely save?

[Current contract](../../products/creation/studio.md)

A connectivity hint can arrive before an actual transport failure. Compare how other editors protect work when the hint and the write disagree. [Studio](../../products/creation/studio.md)

## Precedents checked in BrowserOS

- **WHATWG HTML and Fetch.** HTML specifies `onLine` and its transition events and calls out the
  attribute's unreliability. Fetch fulfills with an HTTP response, rejects a network error, and handles
  an aborted fetch using its abort reason. A response can still be a proxy error, a redirect, or the
  wrong application payload. Verify the expected origin and response shape. Keep request failure,
  application denial, local timeout and visit cancellation separately observable.
  [Pinned HTML source](https://github.com/whatwg/html/blob/63113cbb804d716c37a2acf821e961f6a44f7932/source#L134013-L134042) ·
  [Pinned Fetch source](https://github.com/whatwg/fetch/blob/d6b1dec85d149401525a3b0f16fe1022a8733218/fetch.bs#L9695-L9732).
- **Matrix JS SDK 41.8.0.** The sync worker checks reachability at a real homeserver route with a
  timeout and abort signal. It can accept a response from that route as transport evidence while a
  separate authenticated request still fails. Its HTTP wrapper separates failed fetches from HTTP
  errors. After the authentication layer's token handling, an invalid-token error stops sync and
  emits an error. Stopping sync aborts the old request and cancels retry. Studio can use those
  distinctions while reusing the existing admission request and avoiding a new ping endpoint.
  [Pinned reachability and retry](https://github.com/matrix-org/matrix-js-sdk/blob/47d30d447f606a7298c0b576eb5c79d7e09791ae/src/sync.ts#L1619-L1677) ·
  [Pinned HTTP outcomes](https://github.com/matrix-org/matrix-js-sdk/blob/47d30d447f606a7298c0b576eb5c79d7e09791ae/src/http-api/fetch.ts#L280-L329) ·
  [Pinned token handling](https://github.com/matrix-org/matrix-js-sdk/blob/47d30d447f606a7298c0b576eb5c79d7e09791ae/src/http-api/fetch.ts#L168-L185) ·
  [Pinned sync denial](https://github.com/matrix-org/matrix-js-sdk/blob/47d30d447f606a7298c0b576eb5c79d7e09791ae/src/sync.ts#L588-L596) ·
  [Pinned shutdown](https://github.com/matrix-org/matrix-js-sdk/blob/47d30d447f606a7298c0b576eb5c79d7e09791ae/src/sync.ts#L786-L802).
- **Joplin Web 3.4.12.** Its worker caches same-origin GET responses for selected file types and
  can fall back to cache after a rejected fetch or a same-origin non-OK response. That can keep a
  shell available. Applying the same rule to Studio admission could replace a current 403
  with a prior successful response. Keep the fixed public asset graph outside the authority
  request path and leave encrypted vault records under the existing device scope.
  [Pinned Web design](https://github.com/laurent22/joplin/blob/e9a9f6856885cd796236e92b803ea66f5c652363/readme/dev/spec/web_app.md#L72-L74) ·
  [Pinned cache and fallback](https://github.com/laurent22/joplin/blob/e9a9f6856885cd796236e92b803ea66f5c652363/packages/app-mobile/web/serviceWorker.ts#L145-L193).
