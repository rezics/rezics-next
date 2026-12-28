# Which time did I take the page upstairs?

[Current contract](../../../apps/web/src/narrata/README.md#find-a-past-choice)

**Use My visits → Find choices to review a decision while keeping your place.** In the
[Night Watch fixture](../../../apps/web/src/narrata/continuous-reading.stories.tsx), I rang
for the ferry on one watch and waited for the fishing boat on the next. Both times I brought
the same damp page upstairs. At visit 14 the first trip was already off the first page of
history. Seven of the eight visible entries had the same chapter title. Selecting an entry
would move my save.

## History and rollback

I read the public [Ren’Py history manual](https://www.renpy.org/doc/html/history.html)
and inspected Ren’Py 8.6.2.26112614. Its [history screen](https://github.com/renpy/renpy/blob/b31387f3cdc2f642d65e4ecedbea2f47587d90cc/gui/game/screens.rpy#L892-L928)
displays recorded dialogue with the speaker. The MIT-licensed engine's
[character implementation](https://github.com/renpy/renpy/blob/b31387f3cdc2f642d65e4ecedbea2f47587d90cc/renpy/character.py#L1667-L1712)
records the displayed words and may attach a rollback identifier.
[Rollback](https://github.com/renpy/renpy/blob/b31387f3cdc2f642d65e4ecedbea2f47587d90cc/renpy/rollback.py#L399-L420)
restores prior game state separately.

Keep that distinction. A reader who remembers “damp page” can find both replies and review
the earlier trip (5 → 6). Its preceding choices identify the ferry at visit 2. Matching
a chapter once, or walking back from the current cursor alone, would lose evidence in a
loop or on another saved path. Narrata uses the saved parent of each arrival and reads
only currently accessible choice programs. Retaining a transcript would preserve words
after withdrawal or a change of reading language.

If the clue is a line of narration about the bakery window, dialogue history is a better
model. This search cannot find arbitrary prose or reproduce an earlier translation.
For a reader who wants to change the answer, the existing story route still offers an
explicit return to the decision.
