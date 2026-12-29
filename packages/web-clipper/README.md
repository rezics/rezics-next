# Web clipper

[REZICS Connect](../../docs/capabilities/browser.md) calls this package from its [side panel](../../apps/browser-extension/src/capture/index.tsx).
The package has no browser permission, persistence or network dependency. Its DOM entry runs by value in the
isolated main frame. Keep that function self-contained, including after production bundling.

## Capture and return

The panel checks the current tab and address before and after a user request. It rejects sign-in URLs, known
private assistant hosts and pages with password or one-time-code inputs. Other pages can contain sensitive
material. Review the preview and address before saving or sharing. Only HTTP(S) links survive Markdown
conversion. Images, executable content and form values are excluded.

Article mode looks for article markup, then a main region and finally visible page text. A template can select
a more precise body. Selection mode stores a normalized quotation with up to 64 characters of adjacent text
on each side. Find passage works only on the source address after the user grants access there. The page sees
a normal text selection. A unique match can move. Repetitions require a unique best context match.
If a single match survives but neither saved side matches, return `contextDiffers` with the selection.
This flag requires some saved context. No neighboring page text travels back with a find result.
Missing and tied matches keep the offline copy available. Capture is limited to the main document, 250,000 characters
for an article including link addresses, 32,768 for a passage and one million for its search window.

Each saved clip lives in the extension profile's IndexedDB. An edit or deletion checks the saved revision in
the same transaction. Notes and context stay out of citation copies. Only the annotation checkbox includes
notes in Markdown. Subject lookup sends only the reviewed query with a language and result limit. No preview,
URL, account credentials or note accompanies it. A reader verifies and chooses a suggested Subject or enters
a public Subject link. A title or provider identifier alone cannot establish that two works are the same.

## Templates

Importing a JSON file opens a draft. Save it locally to reuse it. The exact host, template name and body
selector are required. Empty title and author selectors use page metadata. Selectors accept simple tags,
classes, IDs, `:nth-of-type(n)`, descendant spaces and direct child `>`. Each supplied selector must resolve to
one visible element. The picker records a selector after a click and closes on Escape, tab switch or timeout.

```json
{
  "version": 1,
  "name": "Field journal",
  "host": "journal.example",
  "title": "h1",
  "author": ".byline",
  "body": "article > .story"
}
```

## Acceptance

[Package cases](tests/clip.test.ts) cover privacy boundaries in exports, template validation, recognition
and active links. For Chromium acceptance, use a synthetic article served over HTTP.

- Put the same sentence in two paragraphs with different neighbors. Save the second with a note and reopen
  offline. Move the paragraph and wrap part of the sentence in a span. Find passage should highlight only the
  original sentence. Edit just that occurrence. The surviving sentence should be selected with a warning
  when neither side matches. Duplicate the entire context or remove both occurrences to check the unresolved states.
- Pick the article container, author and title. Preview, save, export, delete and import the template.
  A second host or two matches must stop the preview. Switch tabs during a pick to check cancellation.
- Try a page with a password field and a cross-frame selection. Neither should produce a clip.
- Revoke site access, then explicitly look up a title. Check denial, retry and multiple candidates.
  Check Library, Knowledge and Realm destinations with a verified Subject. Only the website can authorize a write.
- Edit the same clip in two windows. A stale save must leave the first edit intact. Inspect exported Markdown
  before and after enabling the annotation checkbox.
