# Can I reproduce a playtest after editing a branching story?

[Current contract](../../../apps/web/src/studio/book-structure.md#draft-trials-and-route-inspection)

**Use Studio to send yourself a reproducible Narrata route between private editing sessions.**
Keep the original authoring tool for format-specific behavior or a comparison of every printed
line. The useful handoff here is “I lent the lamp, rang the bell, waited twice and threw the
switch.” Starting at the rail junction loses the loan and both whistles. Checking whether a
graph contains the junction answers a [different question](routeaudit.md).

## What survives a change in other editors?

I read the public manuals and the source versions below. I did not run those editors or send
them a draft.

- In Twine, **Build → [Proof](https://twinery.org/reference/en/publishing/proofing.html)**
  produces a view for copyediting in the selected proofing format. **Build →
  [Test](https://twinery.org/reference/en/publishing/testing.html)** runs from the opening.
  **Passage → Test From Here** makes a selected passage the opening. The manual warns that
  this can skip setup. A format can provide additional debugging. That is a reason to keep
  passage-level simulation available and separate from evidence of an actual run.
- The [Inky play pane](https://www.inklestudios.com/ink/) reloads choices during editing.
  In [Inky 0.15.2](https://github.com/inkle/inky/tree/0.15.2#license) (MIT), the
  [live compiler](https://github.com/inkle/inky/blob/0.15.2/app/renderer/liveCompiler.js)
  reads a choice number from the saved sequence at each replayed turn. The
  [controller](https://github.com/inkle/inky/blob/0.15.2/app/renderer/controller.js)
  distinguishes replay prompts from the point where interaction resumes. In
  [ink v1.2.1](https://github.com/inkle/ink/blob/v1.2.1/LICENSE.txt) (MIT),
  [ChooseChoiceIndex](https://github.com/inkle/ink/blob/v1.2.1/ink-engine-runtime/Story.cs)
  selects among current choices and restores the associated thread. Returning to the
  decision after an edit is valuable. My inference for portable reports is that a number
  alone can silently select a different answer after an insertion or a condition change.
- The [Windows Inform 7 front end](https://github.com/DavidKinder/Windows-Inform7/blob/3ef6728829eda82ed9546e4e852f9962fd900477/LICENSE)
  (Artistic 2.0, revision 3ef6728) has an instructive second operation.
  [Skein::NextLine](https://github.com/DavidKinder/Windows-Inform7/blob/3ef6728829eda82ed9546e4e852f9962fd900477/Inform7/Skein.cpp)
  advances toward a selected node. The same file updates a transcript and compares it with
  expected text. Studio can use the idea of comparing at each turn without exporting the
  transcript, alternative branches or the rest of a test tree.

## A return visit in Studio

In the [signal desk example](../../../apps/web/src/stories/content/studio/narrata-trial-fixture.ts),
play from the opening and take the five actions above. **Save playtest report** shows the
selected labels locally. Write a short observation, inspect the exact file contents under
**Source details** and download the file. The labels disappear from the file. Repeated choices
remain separate steps. Keep the file private, especially if the note contains spoilers.

In a fresh visit open the same Book and language, then **Play draft → Open playtest report**.
Review the note, opening, ordered choices, expected transitions and final stop. Cancel or
choose **Replay**. The report can neither grant access to the Book nor supply a counter.
The [trial](../../../apps/web/src/studio/narrata-trial-session.ts) rebuilds trust and the
whistle count from the current draft. The author can rewind from the ending, take the quay
detour and return to the original route.

Now name both the quay and bell options “Follow the sound” and redirect the bell to the quay.
The original bell ID still identifies the third option. The route stops at step two. Compare
the expected and current destinations. **Go to source** selects the bell's destination. Point
it back at the junction, apply and use **Replay after edits**. The same input can now reach
the switch. Deleting the bell and creating a new option with the same text would instead
invalidate that input. The author has to make a new choice.

## Where the recommendation reverses

Change only the sentence that appears after the second whistle. It now contradicts an earlier
line, yet every transition and the ending still agree. A matching route cannot clear that
defect. For exact transcript regression on an Inform project, keep the Skein. For a prose pass
in Twine, keep Proof. If the tester needs access to an unpublished Book under a separate
account, this private file workflow cannot provide it. The author still owns both visits.
