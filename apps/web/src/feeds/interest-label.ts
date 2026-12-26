import { m } from '../paraglide/messages.js';
import { interestKey, type DiscoveryTerm, type Topic } from './topics';

/** Keep the settings label as a short plain-text hint. Only the three identifiers select books. */
export function interestLabel(value: string): string {
  const text = value
    .toWellFormed()
    .replace(/\p{Cc}+/gu, ' ')
    .replace(/<(?=[a-z/!?])/gi, '‹')
    .trim()
    .slice(0, 120);
  return (text.isWellFormed() ? text : text.slice(0, -1)).trimEnd();
}

export function termName(term: DiscoveryTerm, choices: DiscoveryTerm[]) {
  const peers = choices.filter(({ label }) => label === term.label);
  if (peers.length <= 1) return term.label;
  const same = peers.filter(({ property }) => property === term.property);
  const label =
    same.length > 1
      ? m.bd_names_choice({
          label: term.label,
          position: same.findIndex((value) => interestKey(value) === interestKey(term)) + 1,
        })
      : term.label;
  return label + ' · ' + (term.property === 'schema:genre' ? m.feeds_topic_genre() : m.feeds_topic_tag());
}

export function topicName({ terms }: Topic, choices: DiscoveryTerm[] = terms) {
  return terms.map((term) => termName(term, choices)).join(' × ');
}
