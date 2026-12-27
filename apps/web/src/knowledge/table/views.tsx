import { ChoiceField } from '@rezics/ui/choice-field';
import { knowledgeActionLink } from '../workspace';
import { stages, type Study } from './records';
import type { TableCopy } from './copy';

type Actions = {
  copy: TableCopy;
  edit: (row: Study) => void;
  move: (row: Study) => void;
};

export function StudyViews({
  rows,
  matches,
  board,
  ...actions
}: Actions & { rows: Study[]; matches: Study[]; board: boolean }) {
  const { copy, edit, move } = actions;
  function identity(row: Study) {
    return (
      <>
        <button
          type="button"
          className={`${knowledgeActionLink} gap-1.5 text-start font-medium no-underline hover:underline`}
          data-study={row.id}
          onClick={() => edit(row)}
        >
          <span className="text-xs font-normal text-muted-foreground">#{row.id}</span>
          <bdi className="min-w-0">{row.title}</bdi>
        </button>
        {row.source && (
          <p dir="auto" className="text-sm font-normal text-muted-foreground">
            {row.source}
          </p>
        )}
      </>
    );
  }
  const status = (row: Study) => (
    <ChoiceField
      wrap
      aria-label={`${copy.status} #${row.id} · ${row.title}`}
      value={row.status}
      items={stages.map((value) => ({ value, label: copy[value] }))}
      onValueChange={(status) => {
        if (row.status !== status) move({ ...row, status });
      }}
    />
  );
  if (board)
    return (
      <div className="grid min-w-0 gap-5 @2xl:grid-cols-3">
        {stages.map((stage) => {
          const group = rows.filter((row) => row.status === stage);
          const total = matches.filter((row) => row.status === stage).length;
          return (
            <section key={stage} className="min-w-0 space-y-2">
              <h2 className="flex items-center justify-between border-b border-border pb-2 font-semibold">
                {copy[stage]}
                <span className="text-sm font-normal tabular-nums text-muted-foreground">
                  {group.length}
                  {matches.length > rows.length && ` / ${total}`}
                </span>
              </h2>
              {group.map((row) => (
                <article
                  key={row.id}
                  className="scroll-mt-32 scroll-mb-8 space-y-2 rounded-xl border border-border bg-card p-3 text-sm"
                >
                  <div>{identity(row)}</div>
                  {row.finding && (
                    <p dir="auto" className="line-clamp-3 whitespace-pre-wrap">
                      {row.finding}
                    </p>
                  )}
                  <div className="grid grid-cols-[1fr_minmax(7rem,46%)] items-center gap-2">
                    <span className="text-muted-foreground">
                      {copy.year} {row.year ?? '—'}
                    </span>
                    {status(row)}
                  </div>
                </article>
              ))}
            </section>
          );
        })}
      </div>
    );
  return (
    <table className="block w-full table-fixed text-start text-sm @2xl:table">
      <thead className="sr-only @2xl:not-sr-only">
        <tr className="text-muted-foreground [&_th]:py-2 [&_th]:text-start [&_th]:font-medium">
          <th scope="col" className="w-[34%]">
            {copy.title} · {copy.source}
          </th>
          <th scope="col" className="w-[10%]">
            {copy.year}
          </th>
          <th scope="col">{copy.finding}</th>
          <th scope="col" className="w-[22%]">
            {copy.status}
          </th>
        </tr>
      </thead>
      <tbody className="block @2xl:table-row-group">
        {rows.map((row) => (
          <tr
            key={row.id}
            className="grid min-w-0 grid-cols-[1fr_minmax(8rem,44%)] items-center gap-2 border-t border-border py-3 @2xl:table-row [&>*]:min-w-0 @2xl:[&>*]:py-2"
          >
            <th scope="row" className="col-span-2 text-start @2xl:pe-4">
              {identity(row)}
            </th>
            <td className="row-start-3 text-muted-foreground">
              <span className="@2xl:hidden">{copy.year} </span>
              {row.year ?? '—'}
            </td>
            <td className="col-span-2 @2xl:pe-4">
              <p dir="auto" className="line-clamp-3 whitespace-pre-wrap">
                {row.finding}
              </p>
            </td>
            <td className="row-start-3">{status(row)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
