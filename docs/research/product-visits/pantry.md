# Can one bag of carrots cover four dishes and still leave the garnish separate?

[Current contract](../../capabilities/catalogue/recipes.md#review-a-shopping-total)

**Use a reviewed total for a single shopper who can identify the same purchase across dishes.**
A shopping list can add grams exactly. It cannot decide whether the carrots for a tart can also
be used for shaved ribbons. Keep the ribbons independently checkable until the shopper says so.

## What the comparisons change

| Public evidence | Choice for this visit |
| --- | --- |
| [Paprika 4 for iOS, Groceries](https://www.paprikaapp.com/help/v4/ios/groceries/#addingingredients) describes automatically consolidating two and three eggs. Tapping the combined row reveals the original items. The [recipe picker](https://www.paprikaapp.com/help/v4/ios/groceries/#addingarecipetothegrocerylist) also takes pantry stock into account, even with incomparable amounts. | Keep a short list in the aisle and open a total to see the split. Let the shopper select purchases first. REZICS has no pantry count to subtract. |
| Mealie at [4058f88d, AGPL v3](https://github.com/mealie-recipes/mealie/blob/4058f88d38293e5044b5dc50397ab52aaaf869b7/LICENSE) [compares unchecked rows](https://github.com/mealie-recipes/mealie/blob/4058f88d38293e5044b5dc50397ab52aaaf869b7/mealie/services/household_services/shopping_lists.py#L56-L82) by food and unit. Matching food IDs can outweigh different notes. [Within a recipe](https://github.com/mealie-recipes/mealie/blob/4058f88d38293e5044b5dc50397ab52aaaf869b7/mealie/services/household_services/shopping_lists.py#L510-L556) repeated contributions can increase the same recipe quantity and combine notes. [Between items](https://github.com/mealie-recipes/mealie/blob/4058f88d38293e5044b5dc50397ab52aaaf869b7/mealie/services/household_services/shopping_lists.py#L85-L160) the service can convert units and collect references by recipe. | Exclude purchases already checked. Keep each position, preparation and version with its own quantity. One recipe ID would lose the distinction between two family versions. Unverified files provide neither trusted identity nor a conversion policy. |
| Tandoor’s [shopping guide](https://docs.tandoor.dev/features/shopping/#create-shopping-lists) starts from a recipe, a meal plan or a standalone list. [Shared lists](https://docs.tandoor.dev/features/shopping/#sharing-autosync) propagate checks to other open clients. | Enter from the recipe. A saved file takes one shopper across recipes. Two independent copies cannot coordinate simultaneous purchases. |

These observations come from the published guides and pinned source. They do not establish
installed app behavior or a live shared session. The following example uses only the local
[Web fixtures](../../../apps/web/src/stories/catalogue/recipes/recipe-editor.stories.tsx).

## Where a single number breaks down

1. In **Cooking for guests**, use five servings and version B with 120 g of carrots per three.
   Save the shopping JSON. In **Salad for shopping**, reopen it and add four servings.
   Soup needs 200 g and salad needs 333 1/3 g grated plus 20 g shaved.
2. In **Tart for shopping**, open the combined file. Add version A at 100 g and B at 125.5 g,
   both at the original yield. Choose the optional glazed topping only once. Its label mentions
   almonds and its quantity is 0.05 kg. Keep it separate.
3. Select the diced, grated and two filling rows under **Combine items**. Review both names,
   Carrots and Garden carrots. The four uses total **758 5/6 g**. Check that total and the
   garnish. Change soup to six servings. The total becomes **798 5/6 g** and needs checking
   again. The 20 g garnish stays checked. No rounding, conversion or catalogue change is needed.
4. Save and reopen on a fresh checklist. On the phone use **Still to buy**. Check the total,
   return to all purchases and split it. Undo only the diced contribution. The two tart versions
   must remain distinct and checked. Keep the source bounds on the soup even though B supplied
   a single amount.

**Reverse the recommendation** if the supplier sells only pre-cut carrots. A 1 kg bag of grated
carrots would exceed the combined weight but fail the diced soup and shaved garnish. Split the
total and buy by preparation. If a second shopper needs to see that split immediately, use a
shared list such as Tandoor. A larger local file cannot fix that coordination problem.
