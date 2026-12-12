import { useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { DownloadIcon, ImageIcon, LinkIcon, Share2Icon } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { m } from '../paraglide/messages.js';
import { bookPosterSize } from './share-card';

export type BookShareProps = { href: string; poster?: string | undefined; title: string };
type Poster = { kind: 'idle' | 'loading' | 'failed' } | { kind: 'ready'; url: string; file: File };

export function BookShareDialog({
  trigger,
  ...props
}: BookShareProps & { trigger: ReactElement | ((open: () => void) => ReactNode) }) {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  return (
    <>
      {typeof trigger === 'function' && (
        <div ref={menu} className="contents">
          {trigger(() => setOpen(true))}
        </div>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        {typeof trigger !== 'function' && <DialogTrigger render={trigger} />}
        <DialogContent
          {...(typeof trigger === 'function'
            ? {
                finalFocus: () =>
                  menu.current?.querySelector<HTMLElement>('[data-slot="content-action-trigger"]') ?? null,
              }
            : {})}
          className="max-h-[calc(100dvh-2rem)] overflow-auto sm:max-w-md"
        >
          <DialogHeader>
            <DialogTitle>{m.book_share_title()}</DialogTitle>
          </DialogHeader>
          {open && <BookShareActions {...props} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

function BookShareActions({ href, poster, title }: BookShareProps) {
  const [copy, setCopy] = useState<'idle' | 'copied' | 'manual'>('idle');
  const [image, setImage] = useState<Poster>({ kind: 'idle' });
  const [shareFailed, setShareFailed] = useState(false);
  const request = useRef<AbortController | null>(null);
  const objectUrl = useRef<string | null>(null);

  useEffect(
    () => () => {
      request.current?.abort();
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    },
    [],
  );

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(href);
      setCopy('copied');
    } catch {
      setCopy('manual');
    }
  }

  async function createPoster() {
    if (!poster || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setImage({ kind: 'loading' });
    try {
      const response = await fetch(poster, { credentials: 'omit', signal: controller.signal });
      if (!response.ok || response.headers.get('content-type') !== 'image/png') throw new Error('Poster unavailable');
      const blob = await response.blob();
      if (controller.signal.aborted) return;
      const name = title
        .slice(0, 80)
        .replace(/[\\/:*?"<>|]/g, ' ')
        .trim();
      const file = new File([blob], `${name || 'REZICS'} – REZICS.png`, { type: 'image/png' });
      const url = URL.createObjectURL(file);
      objectUrl.current = url;
      setImage({ kind: 'ready', url, file });
    } catch {
      if (!controller.signal.aborted) setImage({ kind: 'failed' });
    } finally {
      request.current = null;
    }
  }

  async function shareFile(file: File) {
    setShareFailed(false);
    try {
      await navigator.share({ files: [file] });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) setShareFailed(true);
    }
  }

  return (
    <div className="grid gap-3">
      {image.kind === 'ready' && (
        <img
          src={image.url}
          alt={title}
          {...bookPosterSize}
          className="mx-auto max-h-[54dvh] w-auto max-w-full rounded-sm object-contain"
        />
      )}
      <div className="flex flex-wrap gap-2">
        <Button className="ui-control" type="button" variant="outline" onClick={() => void copyLink()}>
          <LinkIcon data-icon="inline-start" />
          {m.book_share_copy()}
        </Button>
        {image.kind === 'ready' ? (
          <>
            <Button className="ui-control" render={<a href={image.url} download={image.file.name} />} nativeButton={false}>
              <DownloadIcon data-icon="inline-start" />
              {m.book_share_save()}
            </Button>
            {typeof navigator.share === 'function' && navigator.canShare?.({ files: [image.file] }) && (
              <Button className="ui-control" type="button" variant="outline" onClick={() => void shareFile(image.file)}>
                <Share2Icon data-icon="inline-start" />
                {m.book_share_send()}
              </Button>
            )}
          </>
        ) : poster ? (
          <Button className="ui-control" type="button" disabled={image.kind === 'loading'} onClick={() => void createPoster()}>
            <ImageIcon data-icon="inline-start" />
            {image.kind === 'loading' ? m.book_share_pending() : m.book_share_create()}
          </Button>
        ) : null}
      </div>
      {copy === 'copied' && (
        <p role="status" className="text-muted-foreground">
          {m.book_share_copied()}
        </p>
      )}
      {copy === 'manual' && (
        <input
          aria-label={m.book_share_link()}
          value={href}
          readOnly
          onFocus={(event) => event.currentTarget.select()}
          className="w-full rounded-md border bg-background px-2 py-1.5"
        />
      )}
      {image.kind === 'failed' && (
        <p role="status" className="text-muted-foreground">
          {m.book_share_unavailable()}
        </p>
      )}
      {shareFailed && (
        <p role="status" className="text-muted-foreground">
          {m.book_share_send_failed()}
        </p>
      )}
    </div>
  );
}
