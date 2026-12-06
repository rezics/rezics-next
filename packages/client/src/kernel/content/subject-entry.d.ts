import type { Actor } from '../request/access.ts';
import type { AnchoredPosition, BoardView, ReadContext } from './model.ts';
import type { ContentCommandDependencies } from './commands.ts';
import { type ContentReadDependencies } from './reads.ts';
import type { SubjectThreadContext } from './subject-threads-context.ts';
export type BoardEntryAdvice = 'allowed' | 'denied' | 'sign-in' | 'unavailable';
export type SubjectThreadEntryRequest = Readonly<{
    subjectId: string;
    placeId: string;
    kind: SubjectThreadContext['kind'];
}>;
type CurrentSubjectThreadEntry = Readonly<{
    state: 'current';
    request: SubjectThreadEntryRequest;
    actions: Readonly<{
        createThread: BoardEntryAdvice;
    }>;
    policy: {
        title: string | null;
        community: BoardView['community'];
        revision: string;
    };
    observations: Readonly<{
        subject: SubjectThreadContext['subject']['source'];
        place: SubjectThreadContext['place'];
        policy: Readonly<{
            initial: SourcePosition;
            final: SourcePosition;
        }>;
        access: Readonly<{
            initial: readonly SourcePosition[];
            final: readonly SourcePosition[];
        }>;
    }>;
}>;
export type SubjectThreadEntry = Readonly<{
    state: 'concealed' | 'unavailable';
    request: SubjectThreadEntryRequest;
}> | CurrentSubjectThreadEntry;
export type SourcePosition = Readonly<{
    partition: number;
    epoch: number;
    position: string;
}>;
export type SubjectThreadEntryDependencies = ContentReadDependencies & Pick<ContentCommandDependencies, 'realmParticipation'>;
type EntryFinish = Readonly<{
    entry: SubjectThreadEntry;
    anchors: readonly AnchoredPosition[];
}>;
export declare function projectSubjectThreadCreateAdvice(actor: Actor, participation: BoardEntryAdvice, allowed: boolean): BoardEntryAdvice;
/** Ordinary Subject visits use their place's publication policy and current place posting authority. */
export declare function prepareSubjectThreadEntry(dependencies: SubjectThreadEntryDependencies, subjectContext: SubjectThreadContext, context: ReadContext): Promise<Readonly<{
    initial: SubjectThreadEntry;
    finish(): Promise<EntryFinish>;
}>>;
export {};
