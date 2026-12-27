# Save to REZICS

Use [the link generator](https://rezics.com/en/save) to add a save action to a book or catalogue page.
Readers choose a status and who can see it, then confirm in their Library on REZICS. Your site needs no script,
client registration, access token or permission.

1. Choose **Find by title** in the generator and select a result from the header. You can also paste a
   public REZICS Subject URL or UUID in the page field and check the destination.
2. Choose the reader’s language. Check the title, format, publication date and ISBN where available.
   The language changes the link label and destination language. It never selects a different edition.
3. Check the wording and the full public URL. Follow the localized link to preview the reader’s review
   in a new tab. Return to **Copy link** for an existing button or **Copy HTML** for a complete anchor.
   Expand **HTML** to inspect the markup before copying.

The generator reads the public record without the publisher’s credentials. A merged record points to its
survivor and shows the change before copying. Missing and unverified records produce no link. If clipboard
access is denied, copy the selected text directly.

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

The short link resolves the current public Subject, including merged records. Once the review names
a Subject, sign-in returns to that same ID. A later merge or withdrawal stops that review. After a merge, the
reader can open the current public page without the save request and make a fresh choice there. If the item
was withdrawn, they can search for another edition. Opening the link or signing in makes no Library change.
Readers need JavaScript to review their current state and confirm a new one. They can discard the choice
or keep their current state. Some Subjects have no available states.

The reader sees the result on REZICS. There is no callback, redirect to your site, or message to the opening
window. A click tells your site only that the reader followed a link. Never mark an item as saved on that basis.
