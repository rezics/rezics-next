# What happens when the last onion is gone?

[Current contract](../../capabilities/catalogue/recipes.md#add-omitted-ingredients)

**Add only the missing uses to the existing dish.** The cook who skipped onions at home
still intends to make one pot of soup. Starting a second batch changes the other amounts.
Rebuilding the first one can lose purchases and the [reviewed carrot total](pantry.md).

## What other lists keep

[Paprika 4 for iOS](https://www.paprikaapp.com/help/v4/ios/groceries/#addingarecipetothegrocerylist)
can deselect ingredients during recipe intake based on pantry stock. The shopper can also
[enter an item directly](https://www.paprikaapp.com/help/v4/ios/groceries/#addingacustomitemtothegrocerylist).
A quick entry can solve “buy onions”. The guide does not establish that typing the name
recovers the exact source row and its adjusted quantity.

Mealie’s [AGPL v3 implementation at 4058f88d](https://github.com/mealie-recipes/mealie/blob/4058f88d38293e5044b5dc50397ab52aaaf869b7/LICENSE)
makes a useful distinction. Its [recipe expansion](https://github.com/mealie-recipes/mealie/blob/4058f88d38293e5044b5dc50397ab52aaaf869b7/mealie/services/household_services/shopping_lists.py#L461-L505)
defaults to skipping food on hand when no explicit ingredients were supplied.
The [add operation](https://github.com/mealie-recipes/mealie/blob/4058f88d38293e5044b5dc50397ab52aaaf869b7/mealie/services/household_services/shopping_lists.py#L567-L611)
accepts selected ingredients but also increments an existing recipe reference. Its
[removal path](https://github.com/mealie-recipes/mealie/blob/4058f88d38293e5044b5dc50397ab52aaaf869b7/mealie/services/household_services/shopping_lists.py#L613-L637)
skips checked items. Keep the explicit selection and respect purchases. In REZICS
the requested number of servings stays fixed throughout this edit.

These are observations of published instructions and pinned source. No external account,
installed client or live household was used.

## Try the same trip twice

In the local [Cooking for guests example](../../../apps/web/src/stories/catalogue/recipes/recipe-editor.stories.tsx),
use version B named Harbor with 120 g carrots per three servings. At six servings omit onions,
include lentils and combine carrots with the salad base and both pastry fillings. Check the
400 g of lentils and the 798 5/6 g total. Save the shopping file.

Removing the soup and adding it again brought the onions back in the original Web visit.
It also unchecked the lentils, split the four contributions and moved the soup to the end.
Instead open the file on the matching checklist. Under **Still to buy**, pick the omitted
second row. Its original 1.5 onions become three. Open the total to inspect the soup's
240 g contribution. Split it deliberately, then return to pastry B and add its optional
topping. The split should survive even when pastry A already lists that same topping.

**When to refuse.** Another Harbor B can use 125 g of carrots at the same yield. That
would contribute 250 g. Silently replacing the old 240 g would invalidate the checked
total, while keeping it and adding the new onion row would mix versions. Keep the copy
intact until the cook returns to the matching quantities. A local file cannot authenticate
a recipe or recover prior choices for omitted rows. Only the current visible checklist
supplies additions. If the complete result will not fit, reduce the selection or cancel.
