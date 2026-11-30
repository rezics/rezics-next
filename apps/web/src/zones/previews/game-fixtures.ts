export type GamePlatformId = 'windows' | 'switch' | 'linux' | 'macos' | 'playstation' | 'vr';
type PlayMode = 'solo' | 'local-co-op' | 'online-co-op';

type GameFixture = readonly [
  id: string,
  title: string,
  summary: string,
  platforms: readonly GamePlatformId[],
  modes?: readonly PlayMode[],
];

const windows = ['windows'] as const;
const linux = ['linux'] as const;
const mac = ['macos'] as const;
const switchOnly = ['switch'] as const;
const windowsAndLinux = ['windows', 'linux'] as const;
const windowsAndSwitch = ['windows', 'switch'] as const;
const linuxAndMac = ['linux', 'macos'] as const;
const desktop = ['windows', 'linux', 'macos'] as const;
const allPlatforms = [...desktop, 'switch'] as const;
const consoleAndPc = ['playstation', 'windows'] as const;
const vr = ['vr'] as const;

const local = ['local-co-op'] as const;
const online = ['online-co-op'] as const;
const soloAndLocal = ['solo', 'local-co-op'] as const;
const soloAndOnline = ['solo', 'online-co-op'] as const;
const localAndOnline = ['local-co-op', 'online-co-op'] as const;

