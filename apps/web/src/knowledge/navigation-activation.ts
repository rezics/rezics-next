import type { MouseEvent } from 'react';

export type KnowledgeActivation =
  | { trigger: HTMLElement; keyboard: boolean }
  | Pick<MouseEvent<HTMLElement>, 'currentTarget' | 'detail'>;

export function navigationActivation(origin: KnowledgeActivation) {
  return 'trigger' in origin ? origin : { trigger: origin.currentTarget, keyboard: origin.detail === 0 };
}
