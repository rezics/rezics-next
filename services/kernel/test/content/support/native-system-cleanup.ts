export type NativeContentCloseObserver = (phase: string, state: 'starting' | 'completed' | 'failed') => void;

export type NativeContentClosePhase = readonly [phase: string, release: () => Promise<unknown>];

/** Release the fixture's owned resources in their supplied dependency order. */
export async function closeNativeContentPhases(
  phases: readonly NativeContentClosePhase[],
  observe?: NativeContentCloseObserver,
): Promise<void> {
  const failures: Error[] = [];
  function report(phase: string, state: Parameters<NativeContentCloseObserver>[1]) {
    try {
      observe?.(phase, state);
    } catch {
      // A diagnostic observer must not prevent an owned resource from closing.
    }
  }
  for (const [phase, release] of phases) {
    report(phase, 'starting');
    try {
      await release();
      report(phase, 'completed');
    } catch (error) {
      failures.push(new Error(`Native Content cleanup failed during ${phase}`, { cause: error }));
      report(phase, 'failed');
    }
  }
  if (failures.length) throw new AggregateError(failures, 'Native content cleanup failed');
}
