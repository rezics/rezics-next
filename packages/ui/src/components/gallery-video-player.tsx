'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { mountYouTube } from './gallery-youtube';
import { galleryVideoAddresses, type GalleryVideoSource } from './gallery-video';

/** The owner mounts this adapter only after a specific Play on YouTube action. */
export function YouTubePlayer({
  source,
  title,
  loading,
  seconds,
  end,
  onFailure,
  onPosition,
}: {
  source: Extract<GalleryVideoSource, { provider: 'youtube' }>;
  title: string;
  loading: string;
  seconds: number;
  end?: number | undefined;
  onFailure: () => void;
  onPosition: (seconds: number) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const callbacks = useRef({ onFailure, onPosition });
  callbacks.current = { onFailure, onPosition };
  useLayoutEffect(() => {
    const host = container.current;
    const address = galleryVideoAddresses(source, window.location.origin);
    if (!host || !address) return callbacks.current.onFailure();
    const embed = new URL(address.embed);
    if (seconds > 0) embed.searchParams.set('start', String(Math.floor(seconds)));
    if (end !== undefined) embed.searchParams.set('end', String(Math.ceil(end)));
    return mountYouTube(
      host,
      embed.href,
      title,
      () => setReady(true),
      () => callbacks.current.onFailure(),
      (time) => callbacks.current.onPosition(time),
    );
  }, [source.id, title, seconds, end]);

  return (
    <div
      data-slot="gallery-video"
      className="relative grid aspect-video min-h-[200px] w-full place-items-center overflow-hidden rounded-xl bg-black text-white"
    >
      {!ready && (
        <p role="status" className="text-sm">
          {loading}
        </p>
      )}
      <div ref={container} className="absolute inset-0" />
    </div>
  );
}
