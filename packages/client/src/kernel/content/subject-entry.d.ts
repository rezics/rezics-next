import type { Actor } from '../request/access.ts';
import type { AnchoredPosition, BoardView, ReadContext } from './model.ts';
import type { ContentCommandDependencies } from './commands.ts';
import { type ContentReadDependencies } from './reads.ts';
import type { SubjectThreadContext } from './subject-threads-context.ts';
export type BoardEntryAdvice = 'allowed' | 'denied' | 'sign-in' | 'unavailable';
type SubjectThreadEntryRequestBase = Readonly<{
    subjectId: string;
    placeId: string;
    kind: SubjectThreadContext['kind'];
}>;
export type SubjectThreadEntryRequest = (SubjectThreadEntryRequestBase & Readonly<{
    selectedBoardId?: undefined;
}>) | (SubjectThreadEntryRequestBase & Readonly<{
    selectedBoardId: string;
}>);
type SelectedEntryRequest = SubjectThreadEntryRequestBase & Readonly<{
    selectedBoardId: string;
}>;
type CurrentSubjectThreadEntry = Readonly<{
    state: 'current';
    actions: Readonly<{
        createThread: BoardEntryAdvice;
    }>;
    observations: Readonly<{
        subject: SubjectThreadContext['subject']['source'];
        place: SubjectThreadContext['place'];
        board: Readonly<{
            initial: SourcePosition;
            final: SourcePosition;
        }>;
        access: Readonly<{
            initial: readonly SourcePosition[];
            final: readonly SourcePosition[];
        }>;
    }>;
}> & (Readonly<{
    request: SelectedEntryRequest;
    board: BoardView;
}> | Readonly<{
    request: SubjectThreadEntryRequestBase & {
        selectedBoardId?: undefined;
    };
    policy: {
        title: string | null;
        community: BoardView['community'];
        revision: string;
    };
}>);
export type SubjectThreadEntry = Readonly<{
    state: 'not_selected';
    request: SubjectThreadEntryRequestBase & Readonly<{
        selectedBoardId?: undefined;
    }>;
}> | Readonly<{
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
export declare function prepareSubjectThreadEntry(dependencies: SubjectThreadEntryDependencies, subjectContext: SubjectThreadContext, selectedBoardId: string | undefined, context: ReadContext): Promise<Readonly<{
    initial: SubjectThreadEntry;
    finish(): Promise<EntryFinish>;
}>>;
export {};
