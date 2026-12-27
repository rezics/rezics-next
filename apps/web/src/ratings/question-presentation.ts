import { m } from '../paraglide/messages.js';

export function grainLabel(grain: 'work' | 'release' | 'episode' | 'character') {
  switch (grain) {
    case 'work':
      return m.home_question_work();
    case 'release':
      return m.home_question_release();
    case 'episode':
      return m.home_question_episode();
    case 'character':
      return m.home_question_character();
  }
}

export function meaningExcerpt(meaning: string) {
  const text = meaning.trim().replace(/\s+/gu, ' ');
  const characters = Array.from(text);
  return characters.length <= 80 ? text : characters.slice(0, 52).join('') + '…' + characters.slice(-24).join('');
}
