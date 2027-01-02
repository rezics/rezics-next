# Playing games from other publishers

A game, including a visual novel, can link to its publisher’s play or download page. REZICS does
not mirror the build. Show the host before leaving, distinguish the work from each game release
and preserve the return to the selected edition. Use only a currently disclosed link with the right meaning.
A homepage, a catalogue ID and a release are not proof of a safe executable, ownership or an account grant.
Use the [game reader](../../../apps/web/src/features/catalogue/game-reader/README.md#playing-and-getting-a-game)
to add source links or open a release. A browser starts the external game on its publisher's site. Launcher
can import an unpacked game independently of how the player obtained it.
Keep [curated native installation](distribution.md) and its exact review intact.

## Installed games

Import an already unpacked portable game in Launcher. Normal play keeps the existing game and network
behavior. For a compatible local game, the player can instead review and start [one protected run](protected-play.md). Show
the executable, exposed game directory, dedicated writable saves, network choice and restrictions
before starting. Confirm the same proposal again in the host. No password, cloud credential, Library
profile, unrelated save or host environment belongs in the guest. Never retry an unavailable protected
start as ordinary play. Limit this prototype to the OS facilities and launch forms that can uphold the
review. It does not protect an installer run separately. A process observer alone provides no isolation.

The [Windows Sandbox](protected-windows.md) and [Linux](protected-linux.md) prototypes have different
requirements. Both start with networking off. A grant shares the host network for one run, including
local services. Neither provides a separate Internet-only mode. Normal play and publisher websites
keep their existing behavior.

Use the [local backup history](saves.md) offline. For an ordinary local game, review a
[suggested save location](save-discovery.md) or choose the dedicated folder manually. Link the
exact installation to a [portable profile](cloud-sync.md) and choose a snapshot. Upload only that
backup. On another computer import into local history, preview the destination and restore with
the game closed. Preserve conflicting versions. A Subject alone never selects a target. Keep programs,
credentials, unrelated files and local path names out of portable metadata.

## Prototype local game services

Developers can [play a sample and download the SDK](game-sandbox.md) in Studio on Web or Desktop.
Try device saves, offline event delivery, custom statistics, achievements and personal leaderboards.
Practice runs have no public ranking or account transfer.

## Games that request saves

A developer with a dedicated HTTPS origin can integrate the [browser SDK](game-save-sdk.md). The player's
first-party REZICS window identifies the registered game and its origin and lets the player deny,
grant read access or grant read and write access for this connection. Closing or disconnecting ends
access. The game does not receive the player's identity, cookies, platform credentials or other saves.
Use an exact registered origin, a live player session and a dedicated account permission. Keep the
feature closed without configuration and admission. A shared hosting origin cannot distinguish its
publishers and must not be enrolled. Users can inspect a game's saves or move them to Trash even
without permission to run it. Recovery keeps all slots together and refuses to replace a newer save.
On a conflict the SDK reports a stale revision. The game keeps the local
attempt while the cloud retains the newer state.

Game developers can use the same slot operations for different engines, including a
[gamebook checkpoint](game-save-sdk.md#a-gamebook-checkpoint). The engine owns serialization and
compatibility. The [interactive Book reader](../../../apps/web/src/narrata/README.md) stores its own
account progress for each Book release.

## Enroll a browser game

The Website operator verifies the publisher controls the entire HTTPS origin, including every script
and service worker. Reject shared publisher origins, untrusted subpaths and sites where unrelated
authors can publish code. A public catalogue edit never enrolls a game. Configure the optional
`GAME_SAVE_APPS` JSON binding in [Web](../../../apps/web/cloudflare.config.ts). For example, this
reserved example domain illustrates the format.

```json
[{"game":"night-train","name":"Night Train","origin":"https://play.night-train.example"}]
```

Keep at most 64 records in the deployment. Each has a unique slug and exact origin without a path,
trailing slash, credentials, query or fragment. Use an exclusive DNS name outside REZICS. A title
change keeps the record. A different origin or incompatible publishing identity needs a new registration.
Set `"retired":true` on the old entry to block new connections and further calls while retaining
[inspection and deletion](../../../apps/web/src/settings/data-access.md#browser-game-save-privacy). Never
reassign a retired identity or hand over its host with an active grant. Keep retired entries in the registry.
The player can review slot names and sizes and explicitly delete one game's data from Account settings.
Deleting a cloud copy cannot delete a copy already held by the game.

Use a registered `rezics-website` deployment with `PUBLIC_ORIGIN` and `SITE_ORIGINS` matching
`https://rezics.com`. Refresh the Website registration and issue new sessions for the mounted
`game_save:read` and optional `game_save:write` scopes. Each participating account needs a direct
Global `gate:application_data` grant. This gate also admits other installed Application Data products
when their own client and scopes match. See [private records](../../../services/kernel/src/application-data/README.md).
Do not grant a publisher a Website credential or include an access token in a game URL.

The [connection document](../../../apps/web/src/game-saves/approval.tsx) permits its cross-origin opener
only to establish one versioned message channel. It refuses framing. The [relay](../../../apps/web/public/sdk/save-connection.js)
checks the exact opener and enrolled origin before loading the session. Readiness discloses no login
state. Its private same-origin GET requires browser fetch metadata and the registered origin header.
The [Website handler](../../../apps/web/src/game-saves/bridge.server.ts) enforces session CSRF, same-origin
JSON requests and a live registry lookup for each save operation. The tab owns the consent and never
forwards the player's token, identity, full registry or other games' records. Each write uses a
whole-game revision and a fresh command ID. A lost reply can follow a successful write. Reload before
making a new decision.

## Release acceptance

Review the [SDK](../../../apps/web/tests/game-save-sdk.test.ts), [relay](../../../apps/web/tests/game-save-bridge.test.ts)
and [account settings](../../../apps/web/tests/settings-game-saves.test.ts) cases together. With a
dedicated test origin and admitted account, confirm denied access, read-only downgrade, mobile
return, revoked credentials, concurrent edits, disconnection, retirement and erasure. Verify the
[protected play journey](protected-play.md#acceptance) on each supported host. For desktop transfer,
use two independent installations, interrupt a transfer, inspect a divergent snapshot and restore
with the game closed. Source integration alone conveys no certification or deployment approval.
