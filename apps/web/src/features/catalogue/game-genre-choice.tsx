import { useLayoutEffect, useRef } from 'react';
import type { Release } from '@rezics/definitions';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import type { GameGenre } from '../../subject/game-genre';
import { gameCreateHolder, type GameCreateRow } from './game-create-review-model';
import { emptyCreationStatement } from './statement-editor';

export function visualNovelRow(genre: GameGenre, release: Release, key: string): GameCreateRow {
  return {
    key,
    statement: {
      ...emptyCreationStatement('schema:genre', release),
      value: { type: 'value', content: genre.id },
    },
  };
}

/** The entry point and manual choice both edit the same ordinary, removable fact. */
export function GameGenreChoice({
  locale,
  release,
  genre,
  pending,
  retry,
  rows,
  canEdit,
  add,
  jump,
}: {
  locale: string;
  release: Release;
  genre: GameGenre | null | undefined;
  pending: boolean;
  retry: () => void;
  rows: GameCreateRow[];
  canEdit: () => boolean;
  add: (row: GameCreateRow) => void;
  jump: (id: string) => void;
}) {
  const o = { locale: locale as never };
  const choices = rows.filter((row) => row.statement.property.id === 'schema:genre');
  const chosen =
    genre && choices.find(({ statement }) => statement.value.type === 'value' && statement.value.content === genre.id);
  const handoff = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (handoff.current && chosen && chosen.key === handoff.current && canEdit()) {
      jump(`${gameCreateHolder(chosen.key)}-fact`);
    }
    handoff.current = null;
  });
  const full = rows.length >= 32 || (choices.length > 0 && !release.properties['schema:genre']?.multivalued);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      {!genre && !pending && (
        <p role="status" className="text-sm text-muted-foreground">
          {m.game_visual_novel_unavailable({}, o)}
        </p>
      )}
      <Button
        type="button"
        variant="outline"
        className="ui-control h-auto max-w-full whitespace-normal break-words"
        aria-busy={pending}
        aria-disabled={pending || undefined}
        disabled={!canEdit() || (!!genre && !chosen && full)}
        onClick={() => {
          if (!canEdit() || pending) return;
          if (chosen) return jump(`${gameCreateHolder(chosen.key)}-fact`);
          if (!genre) return retry();
          if (full) return;
          handoff.current = crypto.randomUUID();
          add(visualNovelRow(genre, release, handoff.current));
        }}
      >
        {pending
          ? m.candidate_loading({}, o)
          : !genre
            ? m.catalogue_create_retry({}, o)
            : chosen
              ? m.game_visual_novel_selected({}, o)
              : m.game_visual_novel_add({}, o)}
      </Button>
    </div>
  );
}
