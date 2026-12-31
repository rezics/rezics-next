# Package an interactive Post

Use `@rezics/interactive-web` in the composer, CLI and Content to turn the same sources into the same
offline HTML document. A [Post](../../docs/products/community/posts.md) still needs a separately authored
readable body. Search and previews can use that document without opening the package.

```ts
import { buildInteractiveWeb, unpackInteractiveWeb } from '@rezics/interactive-web';

const first = await buildInteractiveWeb({
  html: '<button>Next chapter</button><output>Winter</output>',
  css: 'output { display: block; color: #26734d }',
  js: `document.querySelector('button').addEventListener('click', () => {
    document.querySelector('output').textContent = 'Spring';
  });`,
});

const files = unpackInteractiveWeb(first.source);
const revision = await buildInteractiveWeb({ files });
const rebuilt = await buildInteractiveWeb({ zip: revision.source });
```

Supply one of these inputs. All names and text use UTF-8.

- `{ html, css?, js? }` preserves HTML as `index.html`. Supplying CSS or JS adds `editor.css`,
  `editor.js` and a reserved `rezics-editor.json` marker. Keep the marker on edit. It attaches the
  stylesheet in the head and runs the script at the end of the body. An HTML-only document needs
  no marker.
- `{ files: [{ path, bytes }] }` takes project-relative paths and raw `Uint8Array` values.
  Include one `index.html` at the root. A single enclosing folder is removed.
- `{ zip }` takes an in-memory, single-volume ZIP of stored or deflated files. Folder and ZIP
  imports have the same path, format and expansion rules. `unpackInteractiveWeb` returns editable
  source files after archive checks. Always rebuild them before preview or submission.

## Prepare the site

Use a built single-page application. Include ordinary local `script src` and `link rel="stylesheet"`
references or inline script and style blocks. Classic deferred scripts run in document order at the end
of the body. A local `script type="application/json" src="data.json"` puts the data in that element
for JavaScript to read as text. Use event listeners in script blocks. Inline event attributes and
module imports are outside this profile. Bundle dependencies locally.

Use local paths from the referring document or stylesheet. A leading slash starts at the project
root. CSS accepts `url()` and unqualified local `@import` rules. Fragment links and inline SVG
graphics work. Include raster images as PNG, JPEG, GIF or WebP, fonts as WOFF, WOFF2, TTF or OTF,
audio as MP3, WAV, Ogg or M4A, and short video as MP4 or WebM with optional WebVTT tracks.
The builder embeds these files as data URLs. A single HTML file may supply such URLs directly.

Do not reference remote files, nested frames, HTML forms or external destinations. For responsive
images use one image and CSS sizing. `srcset` and CSS image sets are unsupported. Runtime code cannot
request project files over HTTP. The builder uses parsers and never executes author code. Static
validation cannot predict runtime behavior, browser codec support or resource consumption.

## Review and delivery

The result includes `source` (the canonical editable ZIP), `output` (the runnable HTML bytes) and
`manifest`. Both byte arrays and each inventoried file have a byte count and lowercase hexadecimal
SHA-256 digest. Manifest version 1 selects `index.html`. Its script and style hash arrays contain
padded base64 digests of the exact approved inline content, including a frame readiness signal.
Content rebuilds from the retained source and verifies the artifact at seal time. A change to
the bytes or the reviewed Post requires a fresh decision.

Run the sealed output only inside the isolated renderer with its enforced response policy.
Never insert output into a first-party document or serve it from the main site. A successful build
grants no access to upload, approve, publish or execute a presentation.

## Limits and recovery

Allow up to 128 files and 256 ZIP records, 16 MiB of expanded source, 128 KiB of additional archive
space and 16 MiB of output. Source storage uses sorted paths and fixed ZIP settings. The ZIP reader
checks local and central records, types, disjoint ranges, actual expansion and CRC before returning
files. It writes no paths to disk.

Use portable NFC paths up to 240 UTF-8 bytes and 16 segments. Mixed-case aliases, parent path
entries, symlinks and nested archives are rejected. Image headers must describe at most 40 million
pixels and 16,384 pixels per side. Keep JSON blocks within 1 MiB. Use at most 4,096 local references
and 16 stylesheet levels. Repeated embedded resources count on each use. Scripts and styles share
48 distinct policy hashes, including the readiness signal. Consolidate repeated style attributes into
classes. HTML admits up to 32,768 elements and comments, 128 attributes per element, 128 nesting
levels and 128 author script and stylesheet elements.

Catch `InteractiveWebError` to show the file, code and optional line and column. Preserve the
original input on failure. Fix the selected source, rebuild it and preview the exact new output
before approving it. [Acceptance cases](tests/package.test.ts) cover reproducibility, recovery,
resource selection and size limits.
