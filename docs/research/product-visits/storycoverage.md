# Which choice should I try before I trust the ending?

[Current contract](../../../apps/web/src/studio/book-structure.md#draft-trials-and-route-inspection)

**Use Choice coverage for a Narrata author deciding what to play next.** Keep the
[route audit](routeaudit.md) for structural questions and the [playtest report](storyreport.md)
for an exact reproduction. An automatic walk can find an ending the author's own routes have
never reached. Even if both finish in the same chapter, a changed condition can remove one way in.

## Three different meanings of a visit

The comparison covers public manuals and source files. The Studio visit uses an original
fixture. It involved no other editor sessions, example stories or manuscript uploads.

- In Twine, [Test From Here](https://twinery.org/reference/en/publishing/testing.html)
  treats the selected passage as the opening. The manual warns about skipping setup.
  [Story statistics](https://github.com/klembot/twinejs/blob/2.12.0/src/dialogs/story-details/story-stats.tsx)
  in [Twine 2.12.0, GPL-3.0](https://github.com/klembot/twinejs/blob/2.12.0/LICENSE)
  include broken links. A link can be valid and still unavailable to this visitor. Keep
  the map and simulation for checking a passage in isolation.
- In [ink v1.2.1, MIT](https://github.com/inkle/ink/blob/v1.2.1/LICENSE.txt),
  [StoryState](https://github.com/inkle/ink/blob/v1.2.1/ink-engine-runtime/StoryState.cs)
  maintains container visit counts by path. [Story](https://github.com/inkle/ink/blob/v1.2.1/ink-engine-runtime/Story.cs)
  consults the target's visit count when processing a once-only choice. The lesson for
  Studio is to ask the running interpreter which answers remain available on each arrival.
  Narrata uses its own counters and returns.
- In ChoiceScript revision 60a6c3e, [Quicktest](https://github.com/dfabulich/choicescript/blob/60a6c3ee7393c9ee7e42650b8e1642ae38e3cb6a/quicktest.js)
  delegates to [autotest](https://github.com/dfabulich/choicescript/blob/60a6c3ee7393c9ee7e42650b8e1642ae38e3cb6a/autotest.js),
  which reports untested lines by scene. The [Randomtest form](https://github.com/dfabulich/choicescript/blob/60a6c3ee7393c9ee7e42650b8e1642ae38e3cb6a/randomtest.html)
  offers a seed, line counts and a preference for less-used answers. Its
  [selector](https://github.com/dfabulich/choicescript/blob/60a6c3ee7393c9ee7e42650b8e1642ae38e3cb6a/randomtest.js)
  samples among the least used options when that preference is on.
  [ChoiceScript License 1.0](https://github.com/dfabulich/choicescript/blob/60a6c3ee7393c9ee7e42650b8e1642ae38e3cb6a/LICENSE.txt)
  restricts commercial use. We adopted the question of which answer deserves attention.
  A deterministic prefix lets the author select and revisit one case.

## A worked return visit

In Studio's [signal desk fixture](../../../apps/web/src/stories/content/studio/narrata-trial-fixture.ts),
lend the lamp, ring the bell, wait twice and throw the switch. The route inspector's automatic
sample can report nine of nine options tried. All four sampled endings say Rail junction.
**Try another choice** returns to the last fork. The stairs are disabled there because the
lamp has already left the desk.

Open **Choice coverage** in that trial. Five of 22 enabled options across the observed states
were tried on the recorded route. **Untried choices** shows a way to the stairs that
starts by keeping the lamp. **Try choice** plays that prefix and takes the stairs. The
resulting counters can be compared with the original path. **Return to original** restores
the ending and any imported note. Reopen coverage to include the detour. Seven of 22 have
now been tried. On a phone, use the group selector to move from untried answers to
**Routes to endings**. Expand a long route and replay the whole sequence.
Two successful routes to one chapter count separately.

For a harder case, start a fresh editor visit. Replay the original report and close the
trial before trying any detours. Give both the boat and bell answers the label
“Follow the sound”. Send the third answer directly to the quay instead of Rail junction.
The first answer still calls the quay and returns. The sample can still find four routes
to endings, yet the original report no longer works. In the inspector, **Choice coverage**
accepts just the first move from that report. **Stops and loops** identifies the third answer
at step two. Replay it to inspect the destination and follow **Go to source**. The same chapter
count or even the same number of successful routes cannot detect this regression.

Now let the whistle increment fall to zero. Previously the first two waits changed the state.
Now the same state recurs. Inspect **Stops and loops**, replay the repeat and look at the
disabled switch. Increasing the trust required to leave the quay produces a different stop.
The trial shows the failed rule and offers its source. A repeat alone cannot establish that
every exit is closed.

## When to choose differently

If an exit opens only on the fortieth visit, a depth-32 sample can miss it. A recorded route
can supply that evidence within the replay budget. With two required selections, seeing every
individual answer still leaves pairs untested. For a ChoiceScript game's line-level review or
many seeded playthroughs, use its own tools. Studio offers specific next moves within the
sample, without certifying every ending or measuring source-line coverage.
