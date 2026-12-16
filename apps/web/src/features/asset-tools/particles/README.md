# Particle preview

The [editor](index.tsx) runs a self-contained 2D Canvas simulation. A VFX record supplies a starting point.
Any published preview, author, rights and original file remain on the Subject. This tool only works with
in-memory settings and an explicitly selected data file. It never evaluates scripts or fetches references.

With no file, the initial preset is Tidal light. A record may specify emissions per second, a lifetime in
seconds and a maximum simultaneous count. Each valid value overrides its corresponding initial setting.
Invalid values keep the preset default and trigger a notice. A selected file completely replaces these
defaults. Restore initial values recovers the opening profile after choosing another preset or editing it.

Use the preview to position the emitter or adjust its X and Y fields. Enter precise values next to the
sliders. Each edit starts a repeatable two-second preview. Rewind returns to frame zero. Next frame pauses
playback and advances one simulation tick. The time display counts simulation seconds. The live count
includes particles outside the frame until their lifetime expires.

## Interchange

Save preset downloads a UTF-8 JSON object with exactly three members. The `format` value is
`"rezics-particles"`, `version` is the number `1` and `settings` is a complete
[Profile](profile.ts). The host accepts a JSON file up to 64 KiB. Unrecognized members, missing fields,
invalid choices and out-of-range settings reject the whole file. To produce a sample from the workspace root
use `bun -e 'import {presets,writeProfile} from "./apps/web/src/features/asset-tools/particles/profile.ts"; console.log(writeProfile(presets.lantern))'`.

The `bounds` table gives inclusive minimum, maximum and editor slider increment. Finite intermediate
values are allowed in file settings. `seed` and `maxParticles` must be integers. The `choices` table
defines each string enumeration. The three colours use six hexadecimal digits after a leading hash.
The saved file preserves the emitter, motion, appearance and random seed. Playback time, speed and the
current particle population stay local to the session.

The logical stage is 960 × 600 pixels, with positive X rightwards and positive Y downwards. Emitter positions
are percentages from the top left. Radius is in pixels and is half the span for line emission. Direction
is clockwise from up in degrees, or clockwise from the local outward normal for a ring. Spread is the full
cone angle. Speed is the central launch speed in pixels per second. Gravity and wind are vertical and
horizontal accelerations. Turbulence controls the amplitude of phase-shifted forces. Curl rotates the
velocity in radians per second and drag exponentially attenuates it. Size is the nominal starting diameter.
End scale multiplies it at expiry. A particle interpolates between the two colours over its lifetime.

Save frame and transparent PNG both capture the current state at 1920 × 1200. Sprite sheet records
16 transparent 480 × 300 frames at 10 frames per second, starting with the displayed frame and proceeding
left to right across each of four rows. A fork of the seeded simulation supplies the remaining frames,
so exporting a sequence cannot consume randomness or advance the displayed scene. Playback speed is a
preview preference. The exported sequence always uses equal simulation-time intervals.

## Work bounds

The [simulation](simulation.ts) uses fixed 60 Hz steps with a hard limit of 3,000 live particles,
1,000 births per second and 12 seconds of life. Playback accepts at most 100 ms of elapsed time per
animation callback and speeds up to 2×. Each tick visits the population once. [Drawing](render.ts)
uses a generated colour strip for one active shape and skips offstage sprites. A capture owns at most
one additional population, colour strip, tile and output canvas. Only one PNG capture runs at a time.

[Playback](player.ts) pauses under reduced motion until explicitly started, stops drawing when hidden
or outside the viewport and cancels work on unmount. A missing 2D context leaves the settings and
JSON export available. Invalid files leave selection and recovery with the host.
