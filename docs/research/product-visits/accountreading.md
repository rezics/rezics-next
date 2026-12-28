# Keeping the right shelf when sync changes

[Current contract](../../../apps/web/src/books/reader/reading.md#reading-display-preferences)
and [club readings](../../../apps/web/src/library/collections/README.md#sync-selected-club-readings)

A reader sharing a browser should be able to sign in without moving a
housemate’s questions, bookmarks or boards. They may also need larger type
just on a phone.

[Chrome’s guide to data across devices](https://support.google.com/chrome/answer/165139?hl=en)
distinguishes saving a new bookmark after sign-in from deliberately moving
existing device items. [Firefox’s sync controls](https://support.mozilla.org/en-US/kb/how-do-i-choose-what-information-sync-firefox)
let a reader choose which categories to keep on a device. REZICS keeps
ownership, display and delivery separate.

- The account determines the shelf. A pause stops transfers on this device.
  It leaves a saved reading, an unfinished question and a named project in
  place. A shared reading needs a separate review before copying.
- A missing account display choice inherits the browser setting. Changing
  width writes only width. Copying the browser layout previews which settings
  would change. Pausing returns to the device layout.
- A [device quotation](../../../apps/web/src/books/reader/progress.md#passage-bookmarks)
  needs an explicit copy. The name and exact range travel with a digest.
  The words are checked against the book on return.

## Local observations

At 390 CSS pixels in Web with synthetic sessions, a reader resumed sync at
20 px sans serif. Only a later width change created an account field. Cancel
returned keyboard focus to the layout button. Confirming a separate review
copied the three displayed choices.

In two tabs, I set the main browser layout to 19 px serif and the second to
24 px sans serif. Reloading the second tab kept the larger type while the first
still showed 19 px. Resetting the second layout in another tab changed only that
layout. Switching back restored the narrow main column. In a signed-in example,
the main layout still showed the account settings after the same switch. With
either tab or browser storage blocked, I could switch and edit for that visit.
The two failures affect different things, the selected layout and its settings.

With a second tab open in Lists, stopping and resuming Club readings kept
the typed question, focus and completed checkbox in the guide. A paused
save appeared on the same account shelf. In Rank the guest board stayed
under **This browser** until **Save to My boards** created a separate copy.
In Research a named project reopened with the edited claim while paused.
A copied bookmark reopened the second of two identical paragraphs with
sync off. These sessions used a local service fixture. They show browser
behavior, without measuring delivery to another physical device.
