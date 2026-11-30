type ToolPlatformId = 'linux' | 'windows' | 'macos' | 'ios' | 'android';
type ToolMode = 'local' | 'stream';

type ToolFixture = readonly [
  id: string,
  title: string,
  summary: string,
  platforms: readonly ToolPlatformId[],
  modes?: readonly ToolMode[],
];

const linux = ['linux'] as const;
const windows = ['windows'] as const;
const mac = ['macos'] as const;
const linuxAndWindows = ['linux', 'windows'] as const;
const linuxAndMac = ['linux', 'macos'] as const;
const desktop = ['linux', 'windows', 'macos'] as const;
const mobile = ['ios', 'android'] as const;
const stream = ['stream'] as const;
const localAndStream = ['local', 'stream'] as const;

export const toolFixtures = {
  record: [
    ['pocket-scene', 'Pocket Scene', 'Set up a phone camera and record a short take in vertical format.', mobile],
    ['clip-compass', 'Clip Compass', 'Mark useful moments in recordings while you review them on a phone.', mobile],
    [
      'audio-overview',
      'Audio Overview',
      'Watch microphones and desktops together in a small preflight window before recording.',
      linuxAndWindows,
      localAndStream,
    ],
    [
      'beam-capture',
      'Beam Capture',
      'Record a single window with its own audio while keeping notifications and other windows out.',
      desktop,
    ],
    [
      'cueboard-live',
      'Cueboard Live',
      'Prepare a cue list and switch overlays during a multi-speaker broadcast.',
      linux,
      stream,
    ],
    ['dotcam', 'Dotcam', 'Add an adjustable camera bubble to a brief screen demonstration.', windows],
    [
      'echo-slate',
      'Echo Slate',
      'Mark timestamps during recording and export a breakdown for the editor.',
      linuxAndMac,
    ],
    [
      'frame-by-frame',
      'Frame by Frame',
      'Record a sequence of open windows and pause at key steps for later annotation.',
      windows,
    ],
    [
      'harbour-capture',
      'Harbour Capture',
      'Capture a pair of monitors with separate audio tracks and record a standby scene.',
      desktop,
      localAndStream,
    ],
    [
      'idle-recorder',
      'Idle Recorder',
      'Start and stop a short recording with a configurable keyboard shortcut.',
      linux,
    ],
    [
      'overlook-cast',
      'Overlook Cast',
      'Keep an eye on bitrate and dropped frames while testing a livestream.',
      linuxAndWindows,
      stream,
    ],
    [
      'scene-lattice',
      'Scene Lattice',
      'Lay out camera, slides and captions in a preview before sending them to the stream.',
      mac,
      stream,
    ],
    [
      'studio-slate',
      'Studio Slate',
      'Record several rehearsal takes and compare control cues side by side.',
      [],
      localAndStream,
    ],
    ['window-raft', 'Window Raft', 'Capture a remote demo from a single application and export it locally.', linux],
  ],
  audio: [
    ['field-note', 'Field Note', 'Capture an outdoor sound on your phone and mark its location in your notes.', mobile],
    ['tiny-mixer', 'Tiny Mixer', 'Trim and combine two voice recordings on a touch screen.', mobile],
    [
      'amplitude-lab',
      'Amplitude Lab',
      'Compare before-and-after levels and normalize several field recordings together.',
      desktop,
    ],
    [
      'breath-trim',
      'Breath Trim',
      'Split a spoken recording at pauses and remove selected breaths manually.',
      linuxAndWindows,
    ],
    [
      'clip-chime',
      'Clip Chime',
      'Create short alternating loops from two recordings and export them as a set.',
      windows,
    ],
    [
      'drop-marker',
      'Drop Marker',
      'Mark spoken chapters in a long recording and export each segment to its own file.',
      linuxAndMac,
    ],
    [
      'fable-filter',
      'Fable Filter',
      'Audition a noise profile on a selected recording segment and undo each processed pass.',
      linux,
    ],
    [
      'groove-notes',
      'Groove Notes',
      'Align drumming takes against a reference track with adjustable beat markers.',
      windows,
    ],
    [
      'harmonic-fold',
      'Harmonic Fold',
      'Layer sound beds and preview fade transitions before exporting a mix.',
      desktop,
    ],
    ['loudness-panel', 'Loudness Panel', 'Measure peaks and integrated loudness for a folder of audio files.', linux],
    ['mono-sieve', 'Mono Sieve', 'Identify which stereo channels contain spoken audio before making a mono copy.', mac],
    [
      'pitch-swatch',
      'Pitch Swatch',
      'Compare the pitch and duration of short samples using a shared reference note.',
      linuxAndWindows,
    ],
    [
      'silt-meter',
      'Silt Meter',
      'Open waveforms and compare several filters using rounded timestamps as bookmarks.',
      [],
    ],
    ['track-ribbon', 'Track Ribbon', 'Cut an interview across several tracks and export an edit decision list.', linux],
  ],
  documents: [
    ['receipt-pocket', 'Receipt Pocket', 'Scan and group expenses while you are travelling.', mobile],
    ['pocket-proof', 'Pocket Proof', 'Review a short proof and return comments from your phone.', mobile],
    [
      'archive-indexer',
      'Archive Indexer',
      'Build a local index of scans with tags, dates and short labels applied in batches.',
      desktop,
    ],
    ['binder-tags', 'Binder Tags', 'Create templates for renaming receipts by sender, project and date.', windows],
    [
      'case-file',
      'Case File',
      'Gather articles and scans into a project with removable cross-references.',
      linuxAndMac,
    ],
    [
      'draft-stacks',
      'Draft Stacks',
      'Compare notes with document drafts and assign the right draft to each project.',
      linuxAndWindows,
    ],
    [
      'folio-scan',
      'Folio Scan',
      'Group pages from a scan by visible document breaks before exporting numbered files.',
      linux,
    ],
    [
      'index-card-box',
      'Index Card Box',
      'Store local notes on cards and link each card to a folder of source documents.',
      mac,
    ],
    [
      'lineage-folder',
      'Lineage Folder',
      'Follow saved revisions of a document set before choosing one to keep.',
      desktop,
    ],
    ['margin-tally', 'Margin Tally', 'Assign highlights from a long document to named review topics.', linuxAndMac],
    [
      'page-loom',
      'Page Loom',
      'Reorder sections across several short documents and assemble a combined reading copy.',
      windows,
    ],
    [
      'receipt-table',
      'Receipt Table',
      'Group receipts by month, merge duplicates and export a local summary.',
      linuxAndWindows,
    ],
    [
      'tabbed-archive',
      'Tabbed Archive',
      'Store small groups of pages in reusable named tabs for quick retrieval.',
      linux,
    ],
    ['wire-bookcase', 'Wire Bookcase', 'Open research notes beside the local files they reference.', []],
  ],
  images: [
    ['thumb-crop', 'Thumb Crop', 'Reframe phone photos into square and portrait layouts.', mobile],
    [
      'anchor-crop',
      'Anchor Crop',
      'Crop a set of layouts to the same focal point while keeping the source image.',
      desktop,
    ],
    [
      'batch-border',
      'Batch Border',
      'Apply the same canvas margin and output format to a folder of images.',
      linuxAndWindows,
    ],
    [
      'chalk-palette',
      'Chalk Palette',
      'Extract a colour palette and preview contrast between chosen foregrounds and backgrounds.',
      linux,
    ],
    [
      'dither-drawer',
      'Dither Drawer',
      'Preview several dithering patterns before exporting compact two-colour illustrations.',
      linux,
    ],
    ['focal-sheets', 'Focal Sheets', 'Turn several camera shots into a contact sheet with readable filenames.', mac],
    [
      'gamma-loupe',
      'Gamma Loupe',
      'Compare shadow detail by switching between temporary exposure presets.',
      linuxAndMac,
    ],
    ['label-brush', 'Label Brush', 'Annotate screenshots with numbered arrows and export a clean image.', windows],
    [
      'mask-mill',
      'Mask Mill',
      'Create reusable masks for corners and subject cutouts in a folder of product photos.',
      desktop,
    ],
    ['pixel-fern', 'Pixel Fern', 'Resize small icons at integer scales and compare per-pixel edge detail.', linux],
    [
      'raster-board',
      'Raster Board',
      'Arrange artwork at different resolutions to review how each image fits its frame.',
      windows,
    ],
    [
      'straighten-shelf',
      'Straighten Shelf',
      'Align tilted scans and check the new edges before saving copies.',
      linuxAndWindows,
    ],
    ['tone-cards', 'Tone Cards', 'Collect colour corrections as shareable presets and apply them to local photos.', []],
  ],
  automation: [
    ['tap-trail', 'Tap Trail', 'Run a repeatable checklist from your phone’s home screen.', mobile],
    [
      'batch-trail',
      'Batch Trail',
      'Preview a batch file rename and record every changed path so it can be reversed.',
      desktop,
    ],
    [
      'counter-clock',
      'Counter Clock',
      'Schedule quiet local file checks and view a record of the files touched.',
      linux,
    ],
    [
      'doorbell-task',
      'Doorbell Task',
      'Run a named action when a file enters a watched folder and inspect what it did.',
      linuxAndWindows,
    ],
    [
      'flow-peg',
      'Flow Peg',
      'Connect local scripts with labelled input and output folders and test them on one file.',
      linuxAndMac,
    ],
    ['folder-tape', 'Folder Tape', 'Copy a reusable folder layout without overwriting existing files.', windows],
    [
      'harvest-queue',
      'Harvest Queue',
      'Execute repeatable media exports from a local queue and restart a failed item.',
      desktop,
    ],
    [
      'keystroke-ledger',
      'Keystroke Ledger',
      'Assign keyboard shortcuts to local actions with a list of safe test inputs.',
      windows,
    ],
    [
      'paper-trigger',
      'Paper Trigger',
      'Move completed documents according to a checklist and keep a local run history.',
      linux,
    ],
    ['pulse-script', 'Pulse Script', 'Run a set of scripts on a schedule and show which step returned an error.', mac],
    [
      'relay-folders',
      'Relay Folders',
      'Mirror a few selected folders and inspect what would be copied before running.',
      linuxAndWindows,
    ],
    [
      'threaded-tray',
      'Threaded Tray',
      'Bundle frequently used local steps into a tray menu with separate dry runs.',
      linux,
    ],
    ['turnstile-files', 'Turnstile Files', 'Put files into a review queue according to size and extension.', []],
  ],
} as const satisfies Record<string, readonly ToolFixture[]>;

export const toolFixtureAuthors = [
  'Clearfile Workshop',
  'Shore Signal Tools',
  'Marsh Works',
  'Fir Desk',
  'Tape & Thread',
  'Delta Key',
  'Blue Atlas Studio',
  'Loop Frame',
] as const;
