import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage } from '../search/visited-pages';
import { downloadRecording, type MusicCall } from '@rezics/client/music-library';
import type { AboutSearchPage } from '@rezics/client/about-search';
import { MUSIC_LICENSES, type MusicRelease } from '@rezics/operations/music';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Download, Play } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { ShellPathLink } from '../shell/path-link';
import { subjectHref, subjectViewHref } from '../subject/subject-href';
import { downloadLocalBlob } from '../shell/local-download';
import { useDock } from './dock';
import type { MusicAccess } from './transport';
import { time } from './time';

export function CatalogueLink({ id, title, label = title }: { id: string; title: string; label?: string }) {
  const locale = getLocale();
  const { href } = subjectHref({ id, label: title }, locale);
  return (
    <ShellPathLink
      className="underline-offset-4 hover:underline"
      href={href}
      path={href.slice(locale.length + 1) as `/${string}`}
    >
      <bdi>{label}</bdi>
    </ShellPathLink>
  );
}

export function PlayButton({
  items,
  index,
  call,
  preview = false,
}: {
  items: MusicRelease[];
  index: number;
  call: MusicCall;
  preview?: boolean;
}) {
  const dock = useDock();
  const item = items[index]!;
  return (
    <Button
      size="icon"
      type="button"
      className="size-11 shrink-0 rounded-full"
      variant={dock?.current === item.id ? 'default' : 'secondary'}
      aria-label={m.asset_media_play() + ' · ' + item.title}
      disabled={!dock}
      onClick={() => dock?.play({ call, items, index, preview })}
    >
      <Play />
    </Button>
  );
}

export function Facts({ item, license = true }: { item: MusicRelease; license?: boolean }) {
  return (
    <p className="text-sm text-muted-foreground tabular-nums">
      {[
        item.duration ? time(item.duration) : '',
        item.bpm ? item.bpm + ' BPM' : '',
        item.loopMode === 'loop' || item.loopEndFrame !== undefined ? m.asset_media_loop() : '',
        item.mediaType === 'audio/wav' ? 'WAV' : 'MP3',
        license ? item.license : '',
      ]
        .filter(Boolean)
        .join(' · ')}
    </p>
  );
}

function CreditWork({ access, item }: { access: MusicAccess; item: MusicRelease }) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState<AboutSearchPage>();
  const [pages, setPages] = useState(() => firstCursorPage());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const language = getLocale();
  async function load(history = firstCursorPage()) {
    const cursor = history.at(-1)?.cursor;
    setBusy(true);
    setError(false);
    try {
      setPage(await access.search({ text: query.trim(), language, includeNames: true, ...(cursor && { cursor }) }));
      setPages(history);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details>
      <NativeDisclosureSummary>{m.open_music_use()}</NativeDisclosureSummary>
      <form
        className="my-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void load();
        }}
      >
        <Input
          required
          maxLength={512}
          value={query}
          aria-label={m.classification_search()}
          placeholder={m.classification_search()}
          disabled={busy}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(undefined);
          }}
        />
        <Button type="submit" disabled={!query.trim() || busy}>
          {m.curation_puck_search()}
        </Button>
      </form>
      {error && <p role="alert">{m.open_music_failed()}</p>}
      {page && (
        <ul>
          {page.hits.map((hit) => (
            <li key={hit.subjectId}>
              <a
                className="inline-block py-2 underline"
                href={subjectViewHref(
                  { id: hit.subjectId, label: hit.title },
                  language,
                  'relation-edit',
                  '?' + new URLSearchParams({ property: 'rezics:usesMusic', target: item.recordingId }),
                )}
              >
                {hit.title} · {hit.type} · {hit.subjectId}
              </a>
            </li>
          ))}
        </ul>
      )}
      {page && !page.hits.length && <p>{m.open_music_empty()}</p>}
      {page && (
        <VisitedPageNavigation
          section={m.open_music_use()}
          busy={busy}
          {...cursorPageNavigation(pages, page.nextCursor, (history) => void load(history))}
        />
      )}
    </details>
  );
}

export function Credits({ item }: { item: MusicRelease }) {
  return (
    <div className="grid gap-1 text-sm wrap-anywhere">
      <p>
        <bdi>{item.attribution}</bdi> ·{' '}
        <a className="underline" href={MUSIC_LICENSES[item.license]} rel="noreferrer" target="_blank">
          {item.license}
        </a>
      </p>
      <p>
        <bdi>{item.source}</bdi>
      </p>
      <p className="flex flex-wrap gap-x-4 font-medium text-primary">
        <CatalogueLink id={item.recordingId} title={item.title} label={m.discovery_work_context_kind_recording()} />
        <CatalogueLink id={item.versionId} title={item.title} label={m.rw_catalogue_asset_version()} />
      </p>
      {item.sampleRate > 0 && (
        <p>
          {item.sampleRate} Hz · {item.channels} ch
          {item.loopStartFrame !== undefined &&
            ' · ' + m.asset_media_loop() + ' [' + item.loopStartFrame + ', ' + item.loopEndFrame + ')'}
        </p>
      )}
      <p className="text-xs text-muted-foreground">SHA-256 · {item.sha256}</p>
    </div>
  );
}

export function ReleaseActions({
  item,
  access,
  canSearch,
}: {
  item: MusicRelease;
  access: MusicAccess;
  canSearch: boolean;
}) {
  const controller = useRef<AbortController | null>(null);
  const [status, setStatus] = useState<'idle' | 'busy' | 'error'>('idle');
  useLayoutEffect(() => () => controller.current?.abort(), []);
  async function save() {
    if (controller.current) {
      controller.current.abort();
      return;
    }
    const task = new AbortController();
    controller.current = task;
    setStatus('busy');
    try {
      const bytes = await downloadRecording(access.music, item, task.signal);
      task.signal.throwIfAborted();
      downloadLocalBlob(
        new Blob([new Uint8Array(bytes)], { type: 'application/zip' }),
        'rezics-' + item.versionId + '.zip',
      );
      setStatus('idle');
    } catch {
      setStatus(task.signal.aborted ? 'idle' : 'error');
    } finally {
      controller.current = null;
    }
  }
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-1 text-sm">
        <details className="min-w-0 flex-1">
          <NativeDisclosureSummary>{m.open_music_credit()}</NativeDisclosureSummary>
          <Credits item={item} />
          {canSearch && <CreditWork item={item} access={access} />}
        </details>
        <Button type="button" size="sm" variant="ghost" onClick={() => void save()}>
          <Download />
          {status === 'busy' ? m.action_cancel() : m.conversation_download() + ' ZIP'}
        </Button>
      </div>
      {status === 'error' && (
        <p role="alert" className="text-sm">
          {m.open_music_failed()}
        </p>
      )}
    </>
  );
}
