import type { ProgressScalarMeasure } from '@rezics/progress';

export const entryStates = {
  planned: 'Planned',
  in_progress: 'In progress',
  completed: 'Completed',
  paused: 'Paused',
  dropped: 'Dropped',
} as const;
export type EntryState = keyof typeof entryStates;

export type Run = {
  originId: string;
  targetId: string;
  startedAt: string;
  endedAt: string;
  durationSeconds: number;
};

export type GameProgressUnit = 'minute' | 'percent';
export type GameProgressUnits = [GameProgressUnit] | ['minute', 'percent'];

export type ActivityView =
  | { kind: 'runs'; runs: Run[]; skipped: number }
  | {
      kind: 'history';
      records: {
        id: string;
        revision: number;
        measurement: 'process_elapsed' | 'reported';
        when: string | null;
        seconds: number | null;
      }[];
    }
  | { kind: 'library'; entry: { state: string; revision: number; incarnationId: string | null } | null }
  | {
      kind: 'progress';
      sessions: {
        id: string;
        revision: number;
        state: string;
        unit: string;
        mode: string;
        measures: ProgressScalarMeasure[];
        startedAt: string;
        versionSubjectId: string | null;
      }[];
    }
  | { kind: 'rating'; vote: { units: number; revision: number } | null };

export type ActivityReview = ActivityView & { review: string; more: boolean };

export type ActivityChoice =
  | { kind: 'upload'; originId: string }
  | { kind: 'retire'; id: string }
  | { kind: 'library'; state: EntryState }
  | { kind: 'start'; units: GameProgressUnits }
  | { kind: 'record'; sessionId: string; unit: GameProgressUnit; amount: string }
  | { kind: 'complete' | 'abandon'; sessionId: string }
  | { kind: 'rating'; units: number | null };

export type Delivery = 'queued' | 'uncertain' | 'denied' | 'conflict' | 'rejected';
export type ActivityItem = {
  key: string;
  subjectId: string;
  instanceId: string;
  reference: string;
  summary: string;
  status: Delivery;
};
export type ActivityResolution = {
  items: ActivityItem[];
  changed?: { review: string; refresh: boolean };
};
export interface CloudApi {
  reviewActivity(
    accountId: string,
    instanceId: string,
    subjectId: string,
    kind: ActivityView['kind'],
    position?: { kind: 'next' | 'refresh'; review: string },
  ): Promise<ActivityReview>;
  queueActivity(accountId: string, review: string, choice: ActivityChoice): Promise<ActivityItem[]>;
  pendingActivity(accountId: string): Promise<ActivityItem[]>;
  resolveActivity(accountId: string, key: string, action: 'send' | 'discard'): Promise<ActivityResolution>;
}
export const cloudCommands = ['reviewActivity', 'queueActivity', 'pendingActivity', 'resolveActivity'] as const;
