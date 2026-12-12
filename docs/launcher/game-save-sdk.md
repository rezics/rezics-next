# Add REZICS saves to a browser game

Keep the game playable locally. Offer a separate action to load or share a checkpoint through
[REZICS game saves](player-services.md#games-that-request-saves). The player approves one connection
in a first-party window and can end it at any time.

## Set up v1

1. Arrange [registration](player-services.md#enroll-a-browser-game) of one dedicated HTTPS game origin and a game slug with REZICS. The slug
   starts with a lowercase ASCII letter and contains up to 48 lowercase ASCII letters, digits and
   hyphens in total. Registration matches the exact scheme, host and port. Separate paths on a
   shared origin cannot isolate games. Every script on the admitted origin must be trusted.
2. Copy [game-saves.js](../../apps/web/public/sdk/game-saves.js) and optionally the adjacent
   [TypeScript declarations](../../apps/web/public/sdk/game-saves.d.ts) into your game. The Web
   distribution paths are `/sdk/game-saves.js` and `/sdk/game-saves.d.ts`. Serve the module as
   JavaScript from your own origin. Pin the copy with your game release. It needs no dependencies,
   build step or network access at import time.
3. Run the game as a top-level HTTPS page. Use a browser with ES modules, user activation,
   popups, Fetch Metadata and transferable message ports. The game must allow a cross-origin popup to retain its
   opener. A policy such as `Cross-Origin-Opener-Policy: same-origin` breaks the handshake.
   Keep sensitive information out of the referrer. Framed games, shared hosting, local files,
   native binaries and cross-origin isolated builds that sever the opener are outside v1.

Cloud operations require a live REZICS session, enabled service, admitted game and account permission.
The SDK always opens `https://rezics.com/game-saves/connect` with only the game slug in its query.
There is no configurable relay URL. Call it synchronously from a player's click, before any await.
A blocked popup or missing permission leaves local play available.

## Example

Save the following as a page beside `game-saves.js`. Replace `night-train` with the registered slug.
This example keeps a score in memory. In a real game, keep your normal durable local save too.
The player can review a cloud score without granting write access. Uploading a copy requires both
the popup grant and a choice in the game after previewing the current slot.

```html
<!doctype html>
<html lang="en">
  <meta charset="utf-8">
  <meta name="referrer" content="strict-origin">
  <title>Night Train saves</title>
  <button id="play">Earn a point</button>
  <output id="score">0</output>
  <button id="load">Load from REZICS</button>
  <button id="save">Save to REZICS</button>
  <p id="status" role="status"></p>
  <div id="review" hidden>
    <button id="accept"></button>
    <button id="cancel">Cancel</button>
  </div>
  <script type="module">
    import { connectGameSaves, GameSaveError } from './game-saves.js';

    const score = document.querySelector('#score');
    const status = document.querySelector('#status');
    const review = document.querySelector('#review');
    const accept = document.querySelector('#accept');
    const cancel = document.querySelector('#cancel');
    const load = document.querySelector('#load');
    const save = document.querySelector('#save');
    document.querySelector('#play').onclick = () => {
      score.value = String(Number(score.value) + 1);
    };
    load.onclick = () => sync('read');
    save.onclick = () => sync('write');

    async function sync(access) {
      let saves;
      load.disabled = save.disabled = true;
      status.textContent = 'Waiting for REZICS…';
      try {
        saves = await connectGameSaves('night-train', access);
        if (access === 'write' && saves.access !== 'write') {
          status.textContent = 'Read only. Your local score is unchanged.';
          return;
        }
        const { data, revision } = await saves.read('checkpoint');
        let cloud = null;
        if (data !== null) {
          const checkpoint = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data));
          if (checkpoint?.format !== 1 || !Number.isSafeInteger(checkpoint.score) || checkpoint.score < 0) {
            throw new Error('Unsupported checkpoint');
          }
          cloud = checkpoint.score;
        }
        if (access === 'read' && cloud === null) {
          status.textContent = 'No cloud score yet.';
          return;
        }
        status.textContent = `The cloud slot is ${cloud ?? 'empty'}.`;
        accept.textContent = access === 'read' ? 'Replace local score' : 'Save current score to cloud';
        review.hidden = false;
        const approved = await new Promise((resolve) => {
          accept.onclick = () => resolve(true);
          cancel.onclick = () => resolve(false);
          saves.closed.then(() => resolve(false));
        });
        review.hidden = true;
        if (!approved) {
          status.textContent = 'No changes made.';
        } else if (access === 'read') {
          score.value = String(cloud);
          status.textContent = 'Loaded.';
        } else {
          const snapshot = { format: 1, score: Number(score.value) };
          const bytes = new TextEncoder().encode(JSON.stringify(snapshot));
          await saves.write('checkpoint', bytes, revision);
          status.textContent = `Saved score ${snapshot.score}.`;
        }
      } catch (error) {
        status.textContent =
          error instanceof GameSaveError && error.code === 'conflict'
            ? 'Cloud progress changed. Your local score is safe. Review both before saving again.'
            : 'Sync incomplete. Keep playing locally and check the cloud copy before retrying.';
      } finally {
        saves?.disconnect();
        load.disabled = save.disabled = false;
      }
    }
  </script>
</html>
```

## API and recovery

`await connectGameSaves(game, access)` defaults to `'read'`. Request `'write'` for read and write.
Inspect `saves.access` for the actual grant. The player may narrow a write request to read.
An approved connection exposes these operations.

| Call | Result |
| --- | --- |
| `await saves.list()` | `{ revision, slots }` with each slot described by `{ name, bytes }` |
| `await saves.read(name)` | `{ revision, data }` with a `Uint8Array` or `null` for an absent slot |
| `await saves.write(name, data, revision)` | `{ revision }` after creating or replacing a slot |
| `await saves.remove(name, revision)` | `{ revision }` after removal |
| `saves.disconnect()` | Ends access immediately. Safe to call again. |
| `await saves.closed` | Resolves to `'disconnected'`, `'denied'` or `'unavailable'` when access ends |

Use 1–48 ASCII letters, digits, underscores or hyphens for each slot name. A game has up to 16 slots
and 96 KiB of decoded bytes in total per player. Zero bytes is a valid save. The SDK handles canonical
padded RFC 4648 base64 on the message port. Pass a `Uint8Array` directly.

The revision covers **all slots in this game** for the player. Use the revision from the read or list
you reviewed. Even a change to another slot can invalidate it. A successful mutation returns the new
revision. Keep the local attempt until the game has confirmed the outcome. The SDK never retries.

Handle `GameSaveError.code` in the game.

- `conflict` means the cloud revision changed. Keep the local attempt, read again, show both versions
  and let the player choose which to keep or save a copy to a new slot.
- `quota` means the slot or byte limit would be exceeded. Offer a smaller save or let the player
  review slots and explicitly choose what to remove. `invalid` means the request needs correction.
- `denied` covers refusal, lost permission or a write attempted with a read grant.
- `disconnected` covers a closed window, page departure or an ended connection.
- `unavailable` covers a blocked popup, unsupported environment, service failure, malformed reply or
  timeout. Approval has a two-minute deadline and each request has 30 seconds. Timeout or a broken
  protocol ends the connection and rejects pending calls. A lost reply can follow a committed change.
  Review the cloud state before trying again. A new connection requires another player gesture.

## A gamebook checkpoint

A gamebook can use a slot for each playthrough. The example engine below starts with a fixed first
passage and can reconstruct its state from stable choice IDs. It includes both a save format and a
published edition. The slot revision still belongs to the entire game. The game can show a preview
before replacing the current run.

```js
async function previewRun(saves, story) {
  const { data, revision } = await saves.read('run-1');
  if (data === null) return { revision, state: null };
  const saved = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data));
  if (saved?.format !== 1 || saved.edition !== story.edition ||
      !Array.isArray(saved.choices) || saved.choices.length > 2048) {
    throw new Error('Keep this save for a compatible edition.');
  }
  // Replay on a new state. The engine checks each available choice without running side effects.
  let state = story.begin();
  for (const id of saved.choices) {
    if (typeof id !== 'string' || !story.canChoose(state, id)) throw new Error('Invalid story choice.');
    state = story.advance(state, id);
  }
  if (state.passage !== saved.passage) throw new Error('The checkpoint does not match its choices.');
  return { revision, state };
}

async function saveReviewedRun(saves, story, current, reviewedRevision) {
  if (saves.access !== 'write') throw new Error('This connection is read-only.');
  const { passage, choices } = current;
  if (choices.length > 2048) throw new Error('This run needs a different checkpoint format.');
  const checkpoint = { format: 1, edition: story.edition, passage, choices };
  const bytes = new TextEncoder().encode(JSON.stringify(checkpoint));
  return saves.write('run-1', bytes, reviewedRevision);
}
```

Here `story` is the game's own engine. Use the same player gesture and connection handling as in the
[score example](#example). Keep the local run if parsing, validation or the write fails. A game with
random choices or generated passages needs its own replay inputs or a validated snapshot. Narrata
retains its own publication checks, execution state and resume rules.

## Data and compatibility

Sign-in stays on REZICS. The game receives the selected game's save data and slot
metadata without account identity, cookies, tokens, other games' data or a lasting grant. Closing
the connection cannot retract bytes already read. Explain what you store and how you handle local
copies. Avoid personal data, credentials and tracking identifiers in names or payloads.

The game owns the save format. Include a format version, validate incoming data and preserve unfamiliar
versions for a compatible build. Never execute a save as code. A grant does not establish ownership,
license a release or authorize any other REZICS service. Launcher folder backups, native cloud profiles
and Narrata reader progress remain separate.
