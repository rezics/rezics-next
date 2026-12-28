import { useId, useLayoutEffect, useRef, useState } from 'react';
import { CameraIcon, CameraOffIcon } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { isbnFrameReader } from './barcode';

type Status = 'off' | 'opening' | 'aim' | 'read' | 'failed' | 'timeout';

export function useIsbnCamera(current: () => boolean, onRead: (isbn: string) => void) {
  const id = useId();
  const preview = useRef<HTMLVideoElement>(null);
  const request = useRef<AbortController | null>(null);
  const [status, setStatus] = useState<Status>('off');
  const active = status === 'opening' || status === 'aim';
  useLayoutEffect(() => () => request.current?.abort(), []);

  function stop() {
    request.current?.abort();
    request.current = null;
    setStatus('off');
  }

  async function start() {
    const video = preview.current;
    if (!video || request.current || !current()) return;
    const operation = new AbortController();
    const { signal } = operation;
    request.current = operation;
    setStatus('opening');
    function finish(next: Status) {
      if (signal.aborted) return;
      stop();
      setStatus(next);
    }
    const timer = window.setTimeout(() => finish('timeout'), 60_000);
    signal.addEventListener('abort', () => window.clearTimeout(timer));
    document.addEventListener('visibilitychange', () => document.hidden && stop(), { signal });
    window.addEventListener('pagehide', stop, { signal });
    window.addEventListener('keydown', (event) => event.key === 'Escape' && stop(), { signal });

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } },
      });
      const release = () => {
        for (const track of stream.getTracks()) track.stop();
        if (video.srcObject === stream) video.srcObject = null;
      };
      // Permission may arrive after cancellation or after the reader has left.
      if (signal.aborted) return release();
      signal.addEventListener('abort', release);
      if (!current()) return stop();
      for (const track of stream.getVideoTracks()) track.addEventListener('ended', () => finish('failed'), { signal });
      video.srcObject = stream;
      await video.play();
      if (signal.aborted) return;
      setStatus('aim');
      const read = await isbnFrameReader(video);
      while (!signal.aborted) {
        if (!current()) return stop();
        const isbn = await read();
        if (signal.aborted) return;
        if (isbn) {
          finish('read');
          if (current()) onRead(isbn);
          return;
        }
        await new Promise((resolve) => window.setTimeout(resolve, 160));
      }
    } catch {
      finish('failed');
    }
  }

  return {
    stop,
    captured: status === 'read',
    stopIfActive: () => {
      if (request.current) stop();
    },
    control: (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Button
            type="button"
            variant="outline"
            className="ui-control"
            aria-expanded={active}
            aria-controls={id}
            onClick={active ? stop : start}
          >
            {active ? <CameraOffIcon aria-hidden="true" /> : <CameraIcon aria-hidden="true" />}
            {active ? m.library_scan_camera_stop() : m.library_scan_camera_start()}
          </Button>
          <span role="status" className="text-sm text-muted-foreground">
            {status === 'opening' && m.library_scan_camera_opening()}
            {status === 'aim' && m.library_scan_camera_aim()}
            {status === 'read' && m.library_scan_camera_read()}
            {status === 'failed' && m.library_scan_camera_failed()}
            {status === 'timeout' && m.library_scan_camera_timeout()}
          </span>
        </div>
        <div id={id} hidden={!active} className="relative aspect-2/1 max-w-lg overflow-hidden rounded-lg bg-black">
          <video ref={preview} muted playsInline aria-hidden="true" className="size-full object-cover" />
          <span aria-hidden="true" className="absolute inset-x-[6%] top-1/2 h-px bg-white shadow-sm shadow-black" />
        </div>
      </div>
    ),
  };
}
