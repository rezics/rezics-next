import type { PublisherPage } from '@rezics/blog';
import { words } from './labels.ts';
import type { selection } from './search.ts';

export function Search({
  page,
  action,
  defaults,
}: {
  page: PublisherPage;
  action: string;
  defaults: ReturnType<typeof selection>;
}) {
  const label = words(page.language);
  return (
    <form id="blog-search" role="search" method="get" action={action}>
      <input
        type="search"
        name="query"
        maxLength={256}
        aria-label={label.search}
        placeholder={label.search}
        defaultValue={defaults.query}
      />
      <label>
        {label.month}
        <input type="month" name="month" defaultValue={defaults.month} />
      </label>
      {page.classification.fields.length > 0 && (
        <select name="filters" aria-label={label.all} defaultValue={defaults.filters ?? ''}>
          <option value="">{label.all}</option>
          {page.classification.fields.map((field) => (
            <optgroup key={field.id} label={field.name}>
              {field.options.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      )}
      <button type="submit">{label.search}</button>
      <a href={action}>{label.reset}</a>
    </form>
  );
}
