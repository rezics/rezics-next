# Can one shopping trip cover two recipes without losing the garnish?

[Current contract](../../capabilities/catalogue/recipes.md#shop-for-several-dishes)

**Use a private checklist for one shopper who wants to take exact amounts from several
visible recipes.** Keep the separate uses on the same list. A cook can already have enough
carrots for a soup and still need long carrots for ribbons on a salad. A single weight and
one checkmark cannot answer which of those jobs is finished.

## What we learned from other lists

- **Paprika 4 for iOS.** The [Groceries guide](https://www.paprikaapp.com/help/v4/ios/groceries/#addingarecipetothegrocerylist)
  shows an ingredient selection before adding a recipe. Its pantry can deselect an item
  when quantities are missing or incomparable. It attempts consolidation, lets shoppers
  [filter by recipe or purchase state](https://www.paprikaapp.com/help/v4/ios/groceries/#usingthegrocerylist)
  and supports reversing a check. Adopt deliberate exclusions and a remaining view.
  An unlabelled ladle and a carton on the shelf give REZICS no evidence of sufficient stock.
- **Mealie.** The [feature guide](https://docs.mealie.io/documentation/getting-started/features/#shopping-lists)
  connects planned servings to the list and explains how to recover checked items.
  At [4058f88d](https://github.com/mealie-recipes/mealie/tree/4058f88d38293e5044b5dc50397ab52aaaf869b7)
  ([AGPL v3](https://github.com/mealie-recipes/mealie/blob/4058f88d38293e5044b5dc50397ab52aaaf869b7/LICENSE)),
  [can_merge](https://github.com/mealie-recipes/mealie/blob/4058f88d38293e5044b5dc50397ab52aaaf869b7/mealie/services/household_services/shopping_lists.py#L56-L83)
  excludes checked rows, requires matching food IDs and considers unit compatibility.
  For an identified food, different notes need not prevent merging. Its
  [merge operation](https://github.com/mealie-recipes/mealie/blob/4058f88d38293e5044b5dc50397ab52aaaf869b7/mealie/services/household_services/shopping_lists.py#L85-L161)
  also tracks recipe contributions when converting quantities. Carry the source along.
  Leave conversion and aggregation to a product with compatible units and use rules.
- **Tandoor.** The [shopping guide](https://docs.tandoor.dev/features/shopping/) offers
  recipe and meal-plan entry, supermarket ordering and shared editing.
  In [2.7.12](https://github.com/TandoorRecipes/recipes/tree/2.7.12)
  ([AGPL v3 with Commons Clause](https://github.com/TandoorRecipes/recipes/blob/2.7.12/LICENSE.md)),
  a [shopping entry](https://github.com/TandoorRecipes/recipes/blob/2.7.12/cookbook/models.py#L1327-L1340)
  can identify both a list recipe and an ingredient alongside food, unit, amount and check.
  [Bulk creation](https://github.com/TandoorRecipes/recipes/blob/2.7.12/cookbook/views/api.py#L2265-L2305)
  limits referenced IDs to the current space. Preserve the two levels of identity.
  A file here supplies plain shopping text. It cannot establish catalogue access or verify a source.

These are observations of public documentation and pinned source. No signed-in shopping
session, installed Paprika client or live synchronization was involved. The choices below
are our interpretation for REZICS.

## Try to disprove the choice

Use the [Web examples](../../../apps/web/src/stories/catalogue/recipes/recipe-editor.stories.tsx).
In **Cooking for guests**, scale three servings to five. In version B enter 120 g of carrots
at the original yield. Cook B, omit onions already at home and save a shopping JSON file.
The list carries 333 1/3 g of lentils and 200 g of carrots. The source still says 90 g with
bounds of 75–105 g. The family's note stays behind.

In **Salad for shopping**, choose four servings and open that file. Add the grated base
and shaved garnish. Both are carrots from the same food record. At four servings they need
333 1/3 g and 20 g respectively. Check the garnish and switch to **Still to buy**. The base
and soup carrots must remain. Save again, reopen on another checklist and undo the garnish
check. A second import of the same dish must leave both the selection and checks intact.

**Where the recommendation changes.** Two people sharing the trip might buy the same 20 g
while working from independent files. Even perfect ingredient matching cannot reconcile a
simultaneous purchase. Use a shared shopping product when people need a common live state,
store ordering or inventory. A partial recipe also requires checking the missing ingredients
before leaving. The [local list](../../../apps/web/src/features/catalogue/recipe-shopping.ts)
only carries what this reading disclosed and the cook selected.
