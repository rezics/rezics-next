export let fakeAdmitted: readonly string[] = [];

/** Set before rendering a story to preview its admitted controls. Defaults to closed. */
export function setFakeAdmitted(admitted: readonly string[]): void {
  fakeAdmitted = [...admitted];
}
