import {
  MUSIC_LICENSES,
  MUSIC_MAX_BYTES,
  MUSIC_PAGE_SIZE,
  MUSIC_CHUNK_BYTES,
  type MusicSubmission,
} from '@rezics/operations/music';
import { literalSubjectPlan } from '@rezics/operations/subject-choice';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { subjectViewHref } from '../subject/subject-href';
import { License, PlaybackFields, Tags } from './fields';
import { CatalogueLink } from './release';
import { transfer, type Batch, type Draft, type CreateEntry, type Transfer } from './submission';
import type { MusicAccess } from './transport';

export const acceptAudio = '.mp3,.wav,audio/wav,audio/mpeg';
const id = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
function valid(d: Draft, existing: boolean) {
  if (!d.title.trim() || d.title.length > 160) return false;
  if (existing) return id.test(d.recordingId) && id.test(d.versionId);
  if (!d.loop || (!d.start && !d.end)) return true;
  return (
    !!d.start &&
    !!d.end &&
    Number.isSafeInteger(+d.start) &&
    Number.isSafeInteger(+d.end) &&
    +d.start >= 0 &&
    +d.end > +d.start
  );
}

export function Status({ item }: { item: MusicSubmission }) {
  const labels = {
    uploading: m.library_anilist_uploading(),
    pending: m.economy_pending(),
    published: m.knowledge_published(),
    rejected: m.relation_rejected(),
    withdrawn: m.creator_editions_withdrawn(),
  };
  return (
    <span className="text-sm font-medium">
      {labels[item.state]}
      {item.state === 'uploading' &&
        ' ' + Math.min(100, Math.floor((item.nextIndex * MUSIC_CHUNK_BYTES * 100) / item.byteCount)) + '%'}
    </span>
  );
}

export function Introduction({ id, title }: { id: string; title: string }) {
  return (
    <a
      className="text-sm font-medium underline"
      href={subjectViewHref({ id, label: title }, getLocale(), 'edit', '?property=rezics%3AaboutPost')}
    >
      {m.open_music_about()}
    </a>
  );
}

