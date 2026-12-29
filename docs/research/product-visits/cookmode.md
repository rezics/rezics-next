# Which “Stir the soup” comes next?

[Current contract](../../capabilities/catalogue/recipes.md#follow-the-method)

**Use the Web checklist to follow one published method while changing servings.** A cook
should be able to check off lentils, put the phone down and pick up at the second stir.
Keep the amounts for the whole dish visible. If the job requires dividing those lentils
among steps, look for a recipe with author-supplied portions for each use.

## What a cook can return to

- **Paprika 4 for iOS.** The [reader guide](https://www.paprikaapp.com/help/v4/ios/viewingrecipes/)
  describes switching between ingredients and directions on iPhone. A cook can
  [cross off ingredients](https://www.paprikaapp.com/help/v4/ios/viewingrecipes/#crossingoffingredients)
  and [highlight a direction](https://www.paprikaapp.com/help/v4/ios/viewingrecipes/#markingdirections).
  [Pinning recipes](https://www.paprikaapp.com/help/v4/ios/viewingrecipes/#pinningrecipes) keeps
  both when moving between dishes. Separating a cook's place from ingredient checks matters.
  Someone can finish preparing all the ingredients before starting the first instruction.
  Here a deliberate bookmark keeps one place in the tab. Keeping multiple dishes, changes
  and notes together across visits would require a different storage decision.
- **Mealie.** At [4058f88d, AGPL v3](https://github.com/mealie-recipes/mealie/blob/4058f88d38293e5044b5dc50397ab52aaaf869b7/LICENSE),
  the [cook view](https://github.com/mealie-recipes/mealie/blob/4058f88d38293e5044b5dc50397ab52aaaf869b7/frontend/app/components/Domain/Recipe/RecipePage/RecipePage.vue#L142-L209)
  uses two scrollable columns when the recipe has no ingredient links. With links,
  the instructions take priority and unmatched ingredients have a separate list.
  The [step renderer](https://github.com/mealie-recipes/mealie/blob/4058f88d38293e5044b5dc50397ab52aaaf869b7/frontend/app/components/Domain/Recipe/RecipePage/RecipePageParts/RecipePageInstructions.vue#L413-L427)
  looks up an ingredient by reference and passes the scale to its renderer.
  REZICS has ingredient occurrences and instruction blocks, but no equivalent binding.
  A whole-dish checklist beside the active step is the useful case here. On a phone
  put the instruction first and keep the next control reachable as the list scrolls.
- **Tandoor 2.7.12.** The [recipe view](https://github.com/TandoorRecipes/recipes/blob/2.7.12/vue3/src/components/display/RecipeView.vue#L141-L146)
  passes the ingredient factor into an overview and each step. The
  [step view](https://github.com/TandoorRecipes/recipes/blob/2.7.12/vue3/src/components/display/StepView.vue#L9-L46)
  can hide a checked step, show a timer for an explicit duration and display that
  step's ingredients. Its [screen request](https://github.com/TandoorRecipes/recipes/blob/2.7.12/vue3/src/components/display/RecipeView.vue#L253-L261)
  follows the recipe view lifetime. Keep completed text reachable for a second look.
  A whole-recipe cooking time tells us nothing about when to advance. The Web reader
  leaves sleep settings alone. The [license](https://github.com/TandoorRecipes/recipes/blob/2.7.12/LICENSE.md)
  adds a Commons Clause restriction to AGPL v3.

These are observations from the Paprika manual and the linked source files. They do not
establish behavior on a physical device, across a sign-in change or during a screen lock.

## A place that looks right and is wrong

In the [Web example](../../../apps/web/src/stories/catalogue/recipes/recipe-editor.stories.tsx),
open **Cook along** and scale three servings to five. The checklist gives 333 1/3 g of lentils
and 150 g of carrots with bounds of 125–175 g. Stock still has an unavailable unit. Choose
**Cook step by step**. Steps two and four both say “Stir the soup.” The intervening step
adds the lentils. Matching the words would take someone who has just added them back to
the first stir. Save step four in the tab and return to that exact block on the same reading.

Now open **Revised method**. An extra direction moves the second stir to step five. Restoring
by position would land on adding the lentils again. The [reader](../../../apps/web/src/features/catalogue/recipe-guide.ts)
declines the old bookmark. Review **All steps** and choose the later stir. Resolving the
current document again costs a public read. It avoids storing a copy of the instructions
or treating an old bookmark as authority to view them.

The recommendation changes for a recipe that reserves 20 g of a 200 g portion for garnish.
Showing 200 g under both steps as the amount to use would double the quantity. Keep the
original wording and the entire dish's amounts separate. A cook who needs each allocation
scaled and displayed independently should prefer a method with separately measured,
explicitly linked uses such as Tandoor's step ingredients.
