import {
  launcherReleaseActivationScheme,
  parseLibraryActivation,
  type LibraryActivation,
} from '@rezics/launcher-contract';

export function releaseActivationArgument(args: readonly string[]) {
  const prefix = `${launcherReleaseActivationScheme}:`;
  const links = args.filter((arg) => arg.slice(0, prefix.length).toLowerCase() === prefix);
  const [link] = links;
  if (links.length !== 1 || !link) return;
  const activation = parseLibraryActivation(link);
  if (activation) return { link, activation };
}

export function secondInstanceReleaseActivation(data: unknown): LibraryActivation | undefined {
  if (typeof data === 'object' && data && 'releaseActivation' in data && typeof data.releaseActivation === 'string') {
    return parseLibraryActivation(data.releaseActivation);
  }
}

type Deliver = (sequence: number, activation: LibraryActivation) => void;

export function createReleaseActivationInbox() {
  let sequence = 0;
  let pending: { sequence: number; activation: LibraryActivation } | undefined;
  let deliver: Deliver | undefined;

  return {
    offer(activation: LibraryActivation) {
      pending = { sequence: ++sequence, activation };
      deliver?.(pending.sequence, pending.activation);
    },
    connect(listener: Deliver) {
      deliver = listener;
      if (pending) deliver(pending.sequence, pending.activation);
    },
    disconnect() {
      deliver = undefined;
    },
    acknowledge(received: number) {
      if (received === pending?.sequence) pending = undefined;
    },
  };
}
