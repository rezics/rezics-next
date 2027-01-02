import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition/display';
import type { RealmPickerSource } from '../../../community/realm-picker';
import type { VideoServices } from '../../../studio/video/session';
import type {
  VideoClient,
  VideoDraft,
  VideoPart,
  VideoPublication,
  VideoQueue,
  VideoSubmission,
  VideoWorkPolicy,
  VideoSource,
  VideoWatchSource,
} from '@rezics/definitions/video';

export const videoId = (i: number) => '0192f3a0-6c1e-7b2a-9d4e-' + String(i).padStart(12, '0');
const work = {
  id: videoId(55),
  title: 'Harbour Lights',
  types: ['rezics:VideoWork'],
  type: 'rezics:VideoWork',
  typeLabel: 'Video',
  cover: null,
  year: 2026,
};
const external = { ...work, id: videoId(57), title: 'Offshore Wind' };
export const lastSubmission = { ...work, id: videoId(58), title: 'The last ferry' };
const trailer = { ...work, id: videoId(4), title: 'Observatory Signal · A light above the sea' };
const game = {
  ...work,
  id: videoId(1),
  title: 'Observatory Signal',
  type: 'schema:VideoGame',
  types: ['schema:VideoGame'],
  typeLabel: 'Game',
};
export const galleryVisit = { subjectId: trailer.id, galleryId: game.id, statementId: videoId(9) };
const works = [work, external, lastSubmission, trailer, game];
async function lookup(text: string, _signal: AbortSignal, type?: string | readonly string[]) {
  return works.filter(
    (item) =>
      (!type || (typeof type === 'string' ? type === item.type : type.includes(item.type))) &&
      (item.title.toLowerCase().includes(text.toLowerCase()) || text.includes(item.id)),
  );
}
export const searchWorks = Object.assign(lookup, {
  page: async (text: string, signal: AbortSignal, _cursor?: string, type?: string | readonly string[]) => ({
    items: await lookup(text, signal, type),
    next: null,
  }),
  canSearchAll: () => true,
});
const festival = { realmId: videoId(99), title: 'Harbour Festival', address: 'festival' };
const cinema = { realmId: videoId(98), title: 'Harbour Cinema', address: 'cinema' };
const choices = [festival, cinema];
export const realms: RealmPickerSource = {
  page: async () => ({ realms: choices, next: null }),
  find: async (_viewer, query) =>
    choices.find((item) => item.realmId === query.realmId || item.address === query.address) ?? null,
};
export const releaseRealm: VideoServices['releaseRealm'] = async (realmId, viewer) => {
  const choice = choices.find((item) => item.realmId === realmId);
  if (!choice) throw new Error('Missing Realm');
  return { ...choice, viewer, visibility: 'public', contextId: choice === cinema ? videoId(96) : PAGE_GLOBAL_CONTEXT };
};

export const festivalCut = 'cbbe10a1-6834-466b-8d73-fded97232fcb';
const title = 'Harbour Lights — Launch trailer';
const now = '2026-12-21T19:36:00Z';

function fixture(n: number): VideoSubmission {
  return {
    id: videoId(n),
    packageRevisionId: videoId(n),
    timelineId: videoId(42),
    subjectId: videoId(55),
    title: n < 3 ? title : ['A walk along the quay', 'The beacon keeper', 'Winter crossings'][n % 3]!,
    revision: 7,
    state: 'ready',
    review: 'pending',
    context: PAGE_GLOBAL_CONTEXT,
    createdAt: now,
    updatedAt: now,
    reservedParts: 36,
    confirmedParts: 36,
    confirmedBytes: 18322012,
    verifiedParts: 36,
    workRevision: 0,
    workSuspended: false,
    suspended: false,
    publications: [],
    digest: '9ca4e260'.repeat(7) + String(n).padStart(8, '0'),
    actions: ['review', 'preview'],
    rights: {
      evidence: 'Studio Aurora, trailer licence HL-36. Streaming on the work page and in the game gallery.',
      credit: '© Studio Aurora · Sound by Tide Pool',
      languages: ['en', 'fr'],
      territories: ['FR', 'CA'],
      allowEmbed: true,
      retainMaster: false,
    },
    plan: {
      durationMs: 63000,
      tracks: [
        { id: 1, kind: 'video', width: 1920, height: 1080 },
        { id: 2, kind: 'audio', language: 'en' },
        { id: 3, kind: 'subtitle', language: 'fr', captions: true },
        { id: 4, kind: 'poster', width: 640, height: 360 },
      ],
      chapters: [
        { title: 'Arrival', startMs: 0 },
        { title: 'The first horn', startMs: 42000 },
      ],
    },
  };
}

