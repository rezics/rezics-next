# Can a cook keep two family versions of one recipe?

[Current contract](../../capabilities/catalogue/recipes.md#compare-family-versions)

**Use the Web checklist for two adaptations of one selected recipe. Keep a separate cookbook
when each version needs its own method, readership or history.** The practical test is whether the
cook can change the carrots for five people, explain who taught them that variation, then check
the published amount without accidentally proposing a correction.

## What the other products preserve

**Paprika 4 for iOS.** In the public [recipe guide](https://www.paprikaapp.com/help/v4/ios/viewingrecipes/),
Duplicate enters editing on a copy. A recipe can take the reader back to its original URL.
The [field guide](https://www.paprikaapp.com/help/v4/ios/editingrecipes/#recipefields) distinguishes
a source name, an optional URL and cooking notes. [Scaling](https://www.paprikaapp.com/help/v4/ios/viewingrecipes/#scalingingredients)
affects a grocery transfer and the printed yield. The print settings can omit notes. This gives the cook
two different decisions, how much to prepare and what to take away. Adopt separate notes and a scaled
sheet. Label both downloads as containing the notes. A family file needs review before someone shares it.

**Mealie.** At [4058f88d](https://github.com/mealie-recipes/mealie/tree/4058f88d38293e5044b5dc50397ab52aaaf869b7)
([AGPL v3](https://github.com/mealie-recipes/mealie/blob/4058f88d38293e5044b5dc50397ab52aaaf869b7/LICENSE)),
the [duplicate endpoint](https://github.com/mealie-recipes/mealie/blob/4058f88d38293e5044b5dc50397ab52aaaf869b7/mealie/routes/recipe/recipe_crud_routes.py#L697-L714)
accepts a new name. Its [service](https://github.com/mealie-recipes/mealie/blob/4058f88d38293e5044b5dc50397ab52aaaf869b7/mealie/services/recipe/recipe_service.py#L552-L595)
omits comments from the draft, assigns new recipe, step and ingredient reference IDs and copies assets.
That independence makes sense when the new recipe must survive deletion of the old one. Here the cook
needs to recognize the same selected occurrence again. A second catalogue identity would sever the
comparison and require creation rights. Keep two adjustments keyed by statement instead. Mealie’s
[ingredient UI](https://github.com/mealie-recipes/mealie/blob/4058f88d38293e5044b5dc50397ab52aaaf869b7/frontend/app/components/Domain/Recipe/RecipeIngredients.vue#L82-L131)
supports session or transient checks. Its [scaling helper](https://github.com/mealie-recipes/mealie/blob/4058f88d38293e5044b5dc50397ab52aaaf869b7/frontend/app/composables/recipes/use-scaled-amount.ts#L24-L40)
rounds to three decimals. Keep exact fractions here so repeating a comparison never compounds rounding.

**Tandoor.** The public [product guide](https://docs.tandoor.dev/#core-features) describes cookbooks,
meal planning and family collaboration. In [2.7.12](https://github.com/TandoorRecipes/recipes/tree/2.7.12)
([AGPL v3 with Commons Clause](https://github.com/TandoorRecipes/recipes/blob/2.7.12/LICENSE.md)),
[ingredients and steps](https://github.com/TandoorRecipes/recipes/blob/2.7.12/cookbook/models.py#L938-L976)
separate food, amount, unit, note, original text and an explicit absence of amount.
[Related recipes](https://github.com/TandoorRecipes/recipes/blob/2.7.12/cookbook/models.py#L1088-L1139)
can be reached through a step or a food. A related sauce need not be another regional version of the soup.
The [cook log](https://github.com/TandoorRecipes/recipes/blob/2.7.12/cookbook/models.py#L1489-L1506)
records servings and a comment with a person and time. Its
[reader](https://github.com/TandoorRecipes/recipes/blob/2.7.12/cookbook/views/api.py#L2493-L2504)
filters by space and recipe visibility. Preserve the distinction between an ingredient note and
a cook’s experience. A proposed variation alone supplies no evidence of a cooking event.

These observations come from public manuals and the linked source. No installed app, signed-in account,
private cookbook, cross-device sync or actual print job was exercised. The recommendations are our own.

## Follow the cook

1. Open the [Global recipe entry](../../../apps/web/src/features/catalogue/recipe-editor-entry.tsx)
   and expand **Cooking checklist**. **Compare versions** uses one disclosed reading. Name A and B
   for the regions or people. A label describes the cook’s choice and establishes no regional claim.
2. In the [Web example](../../../apps/web/src/kernel/fake/recipe-editor.ts), the source serves three.
   Enter 240 g of lentils in A and leave B blank. For five, compare 400 g with 333 1/3 g.
   Enter 120 g of carrots in B. Compare its 200 g with A’s 150 g and range of 125–175 g.
   Clear the override to recover that range. The recorded 90 g and its citation stay accessible through
   **View original**. An unresolved stock measure and free wording stay as written.
3. Add each family’s notes and choose **Cook B**. Only B’s notes accompany the active checklist.
   Switch to the original or reopen comparison to cook A. The [local file](../../../apps/web/src/features/catalogue/recipe-versions.ts)
   carries the pair across visits. A text sheet retains the quantities, notes and a way back even if a
   later reading can no longer open the JSON. These are local fixture examples, independent of the manuals.

## Where the recommendation changes

Suppose the old reading lists carrots twice, once in the base and once as garnish. The next revision
withdraws the garnish and moves the base to the second position. Matching on “carrots” or row two
would silently transfer the family’s 120 g to the wrong use. Reject that restore and leave the open
draft intact. A text sheet can still explain the previous choice. If a cook needs to change ingredients
beyond the disclosed twelve, replace steps, import two independent regional publications or maintain
a household log with separate permissions, use a cookbook that owns those records. Comparing the
[visible checklist](../../../apps/web/src/features/catalogue/recipe-cooking-list.tsx) cannot establish
that two publications have the same ingredient set.