export const gameFixtures = {
  adventure: [
    ['pilgrim-tide', 'Pilgrim Tide', 'Follow the lights of a flooded city and rescue its missing pilot.', consoleAndPc],
    ['orbital-dive', 'Orbital Dive', 'Explore a silent research station in room-scale VR.', vr],
    [
      'amber-lock',
      'The Amber Lock',
      'Interview the residents of a locked canal and trace who changed the tide schedule.',
      windowsAndLinux,
    ],
    ['ash-line', 'Ash Line', 'Deliver supplies along a rail line whose stops appear only after rain.', desktop],
    [
      'beacon-crews',
      'Beacon Crews',
      'Split lighthouse duties and coordinate signal patterns across a fogbound strait.',
      allPlatforms,
      localAndOnline,
    ],
    [
      'borrowed-sky',
      'Borrowed Sky',
      'Follow a borrowed weather balloon through letters left in abandoned observatories.',
      windows,
    ],
    [
      'cinder-route',
      'Cinder Route',
      'Evacuate a hillside town by choosing which paths to reopen before sundown.',
      linuxAndMac,
    ],
    [
      'courier-at-dusk',
      'Courier at Dusk',
      'Make evening deliveries and ask each recipient what happened to a missing courier.',
      windowsAndSwitch,
      soloAndLocal,
    ],
    [
      'fruit-stall-stories',
      'Fruit Stall Stories',
      'Run a stall and learn the history of a market by trading different fruit each morning.',
      switchOnly,
    ],
    [
      'map-of-sparrows',
      'A Map of Sparrows',
      'Follow migrating birds to uncover places removed from a family atlas.',
      desktop,
    ],
    [
      'nightward-station',
      'Nightward Station',
      'Play as either of two observers and compare their accounts of the last train.',
      windowsAndLinux,
      online,
    ],
    [
      'orchard-listener',
      'Orchard Listener',
      'Record sounds in an orchard and match them to the memories villagers describe.',
      mac,
    ],
    [
      'salt-letter',
      'Salt Letter',
      'Rewrite a damaged letter piece by piece while travelling along the coast.',
      allPlatforms,
    ],
    [
      'window-on-mars',
      'Window on Mars',
      'Inspect a station from outside its windows to reconstruct its final week.',
      [],
    ],
  ],
  puzzles: [
    ['crystal-foundry', 'Crystal Foundry', 'Rotate rooms to restore a city’s constellation of lanterns.', consoleAndPc],
    ['folded-space', 'Folded Space', 'Fold full-size rooms around you to connect impossible corridors in VR.', vr],
    [
      'angleworks',
      'Angleworks',
      'Turn a set of brass mirrors until every route has a continuous line of light.',
      windowsAndLinux,
    ],
    [
      'braid-and-bridge',
      'Braid and Bridge',
      'Build a pair of bridges whose foundations depend on each other.',
      windowsAndSwitch,
      local,
    ],
    [
      'calico-circuit',
      'Calico Circuit',
      'Thread cloth through a switchboard to reconnect the lights of a theatre.',
      desktop,
      soloAndLocal,
    ],
    ['cardinal-repair', 'Cardinal Repair', 'Read magnetic compasses and reverse one damaged circuit at a time.', linux],
    [
      'chalk-ferry',
      'Chalk Ferry',
      'Draw crossings on a chalk chart and erase paths before the ferries collide.',
      switchOnly,
    ],
    [
      'counterweight-coast',
      'Counterweight Coast',
      'Balance two cranes on opposite banks without sharing the same view.',
      desktop,
      online,
    ],
    ['flicker-keep', 'Flicker Keep', 'Decode a route from lantern intervals that change as the clock moves.', windows],
    [
      'hinges-at-noon',
      'Hinges at Noon',
      'Fold a paper town across its seams to connect doors that face different streets.',
      linuxAndMac,
    ],
    [
      'ink-and-igneous',
      'Ink and Igneous',
      'Use differently coloured ink to route molten rock into matching moulds.',
      windowsAndLinux,
      soloAndOnline,
    ],
    [
      'mirror-market',
      'Mirror Market',
      'Find matching stalls that are visible only in different mirrored rooms.',
      allPlatforms,
      localAndOnline,
    ],
    ['phase-yard', 'Phase Yard', 'Shift freight platforms through four clock phases to free a stalled train.', windows],
    [
      'tessellate-tide',
      'Tessellate Tide',
      'Fit shoreline tiles as the amount of available space changes with each tide.',
      switchOnly,
    ],
  ],
  management: [
    [
      'orchard-starlight',
      'Orchard Starlight',
      'Restore an upland orchard and keep it open to your neighbours.',
      consoleAndPc,
    ],
    [
      'aquarium-depths',
      'Aquarium Depths',
      'Arrange a reef around you and monitor its animals from your VR headset.',
      vr,
    ],
    [
      'after-the-rain',
      'After the Rain',
      'Adjust a rooftop garden to the amount and direction of each rain shower.',
      desktop,
    ],
    [
      'breadline-bay',
      'Breadline Bay',
      'Schedule ovens and deliveries in a small bakery with two players at the counter.',
      windowsAndSwitch,
      soloAndLocal,
    ],
    [
      'campbell-creek',
      'Campbell Creek',
      'Move survey crews between habitats without disrupting nesting birds.',
      linuxAndMac,
    ],
    [
      'dawn-apothecary',
      'Dawn Apothecary',
      'Grow ingredients on a shared growing calendar before they are needed by the village.',
      windows,
      soloAndOnline,
    ],
    [
      'evening-terminal',
      'Evening Terminal',
      'Reassign platforms while trains, commuters and cargo share the night timetable.',
      desktop,
    ],
    [
      'gathering-season',
      'Gathering Season',
      'Keep a communal pantry stocked while harvests vary from week to week.',
      switchOnly,
      local,
    ],
    [
      'hearth-library',
      'Hearth Library',
      'Manage a travelling library and choose which collections to carry to the next town.',
      allPlatforms,
    ],
    [
      'lotus-repair',
      'Lotus Repair',
      'Repair instruments with limited materials and trade spare parts with other workshops.',
      linux,
      soloAndOnline,
    ],
    [
      'midnight-greenhouse',
      'Midnight Greenhouse',
      'Use the overnight heat from a workshop to raise difficult seedlings.',
      linuxAndMac,
    ],
    [
      'river-register',
      'River Register',
      'Maintain a log of river traffic and reorganize docking when the current changes.',
      windowsAndLinux,
    ],
    [
      'shellmaker-town',
      'Shellmaker Town',
      'Pair workshops and apprentices while meeting orders from three neighbouring islands.',
      desktop,
      online,
    ],
    [
      'warm-front',
      'Warm Front',
      'Restore public spaces after a frost and plan how to keep a town warm through winter.',
      switchOnly,
    ],
  ],
  short: [
    ['courier-pulse', 'Courier Pulse', 'Complete one rooftop delivery before the clocks reset.', consoleAndPc],
    ['minute-summit', 'Minute Summit', 'Climb a small VR boulder route in one minute.', vr],
    [
      'bell-before-dawn',
      'Bell Before Dawn',
      'Spend fifteen minutes aligning temple bells before the first ferry departs.',
      windowsAndLinux,
    ],
    [
      'blue-jar',
      'Blue Jar',
      'Listen to one field recording and arrange the objects that made its sounds.',
      linuxAndMac,
    ],
    [
      'bus-stop-echo',
      'Bus Stop Echo',
      'Try to catch a bus by learning what happens at each stop in one short loop.',
      allPlatforms,
    ],
    [
      'clockwork-queue',
      'Clockwork Queue',
      'Serve orders before a small shop closes, with an optional second player on the till.',
      windowsAndSwitch,
      soloAndLocal,
    ],
    [
      'first-delivery',
      'First Delivery',
      'Complete one courier route while choosing between speed and helpful detours.',
      windows,
    ],
    [
      'gull-count',
      'Gull Count',
      'Identify birds that match a single volunteer’s tally sheet before the tide comes in.',
      switchOnly,
    ],
    [
      'kettle-corner',
      'Kettle Corner',
      'Brew the right tea for each passenger during one brief delay at a station.',
      desktop,
    ],
    [
      'minute-menders',
      'Minute Menders',
      'Repair three clocks together while each player can move only one of their hands.',
      desktop,
      localAndOnline,
    ],
    ['reedwalk', 'Reedwalk', 'Travel one quiet boardwalk while choosing which bird calls to follow.', switchOnly],
    [
      'ribbon-score',
      'Ribbon Score',
      'Lay ribbon paths on a tabletop during a ten-minute cooperative session.',
      linux,
      local,
    ],
    [
      'shortwave-supper',
      'Shortwave Supper',
      'Find a recipe from a radio broadcast and prepare it before the signal fades.',
      windowsAndLinux,
    ],
    [
      'train-for-one',
      'Train for One',
      'Read one carriage of notes to decide which person left an unfinished drawing.',
      mac,
    ],
  ],
  experimental: [
    [
      'island-echo',
      'Island Echo',
      'Record the noises of an island that rearranges itself after each storm.',
      consoleAndPc,
    ],
    ['echo-theatre', 'Echo Theatre', 'Walk through spatial recordings arranged as an immersive stage in VR.', vr],
    [
      'atlas-without-north',
      'Atlas Without North',
      'Navigate a map that rotates whenever the player speaks a new direction.',
      desktop,
    ],
    [
      'bottle-choir',
      'Bottle Choir',
      'Blow across bottles together and build chords that reveal a submerged path.',
      windowsAndLinux,
      online,
    ],
    ['cracked-meter', 'Cracked Meter', 'Construct a story by placing beats in gaps of irregular length.', linux],
    [
      'doubled-forest',
      'Doubled Forest',
      'Explore the same clearing through two clocks that run at different speeds.',
      windowsAndSwitch,
      local,
    ],
    [
      'fathom-scripts',
      'Fathom Scripts',
      'Learn commands aboard a research craft by listening to its past operators.',
      desktop,
    ],
    [
      'feather-relay',
      'Feather Relay',
      'Pass short written cues to one another to move a flock across a field.',
      linuxAndMac,
      online,
    ],
    [
      'glass-answers',
      'Glass Answers',
      'Tilt translucent texts until bits of separate conversations overlap.',
      switchOnly,
    ],
    [
      'island-in-parentheses',
      'Island in Parentheses',
      'Revisit earlier scenes whenever a character chooses a different footnote.',
      windows,
    ],
    [
      'lantern-archive',
      'Lantern Archive',
      'Watch projected shadows and assemble a record from the pieces that survive.',
      linuxAndMac,
    ],
    [
      'one-drifting-room',
      'One Drifting Room',
      'Move a room between weather systems by arranging the furniture differently.',
      allPlatforms,
      soloAndLocal,
    ],
    [
      'pattern-of-frost',
      'Pattern of Frost',
      'Make routes through an ice sheet that remembers the shape of earlier paths.',
      windowsAndLinux,
    ],
    [
      'pinhole-address',
      'Pinhole Address',
      'Project photographs into a dark room to decode a series of undelivered addresses.',
      [],
    ],
  ],
} as const satisfies Record<string, readonly GameFixture[]>;

export const gameFixtureStudios = [
  'Copper Beacon Studio',
  'Moth Relay',
  'Blank Harbour',
  'Cloud Gauge',
  'Pine Atlas',
  'Pocket Loom',
  'Knotted Wave',
  'Cedar Track',
] as const;
