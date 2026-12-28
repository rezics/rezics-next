import { Button } from '@rezics/ui/shadcn/button';
import { useQuery } from '@tanstack/react-query';
import { useId, useLayoutEffect, useRef, useState, type ContextType, type Dispatch, type SetStateAction } from 'react';
import { m } from '../../../paraglide/messages.js';
import type { OverviewContext } from '../../pages/overview-context';
import { spoilerLevel } from '../../pages/shared';
import { withSubjectVisitReturn } from '../../pages/subject-visit-navigation';
import { musicListingIdentity } from '../music-listing-row';
import { currentPressing } from './pressing';
import type { Pressing } from './track-order';
import { EditionCopies } from './copies';
import { loadMusicRelease } from './actions';
import { musicReleasePreviousLimit, type MusicReleaseAddress } from './model';
import { musicReleaseReturnHref } from './navigation';

export type Comparison = { source: string; recording?: { id: string; name: string } } | undefined;
export type RecordingChoice = {
  pair: Pressing[];
  position: Pressing['position'];
  paged: boolean;
  retireChoice: (membership: string) => void;
  setPair: Dispatch<SetStateAction<Pressing[]>>;
  comparison: Comparison;
  choose: Dispatch<SetStateAction<Comparison>>;
};

type PressingProps = RecordingChoice & {
  title: string;
  label: string;
  overview: Pick<
    NonNullable<ContextType<typeof OverviewContext>>,
    'locale' | 'subject' | 'reader' | 'realm' | 'cacheReader'
  >;
  membership: string;
  address: MusicReleaseAddress;
  returnTo: string;
  retire: () => void;
};

/** Compare one recording across the open checks. An edition retains only its own cursor history. */
export function PressingTracks(props: PressingProps) {
  const { title, overview, comparison, choose, pair, setPair, address, membership } = props;
  const opener = useRef<HTMLButtonElement>(null);
  const { position, paged, retireChoice } = props;
  const selected = pair.find(
    (edition) =>
      edition.address.id === address.id &&
      edition.membership === membership &&
      edition.position.address.cursor === position.address.cursor,
  );
  const other = pair[0];
  const repeated = !selected && pair.some((edition) => edition.address.id === address.id);
  const source = useId();
  const picking = comparison?.source === source && !comparison.recording;
  const recording = comparison?.recording;
  const o = { locale: overview.locale as never };
  const trigger = useRef<HTMLButtonElement>(null);
  useLayoutEffect(
    () => () => {
      choose((current) => (current?.source === source ? undefined : current));
    },
    [source, choose],
  );

  return (
    <div
      className="min-w-0"
      onKeyDown={(event) => {
        if (!event.defaultPrevented && event.key === 'Escape' && (picking || recording || selected)) {
          event.preventDefault();
          event.stopPropagation();
          setPair([]);
          choose(undefined);
          trigger.current?.focus();
        }
      }}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {recording && comparison.source === source && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="ui-control-sm"
            onClick={() => {
              choose(undefined);
              trigger.current?.focus();
            }}
          >
            {m.music_pressing_close({}, o)}
          </Button>
        )}
        {repeated && <span className="text-sm text-muted-foreground">{m.music_edition_repeated({}, o)}</span>}
        {!repeated && (selected || pair.length < 2) && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="ui-control-sm max-w-full h-auto text-balance whitespace-normal wrap-anywhere"
            aria-description={title}
            ref={selected?.opener ?? opener}
            onClick={() => {
              choose(undefined);
              setPair(
                selected
                  ? []
                  : [
                      ...pair,
                      {
                        address,
                        membership,
                        label: props.label,
                        name: paged
                          ? m.subject_connections_page_status({ page: position.pageNumber ?? 1 }, o) + ' · ' + title
                          : title,
                        position,
                        retire: () => retireChoice(membership),
                        opener,
                      },
                    ],
              );
            }}
          >
            {selected
              ? m.music_pressing_close({}, o)
              : other
                ? m.music_trackorder_with({ name: other.name }, o)
                : m.music_trackorder_start({}, o)}
          </Button>
        )}
        <EditionCopies edition={props.address.id} title={title} />
        <Button
          ref={trigger}
          type="button"
          variant="outline"
          size="sm"
          className="ui-control-sm w-full justify-start"
          aria-description={title}
          aria-expanded={picking}
          onClick={() => {
            setPair([]);
            choose(picking ? undefined : { source });
          }}
        >
          {picking
            ? m.music_pressing_close({}, o)
            : recording
              ? m.music_pressing_change({}, o)
              : m.music_pressing_compare({}, o)}
        </Button>
      </div>
      {selected && pair.length === 1 && (
        <p role="status" className="text-sm text-muted-foreground">
          {m.music_trackorder_choose({}, o)}
        </p>
      )}
      {(picking || recording) && (
        <TrackWindow
          {...props}
          source={source}
          onPick={(id, name) => {
            choose({ source, recording: { id, name } });
            trigger.current?.focus();
          }}
        />
      )}
    </div>
  );
}

