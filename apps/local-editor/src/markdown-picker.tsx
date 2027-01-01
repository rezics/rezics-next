import { useEffect, useRef, useState, type RefObject } from 'react';

// A picker grants one read. Native Open would replace the active save handle.
export function useMarkdownPicker(
  limitMiB: number,
  options: { expectedName?: string; input?: RefObject<HTMLInputElement | null>; onCancel?: () => void },
) {
  const fallback = useRef<HTMLInputElement>(null);
  const input = options.input ?? fallback;
  const { expectedName, onCancel } = options;
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const [copy, setCopy] = useState<{ name: string; source: string; revision: number }>();
  const revision = useRef(0);
  useEffect(
    () => () => {
      revision.current++;
    },
    [],
  );

  async function read(file: File) {
    const id = ++revision.current;
    setCopy(undefined);
    setError('');
    const name = file.name.replace(/[\p{Cc}\p{Cf}]/gu, '�');
    if (expectedName !== undefined && file.name !== expectedName) {
      setError('You chose “' + name + '”. Choose “' + expectedName + '” instead.');
      return;
    }
    if (!/\.(?:md|markdown)$/i.test(file.name)) {
      setError('Choose a .md or .markdown file.');
      return;
    }
    if (file.size > limitMiB * 1_048_576) {
      setError('This file is over ' + limitMiB + ' MiB. Choose a smaller Markdown file.');
      return;
    }
    setReading(true);
    try {
      // A comparison needs the original line endings and any leading BOM.
      const bytes = await file.arrayBuffer();
      if (id !== revision.current) return;
      const source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
      if (source.includes('\0')) throw new Error();
      setCopy({ name, source, revision: id });
    } catch {
      if (id === revision.current) setError('Could not read this file. Choose a UTF-8 Markdown file.');
    } finally {
      if (id === revision.current) setReading(false);
    }
  }

  const picker = (
    <input
      ref={(element) => {
        input.current = element;
        if (element && onCancel) element.oncancel = onCancel;
      }}
      type="file"
      disabled={reading}
      accept=".md,.markdown"
      hidden
      onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (file) void read(file);
      }}
    />
  );
  return { picker, chooseFile: () => input.current?.click(), copy, reading, error };
}
