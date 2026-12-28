import { m } from '../paraglide/messages.js';
import { plainLabel } from './plain-label';
import { interestKey, type DiscoveryTerm } from './topic-selection';
import type { Topic } from './topics';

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

/** Lead with the Zone list so the year or tab stays visible on a narrow Home tab. */
export function topicFeedName(topic: Topic, source?: string, name = topicName(topic)) {
  const limit = 80;
  const separator = ' · ';
  const available = limit - separator.length;
  const scope = topic.zone && source ? plainLabel(source) : '';
  const terms = [...name];
  if (!scope || scope === name) return terms.slice(0, limit).join('').trimEnd();
  const list = [...scope];
  const termLimit = Math.max(limit / 2, available - list.length);
  const label = terms.length <= termLimit ? terms : [...terms.slice(0, termLimit - 1), '…'];
  const remaining = available - label.length;
  const prefix = list.length <= remaining ? list : [...list.slice(0, remaining - 1), '…'];
  return prefix.join('') + separator + label.join('');
}

export function additionalTopicTerms(topic: Topic & { title: string }) {
  const terms = topicName(topic);
  if (topic.title !== terms && !(topic.zone && topic.title.endsWith(' · ' + terms))) return terms;
}