function TrackWindow({
  title,
  overview,
  membership,
  address,
  comparison,
  returnTo,
  source,
  retire,
  onPick,
}: PressingProps & { source: string; onPick: (id: string, name: string) => void }) {
  const { locale, reader, realm } = overview;
  const o = { locale: locale as never };
  const [history, setHistory] = useState<MusicReleaseAddress[]>([address]);
  const current = history.at(-1)!;
  const intro = useRef<HTMLParagraphElement>(null);
  const retry = useRef<HTMLButtonElement>(null);
  const keyboard = useRef(false);
  const read = useQuery({
    queryKey: ['pressing-tracks', source, current],
    queryFn: ({ signal }) => loadMusicRelease({ data: current, signal }),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    throwOnError: false,
  });
  const result = read.data;
  const page = result?.ok ? result : undefined;
  const invalid = page
    ? !currentPressing(page, current, membership, overview.subject, reader.spoilerLevel)
    : result?.ok === false && result.reason !== 'unavailable';
  useLayoutEffect(() => {
    if (invalid) retire();
  }, [invalid, retire]);
  useLayoutEffect(() => {
    if (!keyboard.current || read.isFetching || read.isPending) return;
    keyboard.current = false;
    if (document.activeElement === document.body) (retry.current ?? intro.current)?.focus();
  }, [read.isFetching, read.isPending, current]);
  if (invalid) return null;
  if (read.isFetching || read.isPending) return <p role="status">{m.subject_relation_loading({}, o)}</p>;
  if (!page || read.isError)
    return (
      <div className="flex flex-wrap items-center gap-2">
        <p role="alert" className="text-sm">
          {m.music_release_unavailable({}, o)}
        </p>
        <Button
          ref={retry}
          type="button"
          variant="outline"
          className="ui-control"
          onClick={(event) => {
            keyboard.current = event.detail === 0;
            void read.refetch();
          }}
        >
          {m.catalogue_create_retry({}, o)}
        </Button>
      </div>
    );

  const recording = comparison?.recording;
  const choices = page.rows.flatMap((row) => {
    const target = row.summary;
    if (
      !target ||
      !row.statement ||
      spoilerLevel(row.statement) > reader.spoilerLevel ||
      target.type !== 'schema:MusicRecording' ||
      !target.label?.value.trim() ||
      (recording && recording.id !== target.id)
    )
      return [];
    const name = target.label.value;
    const identity = musicListingIdentity(row, page, locale);
    const href = musicReleaseReturnHref({
      address: page.address,
      locale,
      ...(realm ? { realm } : {}),
      label: page.identity.label.text,
      revision: page.public.subject.revision,
      digest: page.digest,
      focus: { holder: row.holder, statementId: row.statementId },
    });
    return [
      <li key={row.statementId} className="min-w-0">
        {recording ? (
          <a
            href={withSubjectVisitReturn(href, returnTo, locale)}
            aria-description={title}
            className="ui-touch-target inline-flex items-center font-medium text-destination underline-offset-4 hover:underline"
          >
            {identity}
          </a>
        ) : (
          <Button
            type="button"
            variant="ghost"
            className="ui-control h-auto w-full flex-wrap justify-between gap-x-3 px-1 text-start whitespace-normal"
            onClick={() => onPick(target.id, name)}
          >
            <bdi lang={target.label.language}>{name}</bdi>
            <span className="text-muted-foreground">{identity}</span>
          </Button>
        )}
      </li>,
    ];
  });
  return (
    <div className="space-y-1 pt-1 text-sm">
      <div className={recording ? 'flex flex-wrap items-center gap-x-3' : 'space-y-1'}>
        <p ref={intro} tabIndex={-1} className="scroll-mt-32 font-semibold">
          {recording ? <bdi>{recording.name}</bdi> : m.music_pressing_pick({}, o)}
        </p>
        {choices.length ? (
          <ul className={recording ? 'flex flex-wrap gap-x-5' : 'divide-y divide-border'}>{choices}</ul>
        ) : (
          <p role="status" className="text-muted-foreground">
            {m.music_pressing_empty({}, o)}
          </p>
        )}
      </div>
      {recording && comparison.source === source && (
        <p className="text-muted-foreground">{m.music_pressing_slots({}, o)}</p>
      )}
      {!page.caughtUp && <p role="status">{m.work_parts_pending({}, o)}</p>}
      {(page.next || current.cursor) && (
        <div
          className="flex flex-wrap gap-2"
          onClickCapture={(event) => {
            keyboard.current = event.detail === 0;
          }}
        >
          {history.length > 1 && (
            <Button
              type="button"
              variant="outline"
              className="ui-control"
              onClick={() => setHistory(history.slice(0, -1))}
            >
              {m.album_tracks_previous({}, o)}
            </Button>
          )}
          {current.cursor && (
            <Button type="button" variant="ghost" className="ui-control" onClick={() => setHistory([address])}>
              {m.work_parts_restart({}, o)}
            </Button>
          )}
          {page.next && (
            <Button
              type="button"
              variant="outline"
              className="ui-control"
              onClick={() =>
                setHistory([...history.slice(-musicReleasePreviousLimit), { ...address, cursor: page.next! }])
              }
            >
              {m.work_parts_more({}, o)}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
