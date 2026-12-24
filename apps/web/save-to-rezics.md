# Save to REZICS

Use [the link generator](https://rezics.com/en/save) to add a save action to a book or catalogue page.
Readers choose a status and who can see it, then confirm in their Library on REZICS. Your site needs no script,
client registration, access token or permission.

1. Find the public [Subject](https://rezics.com/en/search) for your book. Check the edition and publication date.
2. Paste its REZICS page URL or UUID into the generator. Choose the reader’s language.
3. Open the preview in a new tab and check the title and ID. Close the tab to return. Copy the HTML beside the matching book on your site.

## Link format

Use `https://rezics.com/{locale}/subjects/{subjectId}?slot=save`. Set the locale to `de`, `en`, `es`, `fr`,
`ja`, `ko`, `zh-Hans` or `zh-Hant`. Replace the example ID with the UUID from the book’s REZICS page.

```html
<a href="https://rezics.com/en/subjects/01a17a3b-0884-721b-91ef-d7ffd7bb58e4?slot=save"
   lang="en" target="_blank" rel="noopener noreferrer">Save to REZICS</a>
```

Keep the link a top-level navigation. Send only the public UUID, locale and `slot=save`.
The generator accepts a public localized REZICS Subject URL without query parameters or a fragment.
It uses only the ID from that URL. Look up ISBNs and external catalogue records in Search first.

## Reader experience

REZICS resolves the current public Subject, including merged records. If the page is unavailable or the title
doesn’t match, the reader can leave without saving. Sign-in returns to that Subject’s review. Opening the
link or signing in makes no Library change. Readers need JavaScript to review their current state and confirm
a new one. They can discard the choice or keep their current state. Some Subjects have no available states.

The reader sees the result on REZICS. There is no callback, redirect to your site, or message to the opening
window. A click tells your site only that the reader followed a link. Never mark an item as saved on that basis.
