import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';

type Choice = { title: string; context: string[]; unlabelled: boolean };

/** An action needs a name that stands alone even when the surrounding list is not read. */
export function namedChoices<T extends { id: string }>(items: readonly T[], describe: (item: T) => Choice) {
  const choices = items.map((item) => ({ item, id: item.id, ...describe(item) }));
  const namesakes = identityPeers(
    choices,
    (item) => item.id,
    (item) => [item.title],
  );
  const labelled = choices.map((choice) => {
    const group = namesakes.get(choice.id);
    if (!group) return choice;
    // Prefer one distinguishing label over reading every alternate title or a long definition.
    const detail = choice.context.find(
      (text) =>
        text &&
        text !== choice.title &&
        !choices.some((other) => other.id !== choice.id && group.includes(other.id) && other.context.includes(text)),
    );
    if (!detail) return choice;
    const characters = Array.from(detail);
    const hint = characters.length > 80 ? characters.slice(0, 79).join('') + '…' : detail;
    return { ...choice, title: choice.title + ' · ' + hint, unlabelled: false };
  });
  const ties = identityPeers(
    labelled,
    (item) => item.id,
    (item) => [item.title],
  );
  return labelled.map(({ item, id, title, unlabelled }) => {
    const peers = ties.get(id);
    const reference = unlabelled || !!peers;
    const name = reference ? title + ' · ' + shortenIdentifier(id, peers) : title;
    return { item, name, reference, peers };
  });
}
