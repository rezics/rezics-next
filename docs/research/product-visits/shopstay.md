# Can I switch dishes without losing my shopping list?

[Current contract](../../capabilities/catalogue/recipes.md#leave-a-shopping-list)

A cook pauses the soup, opens the salad recipe and checks off vegetable stock on a
shopping list that also includes two versions of a tart. **Saved dishes** has a link
back to the soup. What does “saved” cover when the cook follows it?

## What a check or a download establishes

[Paprika 4 for iOS](https://www.paprikaapp.com/help/v4/ios/groceries/#markingitemsaspurchased)
describes checking and unchecking a grocery item, hiding purchases and inspecting them
again. Sharing the list sends plain text. Those are different jobs. A readable message
can help at the shop, while recovering the [purchase decisions across recipes](secondshop.md)
here requires the structured file, including source rows, scaled amounts and groups.

[draw.io's file guide](https://www.drawio.com/docs/getting-started/save-diagram-files/)
lets people choose a destination later. Work may remain temporary until the first
save. The guide describes autosave for browser or cloud storage after that choice.
Here a shopping list may contain family version names and food notes. A file download gives
the cook control of the destination without granting the website continuing access.

The browser has another distinction. The [download attribute](https://developer.mozilla.org/en-US/docs/Web/API/HTMLAnchorElement/download)
expresses an intention and suggests a filename. A click alone gives the recipe no
receipt for the file. The [browser departure warning](https://developer.mozilla.org/en-US/docs/Web/API/Window/beforeunload_event)
requires prior interaction, uses browser wording and can be missed altogether on mobile.
These are documented behaviors. I did not inspect private lists or a native download folder.

In the [MIT-licensed TanStack Router source](https://github.com/TanStack/router/blob/v1.162.6/LICENSE),
[the browser history implementation at v1.162.6](https://github.com/TanStack/router/blob/v1.162.6/packages/history/src/index.ts#L428-L479)
waits for a blocker during history traversal and handles document unload separately.
That helps explain why a warning attached to just the soup link would miss Back.
Use the installed router's own blocking and document navigation operations. Keep
shopping decisions in the recipe visit, so a cancelled attempt cannot exempt the next link.

## Following the soup link

In the local Web visit, the cook saved step one of Lentil soup in the tab and then
opened Carrot salad. The three-dish file had three of seven purchases checked. Checking
vegetable stock made four. Returning to the checklist still showed three shopping dishes,
but the saved soup link previously led straight to an empty shopping list.

1. Follow the link again with the changed list. Choose **Stay** or press Escape. Focus
   returns to the link. The four purchases are still present, even if the checklist
   was collapsed before departure.
2. Follow the link and choose **Save JSON**. Check the received file using **Verify file
   and leave**. A same-size file with a changed tart version must fail. Stay and try
   again with the actual copy. Neither the filename nor a successful request is enough.
3. Open that file in the soup's shopping list. The stock purchase should be checked.
   The saved cooking step still has its own ingredient checks. Buying the filling for
   Dinner must leave the Picnic topping and its almond note intact.

A second list covered soup, salad and a tart. The cook reviewed 200 g of diced
carrots, 333 1/3 g of grated carrots and 100 g for the filling as one purchase.
Before applying it, the warning offered a return to the selection. After checking the
633 1/3 g total, the warning showed one of six purchases checked. Counting all three
source rows would overstate what the shopper had done. The reopened total split back
into three checked uses without touching the optional topping.

The verification reads at most one bounded local shopping file and compares it against
the current writer output. It never imports a replacement, opens a server record or
keeps a file handle. Only the active decision can use the result. If the cook is still
selecting the ingredients to add, return to the selection first. Exporting the current
list in that state could omit exactly the purchase the cook is trying to protect.

## When the extra decision hurts

A shopper opens yesterday's file, checks the price of stock, marks it by mistake and
undoes the check. A warning on every nonempty list would now ask for another file even
though the original is sufficient. Compare against the restored contents, and leave
quietly when the changes are gone. For an unexpected phone shutdown, even a careful
departure decision comes too late. Reliable recovery there would require a separately
chosen durable destination. Save a copy while the list is still open.
