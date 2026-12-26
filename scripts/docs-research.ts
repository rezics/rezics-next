/** Each study carries the same ordinary Markdown link in Git and in the handbook. */
export function researchContract(source: string): string | undefined {
  return /^# [^\n]+\r?\n(?:[ \t]*\r?\n)+\[Current contract\]\(([^()\s]+)\)[ \t]*\r?$/m.exec(source)?.[1];
}
