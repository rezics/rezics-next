# Test a local game in Studio

Sign in to Web or [REZICS Desktop](../../../apps/desktop/README.md) and choose **Studio → Game sandbox**
(`/studio?section=game`). Each client keeps its own device profile. The signed-in Studio page
must first load online. The puzzle, replay simulator and downloaded code can then run without
a game server. No score, checkpoint or identity leaves the browser through this SDK.

## A two-move finish

1. With a fresh board, press switch **2**. It lights the first three lamps. Reload while signed
   in to see the saved board. Press **5** to light the rest.
2. Confirm one win, nine points, one unlocked achievement and one ranked finish. Two events
   are waiting. Choose **Reconnect and replay**, then **Resend all**. Both receipts are present.
   The counts and ranking stay the same. The simulator also reconnects on a browser online event.
3. Press any switch to start another round. In the rules preview, compare best and total score,
   change the target and reorder finishes by move count. Download the SDK, sample and rules.
   The preview changes neither play history nor the saved rules.
4. Switch accounts. The next account has a separate game. Return to the original account and
   choose **Clear practice data** to discard this game, including queued moves. Signing out hides
   the game while retaining its local records. Anyone with access to the browser profile or
   same-origin code may be able to inspect local storage. Keep personal information out of saves.

## Integrate the TypeScript modules

Copy [game-services.ts](../../../apps/web/src/game-saves/game-services.ts) and
[five-lights.ts](../../../apps/web/src/game-saves/five-lights.ts) into a browser game or
desktop renderer. The host selects an opaque, non-secret local profile. For guest play,
choose a distinct guest key. Retire the host on any profile switch, including sign-out and
subsequent sign-in to the same account. Create a new host for each visit.

```ts
import { browserGameHost, openGame } from './game-services';
import { acknowledge, fiveLights, flip } from './five-lights';

let active = true;
const host = browserGameHost('guest-on-this-device', () => active);
const game = openGame(fiveLights(), host);
const before = game.snapshot();
const turn = flip(before.save, 1);
await game.record(turn, before.turns.at(-1)?.id ?? null);
await game.replay(acknowledge);
active = false;
```

The browser host requires local storage and Web Locks in a secure context. A desktop host
can supply its own storage and exclusive operation for the same key. Store a turn and its
checkpoint atomically. Use the same event ID and values after a lost response. A changed
last ID means another window moved first. Reopen the snapshot and let the player decide.
Storage failure leaves the prior journal in place.

## Define and deliver events

Each ruleset has a game ID and positive integer revision. Change the revision for a new saved
ruleset. The SDK stores up to 128 unique turns per profile, game and revision. A checkpoint
may have 1,024 UTF-16 code units and a journal up to 524,288. A full journal keeps pending
work intact. Replay, inspect and explicitly clear before recording more moves.

- Give games, events, statistics, achievements and boards IDs of 1–64 ASCII letters, digits,
  underscores or hyphens. Every event must supply each statistic as an integer from zero
  through one billion. Up to 16 statistics can accumulate a sum or keep the best value.
- Define up to 32 achievements with a statistic and a positive threshold. Each achievement
  unlocks once. Up to eight personal leaderboards rank individual events by a selected
  statistic, high or low first, preserving play order for ties. Set `qualify` to another
  statistic to require a positive value for a ranked entry. The sample ranks wins only.
- Call `replay` on reconnection. The host receiver gets game ID, revision, event ID and
  statistic values. It must bind the requesting player independently and deduplicate by this
  player and those three identifiers. Return those identifiers after durable acceptance.
  Delivery stops on an interruption or mismatched receipt. Retry from the first unconfirmed
  event. Use `replay(receiver, true)` for a complete resend. Checkpoints stay local.

## Trust and visibility

A replay acknowledgement confirms delivery only. The sample receiver is a local simulation.
The SDK never promotes self-reports into publisher scores. A first-party host with an
independently authenticated publisher feed can provide the optional read-only `publisher`
adapter for the active profile. Use the same publisher decisions in Web and Desktop. Validate
the publisher and game authority in that host. The SDK checks profile, game and revision,
then computes a separate view over the supplied events. It returns `null` without an adapter.
Studio installs none. Neither adapter data nor local practice grants public ranking or
[platform achievements](../../../services/kernel/src/achievement/contract.ts).

For full saves or player-approved transfers follow the separate [game save SDK](game-save-sdk.md).
See the [focused acceptance cases](../../../apps/web/tests/game-services.test.ts) for
interrupted delivery, profile retirement and rule previews.
