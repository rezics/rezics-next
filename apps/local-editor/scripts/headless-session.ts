import { editorOperations, openMarkdownSession } from '../src/headless.ts';

// Keep one bounded UTF-8 line, including when stdin arrives in several chunks.
// Invalid or oversized lines become ordinary invalid requests for the SDK.
async function* requests() {
  const line = new Uint8Array(256 * 1024);
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  function parse(): unknown {
    if (size > line.length) return null;
    try {
      return JSON.parse(decoder.decode(line.subarray(0, size)));
    } catch {
      return null;
    }
  }
  for await (const chunk of Bun.stdin.stream()) {
    for (const byte of chunk) {
      if (byte === 10) {
        yield parse();
        size = 0;
      } else if (size < line.length) {
        line[size++] = byte;
      } else {
        size = line.length + 1;
      }
    }
  }
  if (size) yield parse();
}

const [original = '', copy = ''] = Bun.argv.slice(2);
const visit = await openMarkdownSession({ original, copy });
if (!visit.ok) {
  console.log(JSON.stringify(visit));
  process.exitCode = 1;
} else {
  console.log(JSON.stringify({ ok: true, operations: editorOperations, state: visit.state }));
  for await (const request of requests()) {
    const result = await visit.run(request);
    console.log(JSON.stringify(result));
    if (result.state.closed) break;
  }
  visit.dispose();
}
