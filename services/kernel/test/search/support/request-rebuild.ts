import { rebuildSubjects } from '../../../src/search/generations.ts';
import { subjectGenerations } from '../../../src/search/indices.ts';

/** Stop this observer after the ordinary CLI allocated the physical target and refreshed its real runner. */
export async function requestSubjectRebuild(
  options: Parameters<typeof rebuildSubjects>[0],
): Promise<{ generation: number }> {
  const handedOff = new Error('Physical Subject generation handed to its runner');
  let generation: number | undefined;
  try {
    return await rebuildSubjects({
      ...options,
      runner: {
        async refresh(context) {
          await options.runner.refresh(context);
          const inventory = await subjectGenerations(options.search, options.prefix, undefined, context?.signal);
          generation = inventory.generations.at(-1);
          if (generation === undefined) throw new Error('Allocated Subject generation is missing');
          throw handedOff;
        },
      },
    });
  } catch (error) {
    if (error === handedOff && generation !== undefined) return { generation };
    throw error;
  }
}
