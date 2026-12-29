# What should come back when the tart goes in?

[Current contract](../../capabilities/catalogue/recipes.md#follow-the-method)

A cook has just stirred the soup for the second time. The tart needs attention. On
return the phone shows the right instruction, yet the carrots have gone from 200 g
to 90 g and the lentils are unchecked. That was possible with the
[one-step bookmark](cookmode.md). Saving a second instruction could also displace
the first. **Keep one explicit save per recipe in the same tab.** Include the
quantities and checks the cook was using when they left.

## Two ways to keep a place

[Paprika 4 for iOS](https://www.paprikaapp.com/help/v4/ios/viewingrecipes/#pinningrecipes)
lets the cook pin several recipes and switch from the sidebar or toolbar. A highlighted
direction and crossed-off ingredients survive switching. A smaller screen or a running
timer leaves room for fewer shortcuts. The sidebar remains useful for finding and
unpinning recipes. Give the Web cook a list they can always reopen from the checklist.
Keep the phone's bottom controls for moving one step at a time. Paprika's toolbar has
an advantage for frequent switching. Its manual does not settle what should happen to
a personal quantity after the author edits a recipe.

In Tandoor 2.7.12 the [recipe view](https://github.com/TandoorRecipes/recipes/blob/2.7.12/vue3/src/components/display/RecipeView.vue#L225-L251)
calculates a factor from requested and original servings. The
[ingredient table](https://github.com/TandoorRecipes/recipes/blob/2.7.12/vue3/src/components/display/IngredientsTable.vue#L28-L48)
uses that factor to display quantities and keeps a check on each row. Checking a
[step](https://github.com/TandoorRecipes/recipes/blob/2.7.12/vue3/src/components/display/StepView.vue#L9-L28)
hides its details through [separate local state](https://github.com/TandoorRecipes/recipes/blob/2.7.12/vue3/src/components/display/StepView.vue#L81-L82).
These distinctions matter even when switching dishes. Scale from the chosen amount
at the original yield each time. Keep the active step independent of checked rows.
Tandoor can default to one serving. Without a usable published yield here, leave the
amounts as written. This comparison covers the manual and the linked source under
[AGPL v3 with the Commons Clause](https://github.com/TandoorRecipes/recipes/blob/2.7.12/LICENSE.md).
It makes no claim about either product's behavior after closing the app.

## Cook the two dishes

Use [Cooking two dishes](../../../apps/web/src/stories/catalogue/recipes/recipe-supper.stories.tsx)
in one tab with the same reader.

1. In **Soup**, choose five servings. In **Compare versions** put 120 g of carrots
   in B for the original three servings. Add a name and a note. Choose **Cook B**
   and check lentils. Open **Cook step by step**. Steps two and four both read
   “Stir the soup.” At step four choose **Save dish in tab**.
2. In **Tart**, choose six servings. Check only the topping. Save step two and
   **Pause**. In **Saved dishes**, the soup shows step four, B, five servings and
   one check. Follow **Lentil soup** and open its checklist.
3. Choose **Resume saved dish** before editing. Look for the second stir, checked
   lentils at 333 1/3 g, the original 90 g of carrots alongside 200 g for B, and
   the stock's unavailable unit. The name and note stay behind. Pause and return
   to **Carrot tart** the same way. The filling still needs 150 g of carrots.
   Only the 0.075 kg topping is checked. Matching on ingredient name would mark both.
4. Forget the tart. **Guest soup** has no access to the signed-in reader's place.
   Back as that reader, **Revised soup** adds a direction before the first stir.
   Step four now adds carrots. The guide starts at one with the original three
   servings, warns that the recipe changed and lets the cook forget the old save.
   Review the new instructions before choosing the second stir at five.

The [saved dish](../../../apps/web/src/features/catalogue/recipe-guide.ts) records
source identifiers and numeric choices. Opening the list resolves other titles through
current public previews. A missing title still leaves a way to forget the entry. Opening
the guide checks the current method before any saved checks or amounts take effect.
A cook can change the checklist first to start fresh. Switching recipes leaves any
changes since the last explicit save behind.

This works for two different recipes on one device. Two pans of the same soup with
different yields would compete for the same place. That case would justify separately
named batches and a choice of which batch to resume. For keeping both family versions
beyond this visit, use the [comparison files](../../capabilities/catalogue/recipes.md#compare-family-versions).