function DraftRow({
  draft,
  change,
  existing,
}: {
  draft: Draft;
  change: (input: Partial<Draft>) => void;
  existing: boolean;
}) {
  const plan = { ...literalSubjectPlan(''), loop: draft.loop, minBpm: draft.bpm };
  return (
    <div className="grid min-w-0 gap-3 border-t py-4">
      <p className="text-sm text-muted-foreground wrap-anywhere">
        {draft.file.name} · {(draft.file.size / 1048576).toFixed(2)} MiB
      </p>
      <label className="grid gap-1 text-sm font-medium">
        {m.collection_review_title()}
        <Input value={draft.title} maxLength={160} required onChange={(e) => change({ title: e.target.value })} />
      </label>
      {existing ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm font-medium">
            {m.discovery_work_context_kind_recording()} ID
            <Input
              required
              value={draft.recordingId}
              pattern={id.source}
              onChange={(e) => change({ recordingId: e.target.value.trim() })}
            />
          </label>
          <label className="grid gap-1 text-sm font-medium">
            {m.rw_catalogue_asset_version()} ID
            <Input
              required
              value={draft.versionId}
              pattern={id.source}
              onChange={(e) => change({ versionId: e.target.value.trim() })}
            />
          </label>
        </div>
      ) : (
        <>
          <label className="grid gap-1 text-sm font-medium">
            {m.collection_review_description()}
            <Input
              maxLength={240}
              value={draft.description}
              placeholder={m.open_music_example()}
              onChange={(e) => change({ description: e.target.value })}
            />
          </label>
          <Tags title={m.notes_workspace_tags()} codes={draft.tags} strict change={(tags) => change({ tags })} />
          <PlaybackFields
            plan={plan}
            upload
            patch={(patch) => {
              if ('minBpm' in patch) change({ bpm: patch.minBpm });
              if ('loop' in patch) change({ loop: patch.loop });
            }}
          />
          {draft.loop && (
            <div className="grid grid-cols-2 gap-3">
              {(['start', 'end'] as const).map((field) => (
                <label className="grid gap-1 text-sm font-medium" key={field}>
                  {field === 'start' ? m.open_music_start() : m.open_music_end()}
                  <Input
                    type="number"
                    min={field === 'start' ? 0 : 1}
                    step="1"
                    required={!!(draft.start || draft.end)}
                    value={draft[field]}
                    onChange={(e) => change({ [field]: e.target.value })}
                  />
                </label>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function Upload({
  access,
  create,
  canCreate,
  done,
}: {
  access: MusicAccess;
  create: CreateEntry;
  canCreate: boolean;
  done: () => void;
}) {
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [existing, setExisting] = useState(!canCreate);
  const [license, setLicense] = useState<Batch['license'] | null>(null);
  const [attribution, setAttribution] = useState('');
  const [source, setSource] = useState('');
  const [evidence, setEvidence] = useState('');
  const [rights, setRights] = useState(false);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [jobs, setJobs] = useState<Transfer[]>();
  const [batch, setBatch] = useState<Batch>();
  const task = useRef<AbortController | null>(null);
  const [reset, setReset] = useState(false);
  useLayoutEffect(() => () => task.current?.abort(), []);
  const validBatch =
    license && attribution.trim() && source.trim() && rights && drafts.every((d) => valid(d, existing));
  function select(files: File[]) {
    const invalid =
      files.length > MUSIC_PAGE_SIZE ||
      files.some((f) => !f.size || f.size > MUSIC_MAX_BYTES || !/\.(wav|mp3)$/i.test(f.name));
    setError(invalid);
    setRights(false);
    setDrafts(
      invalid
        ? []
        : files.map((file) => ({
            file,
            title: file.name.replace(/\.[^.]+$/, '').slice(0, 160),
            recordingId: '',
            versionId: '',
            description: '',
            tags: [],
            loop: null,
            bpm: null,
            start: '',
            end: '',
          })),
    );
  }
  async function run() {
    if (task.current || !license || !validBatch) return;
    const current = batch ?? {
      locale: getLocale(),
      license,
      attribution: attribution.trim(),
      source: source.trim(),
      evidence: evidence.trim(),
    };
    let pending =
      jobs ??
      drafts.map(
        (draft) =>
          ({
            draft: existing ? draft : { ...draft, recordingId: '', versionId: '' },
            key: crypto.randomUUID(),
            keys: { recording: crypto.randomUUID(), asset: crypto.randomUUID(), version: crypto.randomUUID() },
          }) as Transfer,
      );
    setJobs(pending);
    setBatch(current);
    const controller = new AbortController();
    task.current = controller;
    setBusy(true);
    setError(false);
    try {
      for (const job of pending) {
        controller.signal.throwIfAborted();
        if (job.row && job.row.state !== 'uploading') continue;
        await transfer(access.music, create, job, current, controller.signal, (change) => {
          pending = pending.map((v) => (v.key === change.key ? change : v));
          setJobs(pending);
        });
      }
      done();
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      setBusy(false);
      task.current = null;
    }
  }
  if (jobs)
    return (
      <section className="space-y-4">
        <ol className="divide-y border-y">
          {jobs.map((job) => (
            <li key={job.key} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
              <bdi className="font-medium">{job.draft.title}</bdi>
              {job.row ? <Status item={job.row} /> : <span>{m.creator_editions_draft()}</span>}
              {job.recordingId && (
                <CatalogueLink
                  id={job.recordingId}
                  title={job.draft.title}
                  label={m.discovery_work_context_kind_recording()}
                />
              )}
              {job.assetId && <CatalogueLink id={job.assetId} title={job.draft.title} label={job.assetId} />}
              {job.versionId && (
                <>
                  <CatalogueLink id={job.versionId} title={job.draft.title} label={job.versionId} />
                  <Introduction id={job.versionId} title={job.draft.title} />
                </>
              )}
            </li>
          ))}
        </ol>
        {error && <p role="alert">{m.open_music_failed()}</p>}
        <div className="flex flex-wrap gap-2">
          {busy ? (
            <Button variant="outline" onClick={() => task.current?.abort()}>
              {m.feeds_sparseissue_stop()}
            </Button>
          ) : (
            <>
              {jobs.some((job) => !job.row || job.row.state === 'uploading') && (
                <Button onClick={() => void run()}>{m.guide_retry()}</Button>
              )}
              {reset ? (
                <div className="space-y-2">
                  <p>{m.open_music_startover()}</p>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setBatch(undefined);
                      setJobs(undefined);
                      setReset(false);
                      select([]);
                    }}
                  >
                    {m.contribution_confirm()}
                  </Button>
                  <Button variant="ghost" onClick={() => setReset(false)}>
                    {m.action_cancel()}
                  </Button>
                </div>
              ) : (
                <Button variant="outline" onClick={() => setReset(true)}>
                  {m.collection_discovery_restart()}
                </Button>
              )}
            </>
          )}
        </div>
      </section>
    );
  return (
    <form
      className="grid min-w-0 gap-4 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        void run();
      }}
    >
      <label className="grid min-w-0 gap-2 font-medium">
        {m.open_music_files()}
        <Input
          type="file"
          multiple
          required
          accept={acceptAudio}
          onChange={(e) => select(Array.from(e.target.files ?? []))}
        />
      </label>
      {error && <p role="alert">{m.open_music_files()}</p>}
      {drafts.length > 0 && (
        <>
          {canCreate && (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={existing}
                onChange={(e) => {
                  setExisting(e.target.checked);
                  setRights(false);
                }}
              />
              {m.open_music_existing()}
            </label>
          )}
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            <label className="grid gap-1 font-medium">
              {m.open_music_credit()}
              <Input required maxLength={512} value={attribution} onChange={(e) => setAttribution(e.target.value)} />
            </label>
            <License
              value={license}
              change={(value) => {
                setLicense(value);
                setRights(false);
              }}
              required
            />
            <label className="grid gap-1 font-medium">
              {m.open_music_provenance()}
              <Input required maxLength={512} value={source} onChange={(e) => setSource(e.target.value)} />
            </label>
            {!existing && (
              <label className="grid gap-1 font-medium">
                {m.open_music_evidence()}
                <Input
                  type="url"
                  required
                  pattern="https://.+"
                  maxLength={2048}
                  value={evidence}
                  onChange={(e) => setEvidence(e.target.value)}
                />
              </label>
            )}
          </div>
          <div className="min-w-0">
            {drafts.map((draft, i) => (
              <DraftRow
                key={i}
                draft={draft}
                existing={existing}
                change={(patch) => setDrafts((rows) => rows.map((d, j) => (i === j ? { ...d, ...patch } : d)))}
              />
            ))}
          </div>
          {!existing && <p>{m.open_music_effect()}</p>}
          {license && (
            <a target="_blank" rel="noreferrer" className="underline" href={MUSIC_LICENSES[license]}>
              {license} ↗
            </a>
          )}
          <label className="flex items-start gap-2">
            <input
              className="mt-1"
              type="checkbox"
              required
              checked={rights}
              onChange={(e) => setRights(e.target.checked)}
            />
            {m.open_music_rights()}
          </label>
          <Button type="submit" className="justify-self-start" disabled={!validBatch}>
            {m.open_music_submit()} · {drafts.length}
          </Button>
        </>
      )}
    </form>
  );
}
