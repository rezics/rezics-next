# Watch a game on the local network

In a Games workspace, use **Settings → Remote play · Watch a game** on both computers.
Leave Offline mode and keep Library visible. Finish any local recording in **Clips** first.
Recording and remote viewing share a single window picker. Only one capture can be active. The computers must have similar clocks, support
WebRTC and be able to connect directly on a trusted local network. No account grant is
transferred. The guest receives a silent view. The game and its controls stay on the host.

1. The host chooses **Host a game → Choose game window** and selects a single window in
   the [Library picker](src/main/window-picker.ts). Check the preview. Any content visible in
   this window can be shared, including menus and messages. Cancel if it is the wrong window.
2. Copy the invitation to your guest through an existing private channel. If clipboard access
   is unavailable, select and copy the text manually. Keep both codes private. They include
   local connection information. Library does not store them or relay them through a server.
3. The guest selects **Watch a game**, pastes the invitation and selects **Create reply**.
   Send this reply to the host privately. The host checks who sent the reply, pastes it into
   **Guest reply** and chooses **Approve guest and start**.
4. To end the connection, choose **Stop sharing** on the host or **Leave session** as a guest.
   You can focus the game with Library visible beside it. Restore the source window if video pauses.
   Closing the source, hiding or minimizing Library, leaving Settings or losing the connection ends sharing. Start a new invitation to reconnect. The game continues independently.

Invitations expire after two minutes. One guest can watch for up to ten minutes per session.
Library requests video from one window only. It has no remote keyboard or mouse path. A
platform that cannot provide window capture, a denied OS permission, or a network blocking
local peer traffic can prevent sharing. Neither a relay nor automatic discovery is used.
The guest sees the mean receive buffer delay per frame and the network round trip when the
browser provides them. Neither includes actual monitor latency.

## Exercise the connection with fictional media

Start `bun run --cwd apps/library storybook` on each device. Open the local
[Host](http://127.0.0.1:6008/iframe.html?id=library-remote-play--host&viewMode=story)
and [Guest](http://127.0.0.1:6008/iframe.html?id=library-remote-play--guest&viewMode=story)
previews. Use **Invite to Beacon run** and exchange the two codes as above. These previews
have a separate demo format. They never open the desktop picker.

Only the host can move initially. Choose **Allow guest moves**, move the boat on the guest
and compare both positions. With playback active, choose **Measure response** on the guest.
A synthetic click and white marker return over the media tracks. The guest uses one clock
from sending the pulse to detecting each decoded signal. This includes browser scheduling
and sampling delay, and excludes physical speaker and display output. Wait at least three
seconds between pulses. Missing detections are reported as unavailable.

Revoke guest moves, disconnect the guest and check that the boat stays where it was.
Pair again and confirm the host grants control separately each time. The four board moves,
sound and timing pulse exist only in these preview stories.
