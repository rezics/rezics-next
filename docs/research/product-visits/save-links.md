# Can a bookseller use a plain save link?

[Current contract](../../../apps/auth/developers.md#offer-a-save-link)

**Yes for a known public edition.** A shop can offer an action that opens the reader’s Library
review without registering an app. Keep that route visible before client setup in the
[developer guide](../../../apps/auth/src/developer-guide.tsx). The reader decides whether to save.
A merchant that needs proof of a save, or has only supplier identifiers and no catalogue match,
cannot complete that job with this link.

## Follow the publisher’s choice

**Identify the edition.** The [Google Books static link guide](https://developers.google.com/books/docs/static-links)
uses a particular printing of *Flatland* to show how an ISBN can identify an edition and a separate
parameter can identify a page in that book. A title search alone leaves both decisions open.
REZICS accepts a [public Subject address or UUID](../../../apps/web/src/library/save-link.ts).
Search by title in the [generator](../../../apps/web/src/routes/save.tsx) or use Search to resolve an
ISBN first. Verify the format, date and ISBN against the seller’s stock. The
[public read](../../../apps/web/src/library/save-link-target.ts) draws distinguishing facts from
that record. A work without an edition should never imply one particular printing.

**Choose what appears on the website.** In the public
[Telegram sharing constructor](https://core.telegram.org/widgets/share), I saw a URL field, optional
comment, size and label controls, an embed field and a rendered share action. Its documentation also
gives a custom button URL. Telegram asks the visitor to choose a recipient before sending. A reader
following a REZICS link makes a different choice on REZICS. Keep the generated label and URL tied
to the [same verified target](../../../apps/web/src/library/save-link.ts). The publisher can use
the anchor as supplied or style an existing button and copy only its URL.

**Review and return.** [Sharingbuttons.io](https://sharingbuttons.io/) displayed several networks’
buttons and their generated markup. At revision fd33ca5
([MIT](https://github.com/mxstbr/sharingbuttons.io/blob/fd33ca574eeb3e59236ef2eba3ab21391ad495f6/LICENSE.md))
the [preview](https://github.com/mxstbr/sharingbuttons.io/blob/fd33ca574eeb3e59236ef2eba3ab21391ad495f6/js/components/GeneratorPreview.react.js)
uses a simulated page. The [code view](https://github.com/mxstbr/sharingbuttons.io/blob/fd33ca574eeb3e59236ef2eba3ab21391ad495f6/js/components/GeneratorCode.react.js)
selects HTML and CSS separately on click. For a single save action, a new tab showing the
[reader’s destination](../../../apps/web/save-to-rezics.md#reader-experience) answers a more useful
question than a simulated storefront. Return to the original tab to copy the URL or HTML. Keep
manual selection available if the browser refuses to copy. The site supplies its own styles.

**Keep the result with the reader.** [Shariff’s options](https://github.com/heiseonline/shariff/blob/e990102d0ed26763522e3044e309985c60ef529f/README.md)
at e990102 ([MIT](https://github.com/heiseonline/shariff/blob/e990102d0ed26763522e3044e309985c60ef529f/LICENSE.txt))
separate language from URL, can fall back to page metadata and support share counts through a backend.
An assortment page may sell several editions at one address. Its canonical URL cannot tell REZICS
which copy the customer chose. Generate a separate link per verified edition and leave counts out.
The reader can close the tab without changing anything.

## Where the recommendation changes

In the local [publisher fixture](../../../apps/web/src/stories/content/sharing/save-link.stories.tsx),
searching for *Atlas* offered two hardbacks on desktop and phone. The English translation showed
ISBN 9784991000027. In an isolated browser fixture, changing the link to French retained that record.
Switching to the Japanese hardback changed the destination ID while keeping French. A missing or failed
read produced no link. A merged ID resolved to the surviving edition. A simulated copy denial selected
the requested text. These observations concern synthetic data, without live publication or reader writes.

Now suppose a shop awards points when a customer saves the English hardback. Two customers follow
identical links. One confirms a status and the other leaves. The shop sees the same click in both cases.
Even an exact ISBN and a correct URL cannot support that reward. Keep this action for reader convenience
and leave the reward unavailable through the save link.
