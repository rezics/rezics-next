/** The retained consumer and the published Home reader apply the same page-wide admission ceilings. */
export const PUBLIC_FILTER_PREPARATION_BYTE_LIMIT = 4 * 1024 * 1024;
export const PUBLIC_FILTER_PREPARATION_INPUT_LIMIT = 1000;

type PublicFilterBudget = Readonly<{
  inputKeys: number;
  accessPoints: number;
  dependencyPoints: number;
  bytes: number;
  rows: number;
}>;

export function publicFilterBudgetExceeded(work: PublicFilterBudget, inputs: number, inputLimit: number): boolean {
  const counted = Math.max(inputs, 1);
  return (
    work.inputKeys > inputLimit ||
    work.accessPoints + work.dependencyPoints > 16 + 8 * counted ||
    work.bytes > PUBLIC_FILTER_PREPARATION_BYTE_LIMIT ||
    work.rows > 64 + 16 * counted
  );
}
