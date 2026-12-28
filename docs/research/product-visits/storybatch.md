# Did my edit break either ending?

[Current contract](../../../apps/web/src/studio/book-structure.md#draft-trials-and-route-inspection)

**Use Studio to compare a few saved routes while repairing a draft.** Two reports called
`playtest.json` can describe entirely different endings. An author who changes one destination
needs to find the first changed move, fix it and check both endings again. Opening the
[original single report](storyreport.md) worked, but in the next file picker I had already
lost the first result. A [coverage sample](storycoverage.md) might try neither exact sequence.

## What the other editors preserve

I read these public implementations. I did not run either editor or send it a story.

- Windows Inform 7 at [3ef6728, Artistic License 2.0](https://github.com/DavidKinder/Windows-Inform7/blob/3ef6728829eda82ed9546e4e852f9962fd900477/LICENSE)
  collects thread ends from the [Skein](https://github.com/DavidKinder/Windows-Inform7/blob/3ef6728829eda82ed9546e4e852f9962fd900477/Inform7/Skein.cpp#L906-L949).
  [Replay All](https://github.com/DavidKinder/Windows-Inform7/blob/3ef6728829eda82ed9546e4e852f9962fd900477/Inform7/ProjectFrame.cpp#L1734-L1763)
  starts the first thread and queues the others, followed by a request to find a difference.
  The [project window](https://github.com/DavidKinder/Windows-Inform7/blob/3ef6728829eda82ed9546e4e852f9962fd900477/Inform7/ProjectFrame.cpp#L852-L868)
  can restart the interpreter on the same compilation before showing the first difference.
  The useful idea for Studio is one version for the whole comparison, with a fresh start per path.
  We keep each file's own first difference since an author can record different observations
  on separate visits to the same choice.
- In [Inky 0.15.2, MIT](https://github.com/inkle/inky/blob/0.15.2/README.md#L161-L163),
  the [live compiler](https://github.com/inkle/inky/blob/0.15.2/app/renderer/liveCompiler.js#L289-L304)
  feeds the choice sequence back by turn number. The
  [controller](https://github.com/inkle/inky/blob/0.15.2/app/renderer/controller.js#L121-L150)
  distinguishes a replay prompt from the return to live interaction. That quick return suits
  one path during writing. For several files, Studio waits for the author to request a check
  and keeps the reviewed results available while one path is open. Stored option IDs let an
  insertion change the visible order without silently switching to another answer.

## Reproduce the repair in Studio

I used the [signal desk](../../../apps/web/src/stories/content/studio/narrata-trial-fixture.ts)
in the Web editor with local fixture data. I selected the files together on desktop and added
them individually at phone width. Both visits used the same synthetic author.

1. In **Play draft**, lend the lamp, ask for the bell, wait twice and throw the switch.
   Save a report with a note about the two whistles. In the second choice, set **Walk to the
   quay** to **End the story** and apply. Play again, keep the lamp and walk to the quay.
   Save that short ending with its own note. The two files can have the same name.
2. Redirect the bell to the quay. In **Open playtest report**, choose both files, a report
   recorded against a missing bell destination and a report in another language. Files
   can also be added one at a time. Review the ordered decisions and **Check reports**.
   The short ending still matches. The bell paths differ on step two. The language refusal
   stays beside its filename and reveals no note.
3. **Replay** the first row. Compare Rail junction with The quay. **Back to reports**
   returns to that specific row. Open it again and use **Go to source** to focus the bell
   destination. Restore Rail junction and apply. Reopen the same review. It flags the
   previous results as stale. **Check again** now matches both endings. The original
   missing target still differs. Replay the first row to see both waits and the switch.
4. **Clear list** when finished. Checking reads private draft placements without saving
   the document or changing reader progress. In a separate visit I interrupted a shared
   placement read. Retry replayed both paths. A denial ended the visit and cleared the list.

**Counterexample.** Replace the switch's reply with a line that says the train crashed.
If the choices and stopping point are identical, both reports can pass. For an author
who needs to compare the actual lines, Inform's transcript comparison is the stronger fit.
Studio compares a bounded selection of routes. It cannot tell whether every ending remains
reachable, the prose is correct or a reader saw the same words.
