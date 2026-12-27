import { useEffect, useRef, useState, type RefObject, type ReactElement, type ReactNode } from 'react';
import { DownloadIcon, ImageIcon, LinkIcon, Share2Icon } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@rezics/ui/shadcn/dialog';
import { ShareLinkField } from './share-link-field';
import { m } from '../paraglide/messages.js';
import { bookPosterPng } from './book-poster';
import { bookPosterSize } from './share-card';

export type BookShareProps = { href: string; detail?: string; poster?: string | undefined; title: string };
type Poster = { kind: 'idle' | 'loading' | 'failed' } | { kind: 'ready'; url: string; file: File };

export function BookShareDialog({
  trigger,
  ...props
}: BookShareProps & { trigger: ReactElement | ((open: () => void) => ReactNode) }) {
  const [open, setOpen] = useState(false);
  const copyButton = useRef<HTMLButtonElement>(null);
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
          initialFocus={copyButton}
          {...(typeof trigger === 'function'
            ? {
                finalFocus: () =>
                  menu.current?.querySelector<HTMLElement>('[data-slot="content-action-trigger"]') ?? null,
              }
            : {})}
          className="max-h-[calc(100dvh-2rem)] gap-4 overflow-auto sm:max-w-md"
        >
          <DialogHeader className="min-w-0 gap-1 pe-7">
            <DialogTitle>{m.book_share_title()}</DialogTitle>
            <DialogDescription className="text-lg font-semibold text-foreground wrap-anywhere">
              {props.title}
            </DialogDescription>
            {props.detail && <p className="text-sm text-muted-foreground">{props.detail}</p>}
          </DialogHeader>
          {open && <BookShareActions copyButton={copyButton} {...props} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

export function BookShareActions({
  href,
  poster,
  title,
  copyButton,
  beforeCopy,
}: BookShareProps & {
  copyButton: RefObject<HTMLButtonElement | null>;
  /** A live publication can be withdrawn or replaced while the reader considers the link. */
  beforeCopy?: () => Promise<boolean>;
}) {
  const [copy, setCopy] = useState<'idle' | 'pending' | 'copied' | 'manual'>('idle');
  const [image, setImage] = useState<Poster>({ kind: 'idle' });
  const [shareFailed, setShareFailed] = useState(false);
  const download = useRef<HTMLAnchorElement>(null);
  const focusDownload = useRef(false);
  useEffect(() => {
    if (image.kind === 'ready' && focusDownload.current) download.current?.focus();
  }, [image]);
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
    if (copy === 'pending') return;
    setCopy('pending');
    if (beforeCopy && !(await beforeCopy())) {
      setCopy('idle');
      return;
    }
    try {
      await navigator.clipboard.writeText(href);
      setCopy('copied');
    } catch {
      setCopy('manual');
    }
  }

  async function createPoster(trigger: HTMLElement) {
    if (!poster || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setImage({ kind: 'loading' });
    try {
      const blob = await bookPosterPng(poster, controller.signal);
      if (controller.signal.aborted) return;
      const name = title
        .slice(0, 80)
        .replace(/[\\/:*?"<>|]/g, ' ')
        .trim();
      const file = new File([blob], `${name || 'REZICS'} – REZICS.png`, { type: 'image/png' });
      const url = URL.createObjectURL(file);
      objectUrl.current = url;
      focusDownload.current = trigger === document.activeElement;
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
    <div className="grid min-w-0 gap-3">
      <ShareLinkField aria-label={m.book_share_link()} value={href} />
      {image.kind === 'ready' && (
        <img
          src={image.url}
          alt={title}
          {...bookPosterSize}
          className="mx-auto max-h-[42dvh] w-auto max-w-full rounded-sm object-contain"
        />
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          className="ui-control"
          ref={copyButton}
          variant={image.kind === 'ready' ? 'outline' : 'default'}
          type="button"
          aria-disabled={copy === 'pending'}
          aria-busy={copy === 'pending'}
          onClick={() => void copyLink()}
        >
          <LinkIcon data-icon="inline-start" />
          {m.book_share_copy()}
        </Button>
        {image.kind === 'ready' ? (
          <>
            <Button
              className="ui-control"
              render={<a ref={download} href={image.url} download={image.file.name} />}
              nativeButton={false}
            >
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
          <Button
            className="ui-control"
            type="button"
            variant="outline"
            aria-disabled={image.kind === 'loading'}
            aria-busy={image.kind === 'loading'}
            onClick={(event) => void createPoster(event.currentTarget)}
          >
            <ImageIcon data-icon="inline-start" />
            {image.kind === 'loading' ? m.book_share_pending() : m.book_share_create()}
          </Button>
        ) : null}
      </div>
      <p role="status" className="text-sm text-muted-foreground empty:sr-only">
        {copy === 'copied' ? m.book_share_copied() : copy === 'manual' ? m.rwtaglink_manual() : null}
      </p>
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
