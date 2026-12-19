import type { ListCursorBinding } from '../tokens/list-cursor.ts';
import type { ReadContext } from './model.ts';
export declare function hostedViewerKey(context: ReadContext): string;
export declare function hostedSubjectCursorBinding(subjectId: string, context: ReadContext, limit: number, includeTitle?: boolean, includeLatestChapter?: boolean): ListCursorBinding;
