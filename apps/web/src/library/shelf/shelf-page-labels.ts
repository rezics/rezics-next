import { nameSubjectTypes, readRelease, typeNames } from '../../subject/definitions';
import { presentLibraryStateLabels, type PersonalLibraryView } from './entries-read';

/** Resolve type names and states from the same shelf request, including fixture-backed page reads. */
export async function nameLibraryPage(view: PersonalLibraryView, locale: string): Promise<PersonalLibraryView> {
  if (!view.signedIn) return view;
  if (view.type) {
    const label = (await typeNames([view.type], locale)).get(view.type);
    if (label) view = { ...view, typeLabel: label };
  }
  if (view.readState) return view;
  await nameSubjectTypes(
    view.entries.map((entry) => entry.subject),
    locale,
  );
  return presentLibraryStateLabels(view, await readRelease().catch(() => undefined), locale);
}
