/** Display metadata never changes the exact link or the editable private game name. */
export function gameCue(item: { type?: string; cue?: string }) {
  const type =
    item.type === 'schema:VideoGame'
      ? 'Game'
      : item.type === 'wd:Q20631656'
        ? 'Game release'
        : item.type === 'wd:Q209163'
          ? 'Add-on'
          : undefined;
  return [type, item.cue].filter(Boolean).join(' · ');
}
