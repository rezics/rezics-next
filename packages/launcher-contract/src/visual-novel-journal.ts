export const visualNovelJournalStatuses = ['plan', 'reading', 'paused', 'completed', 'dropped'] as const;
export type VisualNovelJournalStatus = (typeof visualNovelJournalStatuses)[number];
export const visualNovelJournalLabels: Record<VisualNovelJournalStatus, string> = {
  plan: 'Plan to read',
  reading: 'Reading',
  paused: 'Paused',
  completed: 'Completed',
  dropped: 'Dropped',
};

export const visualNovelJournalLimits = { routes: 100, routeName: 120, notes: 16000 } as const;

export type VisualNovelJournalDraft = {
  status: VisualNovelJournalStatus;
  rating: number | null;
  routes: { name: string; completed: boolean }[];
  notes: string;
};

export type VisualNovelJournal = VisualNovelJournalDraft & {
  instanceId: string;
  revision: string | null;
  updatedAt: string | null;
  /** Optional local Game Footprints aggregate for the linked Subject, across installations. */
  recordedSeconds?: number | 'available' | 'unavailable';
};

export type VisualNovelJournalSummary = Pick<VisualNovelJournal, 'instanceId' | 'status' | 'rating'> & {
  completedRoutes: number;
  totalRoutes: number;
  updatedAt: string;
};

export type VisualNovelJournalImport = {
  title: string;
  draft: Omit<VisualNovelJournalDraft, 'notes'> & { notes: string | null };
};

export interface VisualNovelJournalDesktopApi {
  listVisualNovelJournals(): Promise<VisualNovelJournalSummary[]>;
  readVisualNovelJournal(instanceId: string, checkRecordedTime?: boolean): Promise<VisualNovelJournal>;
  updateVisualNovelJournal(
    instanceId: string,
    draft: VisualNovelJournalDraft,
    revision: string | null,
  ): Promise<VisualNovelJournal>;
  importVisualNovelJournal(): Promise<VisualNovelJournalImport | null>;
  exportVisualNovelJournal(instanceId: string, revision: string, includeNotes: boolean): Promise<boolean>;
}
