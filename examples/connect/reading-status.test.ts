import { expect, test } from 'bun:test';
import { readingStatusFile } from '../../apps/web/src/library/reading-status-file.ts';

const { Window } = await import(Bun.resolveSync('happy-dom', `${import.meta.dir}/../../apps/web`));
const sample = await Bun.file(new URL('./reading-status.html', import.meta.url)).text();
const subject = {
  id: '0193ba00-0000-7000-8000-000000000001',
  type: 'bf:Instance',
  label: 'Book: "<em>第二版</em>"',
};
const entry = { subjectId: subject.id, state: 'reader:custom', revision: 1, incarnationId: 'private' };
const label = { text: '閱讀中', lang: 'zh-Hant' };
const { record, json } = readingStatusFile(subject, entry, [{ id: entry.state, label }])!;

function reader() {
  // Only the checked-in reader runs as code. Deliver all file contents through the picker.
  const page = new Window({ settings: { enableJavaScriptEvaluation: true, disableJavaScriptFileLoading: true } });
  page.document.write(sample);
  const input = page.document.querySelector('input[type="file"]');
  const preview = page.document.querySelector('dl');
  function choose(file: Pick<Blob, 'size' | 'arrayBuffer'>) {
    input.files = [file];
    return input.onchange(new page.Event('change'));
  }
  return { page, choose, preview };
}

test('the local reader displays an exported edition literally and refuses ambiguous or private records', async () => {
  const { page, choose, preview } = reader();
  try {
    await choose(new Blob([json]));
    expect(preview.textContent).toContain(subject.label);
    expect(preview.querySelector('em')).toBeNull();
    expect(preview.textContent).toContain(entry.state);
    expect(preview.textContent).toContain(label.text);
    expect(preview.textContent).toContain(subject.id);
    for (const invalid of [
      { ...record, account: 'private-account-id' },
      { ...record, subject_type: 'schema:BookSeries' },
      { ...record, subject_id: subject.id.toUpperCase() },
      { ...record, title: 'x'.repeat(1025) },
      { ...record, state: ' ' },
      { ...record, state_label: 'hidden\u202evalue' },
      { ...record, language: 'en_US' },
    ]) {
      await choose(new Blob([JSON.stringify(invalid)]));
      expect(preview.textContent).toBe('');
      expect(page.document.querySelector('main').textContent).not.toContain('private-account-id');
    }
    await choose(new Blob(['{"state":"duplicate",', json.slice(1)]));
    expect(preview.textContent).toBe('');
    const [start, end] = json.split('第二版');
    await choose(new Blob([start!, new Uint8Array([255]), end!]));
    expect(preview.textContent).toBe('');
  } finally {
    await page.happyDOM.close();
  }
});

test('oversized files stay unread and a delayed preview cannot replace a new selection or reappear after clearing', async () => {
  const { page, choose, preview } = reader();
  const bytes = await new Blob([json]).arrayBuffer();
  try {
    let reads = 0;
    await choose({
      size: 16385,
      arrayBuffer: async () => {
        reads++;
        return bytes;
      },
    });
    expect(reads).toBe(0);
    const first = Promise.withResolvers<ArrayBuffer>();
    const pending = choose({ size: bytes.byteLength, arrayBuffer: () => first.promise });
    const book = JSON.stringify({ ...record, title: 'New selection', subject_type: 'schema:Book' });
    await choose(new Blob([book]));
    first.resolve(bytes);
    await pending;
    expect(preview.textContent).toContain('New selection');
    page.document.querySelector('#clear').click();
    expect(preview.textContent).toBe('');
    const leaving = choose(new Blob([json]));
    page.dispatchEvent(new page.Event('pagehide'));
    await leaving;
    expect(preview.textContent).toBe('');
  } finally {
    await page.happyDOM.close();
  }
});
