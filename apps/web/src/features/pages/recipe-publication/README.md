# Recipe instructions and step references

The Recipe overview uses the checked `schema:recipeInstructions` document already admitted for this
Subject, candidate, digest and language. The shared document renderer places a control after each
eligible paragraph, including list paragraphs. Blank lines, notes, headings and concealed text supply
no step action. A named `rezics:RecipeStep` may exist with no document at all.

The [cooking view](guide.ts) selects the published method and resolves the same identified
paragraphs. It offers step-by-step text only if the document can be read without dropping an
instruction. [Remembering a place](../../catalogue/recipe-guide.ts) belongs to the caller.
A change to the revision, chosen statement or digest requires a fresh choice.

A reference pairs the Recipe Subject with `step:<language>:<block-id>`. The same string is the
overview fragment and the `rezics:chapterLocator` on a relation or quotation reference. The number in
the menu follows the displayed order only. Moving an instruction or editing its wording preserves the
link when the editor keeps its document block ID. Replacing a block, changing the language or withdrawing
the document can make a step unavailable. The reader says so without selecting a neighboring instruction.

- Copy link uses the current Recipe and Realm. It includes no text or viewer state.
- Discuss or share a tip starts the ordinary Subject discussion. The composer inserts an editable link
  to this step after matching the destination Subject and place. Changing steps changes the draft context.
- Add quote starts with the paragraph and language. The text reference contains `schema:citation` to the
  Recipe and its locator together. Only a single exact pair in the same disclosed reference can select a step.
- Cite a source, link another recipe or give the step a page opens the corresponding relation proposal with
  the locator filled in. Each requires the usual editor admission and an explicit submission. A selected
  step relation keeps the same block address and links to its own Subject alongside the instruction.

The ordinary catalogue reader owns independent steps, related recipes and guide chapters. It can show
memberships without instruction text. No document block, quotation or reading progress creates a membership.
