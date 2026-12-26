import { ProviderError, valueLimit, type ProviderRequest } from './provider-protocol.ts';

// Only loaded by the disposable provider process. Keep the first MiB for guest data and stack.
const input = 1024 * 1024;
const output = input + valueLimit;
const pages = (output + valueLimit) / 65536;

function invalid(): never {
  throw new ProviderError('wasm');
}

// WebAssembly validates the binary. Check the narrower provider ABI *before* instantiating it.
// Module.exports alone cannot tell us the memory maximum or rule out an implicit start function.
function admit(bytes: Uint8Array) {
  let cursor = 8;
  const byte = () => (cursor < bytes.length ? bytes[cursor++]! : invalid());
  function index() {
    let value = 0;
    for (let shift = 0; shift <= 28; shift += 7) {
      const part = byte();
      value += (part & 127) * 2 ** shift;
      if (part < 128) return value;
    }
    return invalid();
  }

  const signatures = new Set<number>();
  const functions: number[] = [];
  let run: number | undefined;
  let memory = false;
  while (cursor < bytes.length) {
    const section = byte();
    const size = index();
    const end = cursor + size;
    if (end > bytes.length) invalid();
    switch (section) {
      case 0: // Custom metadata
      case 6: // Globals
      case 10: // Code
      case 11: // Data
      case 12: // Data count
        cursor = end;
        break;
      case 1: {
        // Scalar function types only. No recursive types or guest-managed GC heap.
        const count = index();
        for (let i = 0; i < count; i++) {
          if (byte() !== 0x60) invalid();
          const args = index();
          if (args > 32) invalid();
          let matches = args === 4;
          for (let j = 0; j < args; j++) {
            const type = byte();
            if (type < 0x7c || type > 0x7f) invalid();
            if (type !== 0x7f) matches = false;
          }
          const results = index();
          if (results > 1) invalid();
          if (results) {
            const type = byte();
            if (type < 0x7c || type > 0x7f) invalid();
            if (matches && type === 0x7f) signatures.add(i);
          }
        }
        break;
      }
      case 3: {
        const count = index();
        for (let i = 0; i < count; i++) functions.push(index());
        break;
      }
      case 5:
        // One private, fixed-size, 32-bit linear memory with an explicit maximum.
        if (index() !== 1 || byte() !== 1 || index() !== pages || index() !== pages) invalid();
        break;
      case 7:
        if (index() !== 2) invalid();
        for (let i = 0; i < 2; i++) {
          const length = index();
          const name = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes.subarray(cursor, cursor + length));
          cursor += length;
          const kind = byte();
          const id = index();
          if (kind === 0 && name === 'run') run = id;
          else if (kind === 2 && name === 'memory' && id === 0) memory = true;
          else invalid();
        }
        break;
      default:
        // No imports (including WASI), start functions, tables, elements or tags.
        invalid();
    }
    if (cursor !== end) invalid();
  }
  if (!memory || run === undefined || !signatures.has(functions[run]!)) invalid();
}

export function evaluateWasm(encoded: string, { data, compileOnly }: ProviderRequest): string {
  if (typeof encoded !== 'string' || !encoded.length || encoded.length > 32768) invalid();
  const bytes = Buffer.from(encoded, 'base64');
  if (bytes.toString('base64') !== encoded) invalid();
  admit(bytes);
  let module: WebAssembly.Module;
  try {
    module = new WebAssembly.Module(bytes);
  } catch {
    return invalid();
  }
  if (compileOnly) return '';
  try {
    const { memory, run } = new WebAssembly.Instance(module).exports;
    if (!(memory instanceof WebAssembly.Memory) || typeof run !== 'function') invalid();
    const buffer = new Uint8Array(memory.buffer);
    const payload = Buffer.from(data);
    if (payload.length > valueLimit) throw new ProviderError('size');
    buffer.set(payload, input);
    const length: number = run(input, payload.length, output, valueLimit);
    if (length < 0) throw new ProviderError('script');
    if (length > valueLimit) throw new ProviderError('size');
    try {
      // Even memory.grow(0) can detach the view used to pass the input.
      const json = new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(memory.buffer, output, length));
      JSON.parse(json);
      return json;
    } catch {
      throw new ProviderError('json');
    }
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    throw new ProviderError('script');
  }
}
