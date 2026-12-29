# What should Enter open when the selected Atlas revision changes?

[Current contract](../../capabilities/launcher/atlas.md#when-the-selected-revision-changes)

A player has just tabbed to **Open Atlas · r8**. Before the next keystroke,
the installation's shortcut switches to revision 10. Leave Enter with no
action until the player chooses a link again. Keep the new revision visible
so they can tell whether it is the map they wanted.

## The surviving button

The [earlier recovery visit](guiderecovery.md) followed a failed browser
request. This interruption happens before a request. Removing the selected
shortcut already returned focus to the game links in Launcher or the game
title in Overlay. Replacing the revision left the same button focused.
In both mounted clients the accessible name became **Open Atlas · r10**
without a change notice. Enter sent a request for the current Atlas.

[Launcher core](../../../packages/launcher-core/src/game-atlas.ts) gives
every saved revision the destination ID `atlas` and includes the revision
in its label. The ID tells the host which kind of link to resolve.
The revision tells the reader which choice they focused.

## Where should focus go?

The W3C [keyboard guide](https://www.w3.org/WAI/ARIA/apg/practices/keyboard-interface/#discernibleandpredictablekeyboardfocus)
recommends a visible, predictable focus target when the active element
disappears. Its [button pattern](https://www.w3.org/WAI/ARIA/apg/patterns/button/#keyboardinteraction)
describes activation with Space and Enter. An explanation alone would
still leave the new browser action under the player's key.

Adobe's [React Stately list 3.13.0](https://github.com/adobe/react-spectrum/blob/2c58ed3ddd9be9100af9b1d0cfd137fcdc95ba2d/packages/%40react-stately/list/src/useListState.ts#L87-L140)
([Apache 2.0](https://github.com/adobe/react-spectrum/blob/2c58ed3ddd9be9100af9b1d0cfd137fcdc95ba2d/LICENSE))
looks for a nearby enabled item when the focused key disappears. That
makes sense for someone continuing down a list after deleting an entry.
Here the next item could open Community, and the original key can survive
even though the revision changed. Keep the focus recovery, but use a
non-actionable destination.

[Launcher](../../../apps/launcher/src/renderer/session-links.tsx) and
[Overlay](../../../apps/overlay/ui/main.tsx) identify the Atlas button
by its visible revision label as well as its ID. Both reuse their existing
focus targets and put the explanation in a [status region](https://www.w3.org/WAI/WCAG22/Techniques/aria/ARIA22).
Once the reader chooses again, the client sends the usual destination ID.
The host still decides which link is available.

## When to keep the selection

Repeat the change while **Find guides** has focus. Its action still
matches the player's choice. Moving focus away would interrupt a valid
search. The same applies when a refresh supplies the same Atlas label.

In the synthetic keyboard visit, Enter after replacement sent nothing.
Tabbing back to revision 10 and pressing Enter sent one request. Releasing
Space after the change also left the panel open. Chromium exposed the
message as a polite update. This exercise covered the React clients and
their accessibility trees. It did not measure speech output, native window
focus or a real browser handoff.

This safeguard starts when a client receives a visibly different revision.
Two shortcuts can point to different markers on the same revision and have
identical labels. The current client data cannot distinguish those edits
or a change still in transit.
