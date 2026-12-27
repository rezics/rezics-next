import type {
  KernelClient,
  PersonalAnswersInput,
  PersonalAnswersPage,
  PersonalDirectoryInput,
  PersonalDirectoryPage,
} from '@rezics/client';
import { ratingTargetGrain } from '@rezics/definitions/rating-target';
import Type from 'typebox';
import { Value } from 'typebox/value';
import { voteSubjectSchema } from '../own-votes/response';

export type Selection =
  | { kind: 'directory'; input: PersonalDirectoryInput }
  | { kind: 'answers'; input: PersonalAnswersInput };
export type Inventory =
  | { kind: 'directory'; page: PersonalDirectoryPage }
  | { kind: 'answers'; page: PersonalAnswersPage }
  | { kind: 'denied' | 'unavailable' | 'invalid' };

const closed = { additionalProperties: false } as const;
const id = Type.String({ format: 'uuid' });
const revision = Type.Integer({ minimum: 1, maximum: 2_147_483_647 });
const cursor = Type.String({ minLength: 1, maxLength: 4096 });
const state = Type.Union([Type.Literal('active'), Type.Literal('retired')]);
const definition = Type.Object(
  {
    id,
    label: Type.String({ minLength: 1, maxLength: 200 }),
    meaning: Type.String({ minLength: 1, maxLength: 2000 }),
    lifecycle: Type.Object({ state, revision }, closed),
    grain: Type.Literal('work'),
    scale: Type.Object({ min: Type.Literal(0), max: Type.Literal(10), displayStep: Type.Literal(1) }, closed),
  },
  closed,
);
const envelope = {
  viewer: Type.Object({ accountId: id }, closed),
  next: Type.Union([cursor, Type.Null()]),
};
const directory = Type.Object({ ...envelope, questions: Type.Array(definition, { maxItems: 20 }) }, closed);
const answers = Type.Object(
  {
    ...envelope,
    question: definition,
    canClear: Type.Boolean(),
    answers: Type.Array(
      Type.Object(
        {
          targetId: id,
          subject: voteSubjectSchema,
          targetState: Type.Union([Type.Literal('current'), Type.Literal('merged'), Type.Literal('retyped')]),
          units: Type.Integer({ minimum: 0, maximum: 10 }),
          revision,
          at: Type.String({ format: 'date-time' }),
        },
        closed,
      ),
      { maxItems: 20 },
    ),
  },
  closed,
);

const directoryInput = Type.Object(
  { state, prefix: Type.Optional(Type.String({ maxLength: 64 })), cursor: Type.Optional(cursor) },
  closed,
);
const answersInput = Type.Object({ questionId: id, cursor: Type.Optional(cursor) }, closed);
export function validSelection(selection: Selection) {
  if (selection?.kind === 'answers') return Value.Check(answersInput, selection.input);
  if (selection?.kind !== 'directory' || !Value.Check(directoryInput, selection.input)) return false;
  const prefix = selection.input.prefix ?? '';
  return !prefix.includes('\0') && [...prefix.normalize('NFKC')].length <= 64;
}

function failure(status: number): Inventory {
  if (status === 401 || status === 403 || status === 404) return { kind: 'denied' };
  return { kind: status === 400 ? 'invalid' : 'unavailable' };
}

export async function resolveInventory(
  client: KernelClient,
  reader: string,
  selection: Selection,
  signal: AbortSignal,
  languages: string,
): Promise<Inventory> {
  const questions = client.me['rating-questions'];
  const options = {
    headers: { 'accept-language': languages },
    fetch: { signal, cache: 'no-store' as const, redirect: 'manual' as const },
  };
  if (selection.kind === 'directory') {
    const { data, status } = await questions.$directory.post(selection.input, options);
    if (status !== 200 || !data || !Value.Check(directory, data)) return failure(status);
    if (
      data.viewer.accountId !== reader ||
      data.questions.some((q) => q.lifecycle.state !== selection.input.state) ||
      new Set(data.questions.map((q) => q.id)).size !== data.questions.length
    )
      return { kind: 'unavailable' };
    return { kind: 'directory', page: data };
  }
  const { data, status } = await questions.$answers.post(selection.input, options);
  if (status !== 200 || !data || !Value.Check(answers, data)) return failure(status);
  if (
    data.viewer.accountId !== reader ||
    data.question.id !== selection.input.questionId ||
    new Set(data.answers.map((answer) => answer.targetId)).size !== data.answers.length ||
    data.answers.some(({ targetId, subject, targetState, units, at }, i) => {
      const expected =
        targetId !== subject.id ? 'merged' : ratingTargetGrain(subject.type) === 'work' ? 'current' : 'retyped';
      const previous = data.answers[i - 1];
      return (
        expected !== targetState ||
        !Number.isFinite(Date.parse(at)) ||
        (previous && (previous.units < units || (previous.units === units && previous.targetId <= targetId)))
      );
    })
  )
    return { kind: 'unavailable' };
  return { kind: 'answers', page: data };
}
