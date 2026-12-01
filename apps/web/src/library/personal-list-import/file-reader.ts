import { useEffect, useRef, useState } from 'react';

/** A replacement or departure retires a pending local file read before it reaches a provider. */
export function useImportFileReader(onEdit?: () => void) {
  const revision = useRef(0);
  const [readFailed, setReadFailed] = useState(false);

  useEffect(
    () => () => {
      revision.current += 1;
    },
    [],
  );

  function edit() {
    revision.current += 1;
    setReadFailed(false);
    onEdit?.();
  }

  async function read(file: File, onRead: (contents: string) => void) {
    const token = revision.current;
    let contents: string;
    try {
      contents = await file.text();
    } catch {
      if (revision.current === token) setReadFailed(true);
      return;
    }
    if (revision.current === token) onRead(contents);
  }

  return { edit, read, readFailed };
}
