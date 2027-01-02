import { unpackGameClip, type GameClipNotes } from '@rezics/launcher-contract';
import { videoLanguageKey, type VideoPlan, type VideoSubmission } from '@rezics/definitions/video';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import type { VideoChoices, VideoInspection } from '../../video/producer';
import { chaptersFrom, elapsed, language, languagesCover, size } from './format';
import { useStudio, type Command } from './session';

export type Prepared = { file: File; choices: VideoChoices; plan: VideoPlan };
type Caption = NonNullable<VideoChoices['captions']>[number] & { file: File };

export function Tracks({ plan, showDuration = true }: { plan: VideoPlan; showDuration?: boolean }) {
  const { copy } = useStudio();
  const names = {
    video: copy.video,
    audio: copy.audio,
    muxed: copy.video + ' + ' + copy.audio,
    subtitle: copy.subtitles,
    poster: copy.posterName,
    preview: copy.previewName,
    master: copy.master,
  };
  return (
    <div className="video-group">
      {showDuration && (
        <p className="video-row">
          <strong>{copy.duration}</strong>
          <time>{elapsed(plan.durationMs)}</time>
        </p>
      )}
      <ul className="divide-y border-y">
        {plan.tracks.map((track) => (
          <li key={track.id} className="video-row py-2">
            <span className="video-muted">#{track.id}</span>
            <strong>{track.captions ? copy.captions : names[track.kind]}</strong>
            {track.width && track.height && (
              <span>
                {track.width} × {track.height}
              </span>
            )}
            {track.language && <bdi>{track.language}</bdi>}
            {track.label && track.label !== track.language && <bdi>{track.label}</bdi>}
          </li>
        ))}
      </ul>
      {plan.chapters?.length ? (
        <section className="video-group">
          <h3>
            {copy.chapters} <span className="video-muted font-normal">{plan.chapters.length}</span>
          </h3>
          <ol className="max-h-64 space-y-1 overflow-y-auto" aria-label={copy.chapters}>
            {plan.chapters.map((chapter) => (
              <li key={chapter.startMs} className="video-row">
                <time>{elapsed(chapter.startMs)}</time>
                <bdi>{chapter.title}</bdi>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </div>
  );
}

function LocalClip({
  file,
  notes,
  disabled,
  choose,
}: {
  file: File;
  notes: GameClipNotes;
  disabled: boolean;
  choose: () => void;
}) {
  const { copy } = useStudio();
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return (
    <details className="video-group">
      <summary>
        {notes.spoiler ? copy.clipSpoiler + ' · ' : ''}
        {copy.clipPreview}
      </summary>
      <div className="video-group wrap-anywhere">
        <strong>
          <bdi>{notes.game}</bdi> · <bdi>{notes.version}</bdi>
        </strong>
        {notes.subjectId && (
          <p>
            {copy.subject} · <bdi>{notes.subjectId}</bdi>
          </p>
        )}
        {notes.packageId && (
          <p>
            {copy.package} · <bdi>{notes.packageId}</bdi> · {copy.clipRelease} · <bdi>{notes.releaseId}</bdi>
          </p>
        )}
        {notes.guideStep && <bdi>{notes.guideStep}</bdi>}
        <video
          aria-label={copy.clipPreview}
          className="max-h-80 w-full rounded-md bg-black"
          src={src}
          controls
          muted
          playsInline
        />
        <Button type="button" className="ui-control w-fit" disabled={disabled} onClick={choose}>
          {copy.clipUse}
        </Button>
      </div>
    </details>
  );
}

export function Source({
  record,
  command,
  start,
}: {
  record: VideoSubmission;
  command: Command;
  start: (session: VideoSubmission, prepared: Prepared) => void;
}) {
  const { copy, producer, current, dirty, locale } = useStudio();
  const [file, setFile] = useState<File>();
  const [notes, setNotes] = useState<GameClipNotes>();
  const [chosen, choose] = useState(false);
  const [chapterText, editChapters] = useState('');
  const chapterField = useRef<HTMLTextAreaElement>(null);
  const cue = notes
    ? [notes.spoiler ? copy.clipSpoiler : '', notes.game, notes.version, notes.guideStep].filter(Boolean).join(' · ')
    : '';
  const [inspection, inspected] = useState<VideoInspection>();
  const [captions, setCaptions] = useState<Caption[]>([]);
  const [audio, selectAudio] = useState<number[]>([]);
  const [prepared, prepare] = useState<Prepared>();
  const [problem, fail] = useState<string>();
  const [busy, checking] = useState(false);
  const [notices, notice] = useState<string>();
  const request = useRef<AbortController | null>(null);
  const result = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (prepared || problem) result.current?.focus();
  }, [prepared, problem]);

  async function inspect(next?: File) {
    request.current?.abort();
    setFile(undefined);
    setNotes(undefined);
    editChapters('');
    choose(false);
    inspected(undefined);
    fail(undefined);
    prepare(undefined);
    setCaptions([]);
    checking(!!next);
    dirty.current = !!next;
    if (!next) return;
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    try {
      let video = next;
      if (/\.rezclip$/iu.test(next.name)) {
        const bundle = await unpackGameClip(next).catch(() => null);
        if (signal.aborted || !current()) return;
        if (!bundle) return fail(copy.unsupported);
        video = new File([bundle.video], 'clip.webm', { type: 'video/webm' });
        setNotes(bundle.metadata);
      }
      setFile(video);
      const api = await producer();
      if (signal.aborted || !current()) return;
      notice(api.videoProducerNoticesUrl);
      const info = await api.inspectVideo(video, signal);
      if (signal.aborted || !current()) return;
      if (video !== next && (info.audio.length || info.durationMs > 15_001 || info.codec !== 'vp8'))
        return fail(copy.unsupported);
      editChapters(info.chapters?.map((c) => elapsed(c.startMs) + ' ' + c.title).join('\n') ?? '');
      inspected(info);
      selectAudio(info.audio.filter((a) => a.supported).map((a) => a.id));
    } catch (error) {
      if (!signal.aborted && current()) fail(error instanceof Error ? error.message : copy.unsupported);
    } finally {
      if (!signal.aborted) checking(false);
    }
  }

  async function trial(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || !inspection || (notes && !chosen) || busy || !current()) return;
    const data = new FormData(event.currentTarget);
    const heights = data.getAll('quality').map(Number);
    const poster = data.get('poster');
    const manual = String(data.get('chapters') ?? '').trim();
    const chapters = manual ? chaptersFrom(manual, inspection.durationMs) : undefined;
    if (!heights.length || (manual && !chapters)) return fail(copy.invalid);
    const selected: NonNullable<VideoChoices['captions']> = [];
    for (const item of captions) {
      const language = videoLanguageKey(item.language);
      if (!language) return fail(copy.invalid);
      selected.push({ ...item, language });
    }
    const choices: VideoChoices = {
      heights,
      audioIds: audio,
      previews: data.has('previews'),
      captions: selected,
      ...(poster ? { posterMs: Math.round(Number(poster) * 1000) } : {}),
      retainSource: record.rights.retainMaster,
    };
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    checking(true);
    fail(undefined);
    try {
      const api = await producer();
      if (signal.aborted || !current()) return;
      const plan = await api.planVideo(file, choices, signal);
      if (signal.aborted || !current()) return;
      if (!languagesCover(record.rights.languages, plan.tracks)) return fail(copy.outside);
      const output = { ...plan };
      if (chapters) output.chapters = chapters;
      else if (inspection.chapters?.length) delete output.chapters;
      prepare({ file, choices, plan: output });
    } catch (error) {
      if (!signal.aborted && current()) fail(error instanceof Error ? error.message : copy.unsupported);
    } finally {
      if (!signal.aborted) checking(false);
    }
  }

  function update(index: number, patch: Partial<Caption>) {
    setCaptions((items) => items.map((item, i) => (index === i ? { ...item, ...patch } : item)));
    prepare(undefined);
  }

  return (
    <section className="video-stack">
      <label>
        {copy.choose}
        <Input
          type="file"
          accept="video/*,.rezclip"
          disabled={command.locked}
          onChange={(e) => void inspect(e.target.files?.[0])}
        />
      </label>
      <p className="video-muted">
        {copy.local} {copy.clip}{' '}
        {notices && (
          <a href={notices} target="_blank" rel="noreferrer" className="underline">
            Mediabunny · FFmpeg
          </a>
        )}
      </p>
      {busy && <p role="status">{copy.opening}</p>}
      {inspection && file && notes && !chosen && (
        <LocalClip file={file} notes={notes} disabled={busy || command.locked} choose={() => choose(true)} />
      )}
      {inspection && file && (!notes || chosen) && (
        <form key={file.name + file.lastModified} onSubmit={trial} onChange={() => prepare(undefined)}>
          <fieldset className="video-stack" disabled={busy || command.locked}>
            <div className="video-row">
              <bdi className="font-semibold">{file.name}</bdi>
              <span>{size(file.size, locale)}</span>
              <span>
                {inspection.width} × {inspection.height} · {inspection.codec} · {inspection.rotation}°
              </span>
              <time>{elapsed(inspection.durationMs)}</time>
            </div>
            <p className="video-muted">{inspection.videoCopy ? copy.copies : copy.encode}</p>
            {inspection.warnings.length || inspection.dropped.length ? (
              <div className="video-warning">
                <h3>{copy.warnings}</h3>
                <ul lang="en">
                  {[...inspection.dropped, ...inspection.warnings].map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            <div className="video-columns">
              <fieldset>
                <legend>{copy.quality}</legend>
                {inspection.heights.map((height) => (
                  <label className="video-option" key={height}>
                    <input name="quality" type="checkbox" value={height} defaultChecked />
                    {height}p
                  </label>
                ))}
              </fieldset>
              <fieldset>
                <legend>{copy.audio}</legend>
                {inspection.audio.map((a) => (
                  <label key={a.id} className="video-option">
                    <input
                      type="checkbox"
                      disabled={!a.supported}
                      checked={audio.includes(a.id)}
                      onChange={(e) =>
                        selectAudio(e.target.checked ? [...audio, a.id] : audio.filter((i) => i !== a.id))
                      }
                    />
                    <bdi>
                      #{a.id} · {a.name && a.name !== a.language ? a.name + ' · ' : ''}
                      {a.language} · {a.codec} · {a.supported ? (a.copy ? copy.copies : copy.encode) : copy.unsupported}
                    </bdi>
                  </label>
                ))}
                {!audio.length && <p className="video-warning">{copy.silent}</p>}
              </fieldset>
            </div>
            <label>
              {copy.subtitles} · WebVTT
              <Input
                type="file"
                accept=".vtt,text/vtt"
                multiple
                disabled={captions.length >= 64}
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  e.target.value = '';
                  if (!files.length) return;
                  if (files.length + captions.length > 64) return fail(copy.invalid);
                  setCaptions([
                    ...captions,
                    ...files.map((file) => ({ file, language: '', kind: 'subtitles' as const })),
                  ]);
                }}
              />
            </label>
            {captions.map((c, i) => (
              <div className="video-caption" key={i}>
                <bdi>{c.file.name}</bdi>
                <label>
                  {copy.language}
                  <Input
                    value={c.language}
                    onChange={(e) => update(i, { language: e.target.value })}
                    required
                    pattern={language}
                    maxLength={35}
                    placeholder="en"
                  />
                </label>
                <ChoiceField
                  label={copy.track}
                  value={c.kind}
                  items={[
                    { value: 'subtitles', label: copy.subtitles },
                    { value: 'captions', label: copy.captions },
                  ]}
                  onValueChange={(kind: Caption['kind']) => update(i, { kind })}
                />
                <Button
                  variant="ghost"
                  type="button"
                  onClick={() => {
                    setCaptions(captions.filter((_, j) => i !== j));
                    prepare(undefined);
                  }}
                >
                  {copy.remove}
                </Button>
              </div>
            ))}
            <div className="video-columns">
              <label>
                {copy.poster}
                <Input name="poster" type="number" min={0} max={(inspection.durationMs - 1) / 1000} step="0.001" />
              </label>
              <label className="video-option">
                <input name="previews" type="checkbox" defaultChecked />
                {copy.previews}
              </label>
            </div>
            <label>
              {copy.chapters}
              <Textarea
                name="chapters"
                maxLength={23040}
                placeholder={'00:00 ' + copy.privateTitle}
                ref={chapterField}
                value={chapterText}
                onChange={(event) => editChapters(event.target.value)}
              />
            </label>
            {notes && !chapterText.trim() && (
              <div className="video-group wrap-anywhere">
                <bdi>{cue}</bdi>
                {cue.length <= 160 && (
                  <Button
                    className="ui-control w-fit"
                    variant="outline"
                    type="button"
                    onClick={() => {
                      editChapters('00:00 ' + cue);
                      prepare(undefined);
                      chapterField.current?.focus();
                    }}
                  >
                    {copy.clipCue}
                  </Button>
                )}
              </div>
            )}
            {!record.rights.retainMaster && <p className="video-muted">{copy.localSource}</p>}
            {!prepared && (
              <Button className="ui-control w-fit" type="submit">
                {copy.inspect}
              </Button>
            )}
          </fieldset>
        </form>
      )}
      <div className="video-group empty:hidden" tabIndex={-1} ref={result}>
        {problem && (
          <p role="alert">
            {problem === copy.invalid || problem === copy.outside ? (
              problem
            ) : (
              <>
                {copy.unsupported} <bdi lang="en">{problem}</bdi>
              </>
            )}
          </p>
        )}
        {prepared && (
          <>
            <h3>{copy.package}</h3>
            <Tracks plan={prepared.plan} />
            <Button
              type="button"
              className="ui-control w-fit"
              disabled={command.locked}
              onClick={() => start(record, prepared)}
            >
              {copy.transfer}
            </Button>
          </>
        )}
      </div>
    </section>
  );
}
