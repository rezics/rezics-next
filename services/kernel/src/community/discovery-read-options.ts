import { classifyUnavailability, CommandUnavailableError } from '../access/unavailable.ts';

export function discoveryReadLifetimeOptions(partitionNo: number) {
  return {
    deadlineError: () => new CommandUnavailableError('deadline', partitionNo),
    mapError: (error: unknown) => {
      if (error instanceof CommandUnavailableError) return error;
      const reason = classifyUnavailability(error);
      return reason === undefined ? error : new CommandUnavailableError(reason, partitionNo);
    },
    isUncertainError: (error: unknown) => {
      const reason = classifyUnavailability(error);
      return reason === 'deadline' || reason === 'overloaded';
    },
  };
}
