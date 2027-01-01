import type { ImageUploader } from '@rezics/editor';
import { useMemo, useRef, useState } from 'react';
import { createBlogImageUploader } from '../../threads/blog-image-upload';

export function useImages(
  articleId: string | undefined,
  subject: string,
  signal: AbortSignal,
  change: (coverUrl: string) => void,
) {
  const [uploading, setUploading] = useState(false);
  const [cover, setCover] = useState<'ready' | 'pending' | 'failed'>('ready');
  const active = useRef<AbortController | null>(null);
  const upload = useMemo<ImageUploader | undefined>(() => {
    if (!articleId) return;
    const send = createBlogImageUploader(articleId, subject);
    return (file, attempt, occurrence) => send(file, AbortSignal.any([attempt, signal]), occurrence);
  }, [articleId, subject, signal]);

  function cancel() {
    active.current?.abort();
    active.current = null;
    setCover('ready');
  }

  async function choose(file: File) {
    if (!upload || signal.aborted || active.current) return;
    const request = new AbortController();
    active.current = request;
    setCover('pending');
    try {
      const image = await upload(file, request.signal);
      if (!request.signal.aborted && !signal.aborted) {
        change(image.src);
        setCover('ready');
      }
    } catch {
      if (!request.signal.aborted && !signal.aborted) setCover('failed');
    } finally {
      if (active.current === request) active.current = null;
    }
  }

  return { upload, setUploading, cover, cancel, choose, busy: uploading || cover === 'pending' };
}
export type Images = ReturnType<typeof useImages>;