const unavailable = async (): Promise<never> => {
  throw Object.assign(new Error('Unavailable in this example'), { status: 503 });
};

/** Work policy persists independently of this visit’s example submissions. */
export function videoExample({
  interrupt,
  moderatorOnly,
  savedWithoutRecord,
  contributor,
  localClip,
}: {
  interrupt: boolean;
  moderatorOnly: boolean;
  savedWithoutRecord: boolean;
  contributor?: boolean;
  localClip?: boolean;
}): VideoClient {
  let freshCut = 340;
  function submissionReply(record: VideoSubmission) {
    if (savedWithoutRecord)
      throw Object.assign(new Error('Readback unavailable'), { status: 503, effectStatus: 'applied' });
    return record;
  }
  const items = Array.from({ length: 14 }, (_, i) => fixture(i + 1));
  const gallery = { subjectId: game.id, statementId: galleryVisit.statementId };
  for (const item of items.slice(7, 10)) {
    item.galleryStorage = gallery;
    item.subjectId = trailer.id;
    item.title = trailer.title;
    item.timelineId = videoId(303);
  }
  items[7]!.expiresAt = items[9]!.expiresAt = '2027-01-07T19:36:00Z';
  items[8]!.review = 'approved';
  items[8]!.actions = ['publish', 'moderate'];
  items[9]!.review = 'rejected';
  items[9]!.reason = 'The trailer credit is missing.';
  items[9]!.actions = ['appeal', 'trash'];
  const first = items[0]!;
  first.review = 'approved';
  first.actions = ['publish', 'withdraw', 'moderate'];
  first.publications = [
    {
      id: videoId(75),
      revision: 2,
      subjectId: first.subjectId!,
      timelineId: first.timelineId,
      packageRevisionId: first.id,
      state: 'active',
      context: first.context,
      audience: 'public',
      featured: true,
      startsAt: now,
    },
  ];
  const verifying = items[11]!;
  verifying.state = 'verifying';
  verifying.actions = [];
  verifying.verifiedParts = 0;
  let checks = 0;
  const second = items[1]!;
  second.review = 'approved';
  second.actions = ['publish'];
  const scoped = items[5]!;
  scoped.context = videoId(96);
  scoped.review = 'approved';
  scoped.actions = ['publish'];
  const retained = items[6]!;
  retained.state = 'draft';
  retained.actions = ['edit', 'cancel'];
  retained.rights.retainMaster = true;
  retained.reservedParts = retained.confirmedParts = retained.confirmedBytes = retained.verifiedParts = 0;
  delete retained.plan;
  delete retained.digest;
  if (localClip) {
    retained.actions = ['start', 'edit', 'cancel'];
    retained.rights.retainMaster = false;
    retained.title = 'Harbor · Night crossings';
  }
  const transfer = items[3]!;
  const rejected = items[4]!;
  rejected.subjectId = lastSubmission.id;
  rejected.title = lastSubmission.title;
  rejected.review = 'rejected';
  rejected.reason = 'The soundtrack licence needs confirmation.';
  rejected.actions = ['appeal', 'trash'];
  transfer.state = 'uploading';
  transfer.confirmedParts = 22;
  transfer.verifiedParts = 0;
  transfer.actions = ['upload', 'seal', 'cancel'];
  delete transfer.digest;
  const inventory = new Map<string, (VideoPart & { confirmed: boolean })[]>();
  inventory.set(
    transfer.id,
    Array.from({ length: 36 }, (_, i) => ({
      trackId: 1,
      index: i,
      confirmed: i < 22,
      sha256: 'a'.repeat(64),
      byteCount: 512000,
    })),
  );
  const drafts = new Map((moderatorOnly ? [] : items).map((item) => [item.id, item]));
  function get(id: string) {
    const value = drafts.get(id);
    if (!value) throw Object.assign(new Error('Absent'), { status: 404 });
    return value;
  }
  const policies = new Map<string, VideoWorkPolicy>(
    works.map(({ id }) => [id, { subjectId: id, workRevision: 0, workSuspended: false }]),
  );
  function policy(subjectId: string) {
    const value = policies.get(subjectId);
    if (!value) throw Object.assign(new Error('Absent work'), { status: 404 });
    return value;
  }
  function present(value: VideoSubmission): VideoSubmission {
    const { workRevision, workSuspended } = value.subjectId
      ? policy(value.subjectId)
      : { workRevision: 0, workSuspended: false };
    const actions =
      workSuspended || value.suspended
        ? value.actions.filter((action) => !['publish', 'review', 'preview', 'master'].includes(action))
        : value.actions;
    const next = { ...value, workRevision, workSuspended, actions };
    if (
      value.galleryStorage &&
      value.review === 'approved' &&
      !value.publications.some((item) => item.state === 'active' || item.state === 'scheduled')
    )
      next.actions = [...actions, 'retire'];
    return next;
  }
  function changed(): never {
    throw Object.assign(new Error('Changed video'), { status: 409 });
  }
  function ready({ id, revision, subjectId }: { id: string; revision: number; subjectId: string }) {
    const record = get(id);
    if (record.state !== 'ready' || record.revision !== revision || record.subjectId !== subjectId) changed();
    return record;
  }
  const update = (id: string, partial: Partial<VideoSubmission>) => {
    const value = get(id);
    const next = { ...value, ...partial, revision: value.revision + 1 };
    drafts.set(id, next);
    return present(next);
  };
  function checkOffer(draft: VideoDraft) {
    if (!draft.galleryStorage) return;
    if (
      draft.galleryStorage.subjectId !== game.id ||
      draft.galleryStorage.statementId !== gallery.statementId ||
      draft.subjectId !== trailer.id ||
      draft.context !== PAGE_GLOBAL_CONTEXT ||
      draft.rights.retainMaster ||
      !draft.rights.allowEmbed
    )
      changed();
  }
  const queues: VideoQueue[] = moderatorOnly ? ['managed'] : contributor ? ['mine'] : ['mine', 'review', 'managed'];
  const receipts = new Map<string, VideoSubmission>();
  const restrictions = new Map<string, VideoWorkPolicy>();
  return {
    capabilities: async () => ({
      accountId: videoId(56),
      actions: moderatorOnly ? ['moderate'] : contributor ? ['create', 'master'] : ['create', 'moderate'],
      queues,
    }),
    eligibility: async ({ subjectId, occurrence }) => {
      const full = occurrence.statementId === videoId(10);
      if (
        subjectId !== trailer.id ||
        occurrence.subjectId !== game.id ||
        (!full && occurrence.statementId !== gallery.statementId)
      )
        return { eligible: false };
      return {
        eligible: true,
        purpose: full ? 'gameplay' : 'trailer',
        limitBytes: 1_000_000_000,
        availableBytes: full ? 0 : 384_000_000,
        maxFileBytes: 256_000_000,
        availableFiles: full ? 0 : 2,
      };
    },
    policy: async ({ subjectId }) => policy(subjectId),
    restrict: async ({ subjectId, workRevision, suspended, reason }, options) => {
      const key = options?.idempotencyKey;
      if (key && restrictions.has(key)) return restrictions.get(key)!;
      const current = policy(subjectId);
      if (!reason.trim() || current.workRevision !== workRevision || current.workSuspended === suspended) changed();
      const value = { subjectId, workRevision: workRevision + 1, workSuspended: suspended };
      policies.set(subjectId, value);
      if (key) restrictions.set(key, value);
      if (interrupt) {
        interrupt = false;
        return unavailable();
      }
      return value;
    },
    list: async ({ queue, cursor, subjectId }) => {
      const rows = [...drafts.values()].filter(
        (item) =>
          (!subjectId || item.subjectId === subjectId) &&
          (queue !== 'review' || (item.review === 'pending' && item.state === 'ready')),
      );
      if (subjectId && queue === 'managed') {
        // The first page has no release eligible for replacement.
        if (!cursor) return { items: rows.filter((item) => item.id !== first.id).map(present), nextCursor: 'active' };
        return { items: rows.filter((item) => item.id === first.id).map(present), nextCursor: null };
      }
      const offset = Number(cursor ?? 0);
      return {
        items: rows.slice(offset, offset + 12).map(present),
        nextCursor: rows.length > offset + 12 ? String(offset + 12) : null,
      };
    },
    read: async ({ id }) => {
      if (id === verifying.id && ++checks === 2) {
        update(id, { state: 'ready', verifiedParts: verifying.confirmedParts, actions: ['review'] });
      }
      if (interrupt && (id === first.id || (savedWithoutRecord && id === videoId(3))) && get(id).revision > 7) {
        interrupt = false;
        return unavailable();
      }
      return present(get(id));
    },
    create: async (draft) => {
      checkOffer(draft);
      const id = videoId(101 + drafts.size);
      const value: VideoSubmission = {
        ...draft,
        id,
        packageRevisionId: id,
        timelineId: draft.timelineId ?? videoId(freshCut++),
        state: 'draft',
        review: 'pending',
        revision: 1,
        actions: ['start', 'edit', 'cancel'],
        createdAt: now,
        updatedAt: now,
        reservedParts: 0,
        confirmedParts: 0,
        verifiedParts: 0,
        confirmedBytes: 0,
        workRevision: 0,
        workSuspended: false,
        suspended: false,
        publications: [],
      };
      drafts.set(id, value);
      return present(value);
    },
    edit: async ({ id, draft }) => {
      checkOffer(draft);
      if (draft.rights.retainMaster && !contributor)
        throw Object.assign(new Error('Retention unavailable'), { status: 403 });
      const current = get(id);
      if (current.state !== 'draft' && !!draft.galleryStorage !== !!current.galleryStorage) changed();
      if (!draft.galleryStorage) delete current.galleryStorage;
      if (!draft.subjectId) delete current.subjectId;
      const changes: Partial<VideoSubmission> = { ...draft, timelineId: draft.timelineId ?? videoId(freshCut++) };
      if (get(id).state === 'draft') changes.actions = ['start', 'edit', 'cancel'];
      return update(id, changes);
    },
    retire: async (request) => {
      const record = ready(request);
      if (!present(record).actions.includes('retire') || record.digest !== request.digest || !request.reason.trim())
        changed();
      drafts.delete(record.id);
      inventory.delete(record.id);
      return { id: record.id, revision: record.revision + 1, state: 'retired' };
    },
    cancel: async ({ id, revision }) => {
      drafts.delete(id);
      return { id, revision: revision + 1, state: 'trashed' };
    },
    review: async ({ id, revision, digest, reason, decision }, options) => {
      const key = options?.idempotencyKey;
      if (key && receipts.has(key)) return receipts.get(key)!;
      if (get(id).revision !== revision || get(id).digest !== digest)
        throw Object.assign(new Error('Changed review'), { status: 409 });
      const record = update(id, {
        reason,
        review: decision,
        actions: decision === 'approved' ? ['publish'] : [],
        reviewedBy: videoId(56),
        reviewedAt: now,
      });
      if (key) receipts.set(key, record);
      if (interrupt && !savedWithoutRecord) {
        interrupt = false;
        return unavailable();
      }
      return submissionReply(record);
    },
    publish: async (request) => {
      const record = ready(request);
      if (record.digest !== request.digest || !present(record).actions.includes('publish')) changed();
      if (
        record.galleryStorage &&
        (request.context !== PAGE_GLOBAL_CONTEXT || request.audience !== 'public' || request.realmId)
      )
        changed();
      const release: VideoPublication = {
        id: videoId(270 + record.publications.length),
        revision: 1,
        subjectId: request.subjectId,
        context: request.context,
        packageRevisionId: record.id,
        timelineId: record.timelineId,
        audience: request.audience,
        featured: request.featured,
        startsAt: request.startsAt ?? now,
        state: request.startsAt ? 'scheduled' : 'active',
        ...(request.realmId ? { realmId: request.realmId } : {}),
        ...(request.endsAt ? { endsAt: request.endsAt } : {}),
      };
      if (request.replace) {
        const replaced = request.replace.id;
        for (const item of drafts.values())
          if (item.publications.some((p) => p.id === replaced))
            update(item.id, {
              publications: item.publications.map((p) =>
                p.id !== replaced
                  ? p
                  : request.startsAt && Date.parse(request.startsAt) > Date.parse(p.startsAt)
                    ? { ...p, endsAt: request.startsAt, revision: p.revision + 1 }
                    : { ...p, state: 'withdrawn', revision: p.revision + 1 },
              ),
            });
      }
      return update(record.id, {
        publications: [...record.publications, release],
        actions: ['publish', 'withdraw', 'moderate'],
      });
    },
    withdraw: async (request) => {
      const record = ready(request);
      const release = record.publications.find((item) => item.id === request.publicationId);
      if (!release || release.revision !== request.publicationRevision) changed();
      return update(record.id, {
        publications: record.publications.map((p) =>
          p === release ? { ...p, state: 'withdrawn', revision: p.revision + 1 } : p,
        ),
      });
    },
    moderate: async (request) => {
      const record = ready(request);
      if (record.suspended === request.suspended || !request.reason.trim()) changed();
      return update(record.id, {
        suspended: request.suspended,
        publications: record.publications.map((p) =>
          request.suspended && (p.state === 'active' || p.state === 'scheduled')
            ? { ...p, state: 'withdrawn', revision: p.revision + 1 }
            : p,
        ),
      });
    },
    appeal: async ({ id, reason }) => update(id, { appeal: reason, review: 'appealed', actions: ['review'] }),
    inventory: async ({ id, cursor }) => {
      const parts = inventory.get(id) ?? [];
      const offset = Number(cursor ?? 0);
      return {
        items: parts.slice(offset, offset + 128),
        nextCursor: parts.length > offset + 128 ? String(offset + 128) : null,
      };
    },
    start: async ({ id, revision, plan }) => {
      if (get(id).revision !== revision || get(id).state !== 'draft') changed();
      return submissionReply(update(id, { state: 'uploading', plan, actions: ['edit', 'upload', 'cancel'] }));
    },
    upload: async (id, part, _bytes, signal) => {
      signal?.throwIfAborted();
      const item = get(id);
      const parts = inventory.get(id) ?? [];
      if (parts.some((p) => p.trackId === part.trackId && p.index === part.index)) return;
      parts.push({ ...part, confirmed: true });
      inventory.set(id, parts);
      drafts.set(id, {
        ...item,
        actions: ['edit', 'upload', 'seal', 'cancel'],
        confirmedBytes: item.confirmedBytes + part.byteCount,
        confirmedParts: parts.length,
        reservedParts: parts.length,
      });
    },
    seal: async ({ id, revision, counts }) => {
      if (get(id).revision !== revision || get(id).state !== 'uploading') changed();
      return submissionReply(update(id, { state: 'verifying', counts, actions: [] }));
    },
    trash: async ({ id, revision }) => {
      drafts.delete(id);
      inventory.delete(id);
      return { id, revision: revision + 1, state: 'trashed' };
    },
    preview: unavailable,
    reserve: unavailable,
    master: unavailable,
    appearances: unavailable,
    summaries: unavailable,
    resolve: async ({ reference, context, cursor }, options) => {
      options?.signal?.throwIfAborted();
      const { subjectId, timelineId } = reference;
      if (policy(subjectId).workSuspended) return { blocked: true, watch: [], sources: [], nextCursor: null };
      const global = context === PAGE_GLOBAL_CONTEXT;
      const watch: VideoWatchSource[] = [
        {
          statementId: videoId(241),
          url: 'https://festival.example.org/film/41',
          timelineId: festivalCut,
          official: true,
          edition: 'Festival edit',
          audio: ['fr'],
          subtitles: ['en', 'ja'],
        },
        {
          statementId: videoId(242),
          url: 'https://distributor.example.org/trailer',
          timelineId: first.timelineId,
          edition: 'International trailer',
          audio: ['en'],
        },
        {
          statementId: videoId(243),
          url: 'https://youtu.be/harbour6A10',
          timelineId: videoId(43),
          edition: 'Disputed A',
        },
        {
          statementId: videoId(244),
          url: 'https://www.youtube.com/watch?v=harbour6A10',
          timelineId: videoId(44),
          edition: 'Disputed B',
        },
        { statementId: videoId(245), url: 'https://archive.example.org/film/12', edition: 'No timing evidence' },
      ];
      const visible = subjectId === work.id;
      const hosted: VideoSource = {
        subjectId,
        timelineId: !global ? videoId(92) : cursor ? videoId(93) : first.timelineId,
        label: global ? first.title : 'Cinema edit',
        featured: !cursor,
        tracks: first.plan!.tracks,
        durationMs: first.plan!.durationMs,
        packageRevisionId: cursor ? videoId(94) : first.id,
        publicationId: cursor ? videoId(95) : first.publications[0]!.id,
        revision: 2,
      };
      const sources =
        visible &&
        (global || context === videoId(96)) &&
        cursor !== 'empty' &&
        (!timelineId || hosted.timelineId === timelineId)
          ? [hosted]
          : [];
      const nextCursor =
        visible && global && !timelineId ? (!cursor ? 'empty' : cursor === 'empty' ? 'archive' : null) : null;
      return {
        blocked: false,
        sources,
        nextCursor,
        watch: global && !cursor ? (visible ? watch : subjectId === external.id ? watch.slice(0, 1) : []) : [],
      };
    },
    begin: unavailable,
  };
}
