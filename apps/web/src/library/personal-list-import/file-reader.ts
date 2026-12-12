import { m } from '../../paraglide/messages.js';
import { useEffect, useRef, useState } from 'react';

/** A replacement or departure retires a pending local file read before it reaches a provider. */
export function useImportFileReader(maxBytes: number, sizeError: string, onEdit?: () => void) {
  const revision = useRef(0);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(
    () => () => {
      revision.current += 1;
    },
    [],
  );

  function edit() {
    revision.current += 1;
    setFailure(null);
    onEdit?.();
  }

  async function read(file: File | undefined, onRead: (contents: string) => void) {
    const token = revision.current;
    if (!file || file.size > maxBytes) {
      setFailure(file ? sizeError : m.library_import_file_choose_or_drop());
      return;
    }
    let contents: string;
    try {
      contents = await file.text();
    } catch {
      if (revision.current === token) setFailure(m.library_vndb_file_read_error());
      return;
    }
    if (revision.current === token) onRead(contents);
  }

  return { edit, read, failure };
}
