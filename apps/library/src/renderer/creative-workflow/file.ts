import { fileLimit } from './references';

const noWorkflow = 'No readable ComfyUI workflow in this PNG. Try the original image or export the workflow as JSON.';
const tooLarge = 'Choose a workflow up to 8 MB or a ComfyUI PNG up to 32 MB.';

// Standard ComfyUI saves use text chunks. Read only uncompressed workflow
// or prompt metadata, without rendering pixels or following embedded URLs.
function embeddedWorkflow(buffer: ArrayBuffer) {
  const view = new DataView(buffer);
  if (view.byteLength < 8 || view.getUint32(0) !== 0x89504e47 || view.getUint32(4) !== 0x0d0a1a0a)
    throw new Error(noWorkflow);
  const decode = new TextDecoder();
  let prompt: Uint8Array | undefined;
  for (let pos = 8, chunks = 0; pos + 12 <= buffer.byteLength && chunks < 4096; chunks++) {
    const length = view.getUint32(pos);
    const type = view.getUint32(pos + 4);
    const start = pos + 8;
    pos += length + 12;
    if (pos > buffer.byteLength) throw new Error(noWorkflow);
    if (type === 0x49454e44) break; // IEND
    const international = type === 0x69545874; // iTXt
    if (type !== 0x74455874 && !international) continue; // tEXt
    const data = new Uint8Array(buffer, start, length);
    const end = data.subarray(0, 9).indexOf(0);
    if (end < 0) continue;
    const key = decode.decode(data.subarray(0, end));
    if (key !== 'workflow' && key !== 'prompt') continue;
    let offset = end + 1;
    if (international) {
      if (data[offset] !== 0 || data[offset + 1] !== 0) continue;
      const tagEnd = data.indexOf(0, offset + 2);
      if (tagEnd < 0) continue;
      const keywordEnd = data.indexOf(0, tagEnd + 1);
      if (keywordEnd < 0) continue;
      offset = keywordEnd + 1;
    }
    if (length - offset > fileLimit) throw new Error(tooLarge);
    if (key === 'workflow') return decode.decode(data.subarray(offset));
    prompt = data.subarray(offset);
  }
  if (prompt) return decode.decode(prompt);
  throw new Error(noWorkflow);
}

export async function workflowText(file: File) {
  const png = file.name.toLowerCase().endsWith('.png');
  if (!png && !file.name.toLowerCase().endsWith('.json'))
    throw new Error('Choose a JSON or PNG file saved by ComfyUI.');
  if (file.size > (png ? 4 * fileLimit : fileLimit)) throw new Error(tooLarge);
  const data = await file.arrayBuffer().catch(() => {
    throw new Error('Could not read this file. Choose it again or try another workflow.');
  });
  return png ? embeddedWorkflow(data) : new TextDecoder().decode(data);
}
