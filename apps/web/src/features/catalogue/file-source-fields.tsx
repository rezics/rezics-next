import { catalogueDestinationUrl } from '@rezics/definitions/contract';
import { githubReleaseUrl, type GitHubReleaseAsset } from '@rezics/distribution/artifacts';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { useId, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { FileDigestValue } from './file-digest-value';
import { LocalFileDigest } from './local-file-picker';
import type { SnakInput, StatementInput } from './statement-editor-contract';

function exactGitHubUrl(input: GitHubReleaseAsset) {
  try {
    const url = githubReleaseUrl(input);
    if (catalogueDestinationUrl(url)) return url;
  } catch {
    return;
  }
}

function GitHubBuilder({ locale, useUrl }: { locale: string; useUrl: (url: string) => void }) {
  const o = { locale: locale as never };
  const id = useId();
  const [values, setValues] = useState<GitHubReleaseAsset>({ owner: '', repo: '', tag: '', file: '' });
  const fields = [
    ['owner', m.file_source_owner({}, o), 'north-quay'],
    ['repo', m.file_source_repo({}, o), 'harbour-lights'],
    ['tag', m.file_source_tag({}, o), 'v1.2.0'],
    ['file', m.file_source_name({}, o), 'lantern.glb'],
  ] as const;
  const url = exactGitHubUrl(values);
  const invalid = !url && fields.every(([key]) => values[key]);
  return (
    <NativeDisclosure label={m.file_source_github({}, o)}>
      <div className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] gap-3">
        {fields.map(([key, label, example]) => (
          <Field key={key} className="min-w-0">
            <FieldLabel htmlFor={id + key}>{label}</FieldLabel>
            <Input
              id={id + key}
              value={values[key]}
              dir="ltr"
              autoComplete="off"
              placeholder={example}
              onChange={(event) => setValues({ ...values, [key]: event.target.value })}
            />
          </Field>
        ))}
      </div>
      {invalid && (
        <p role="alert" className="mt-2">
          {m.file_source_invalid({}, o)}
        </p>
      )}
      {url && (
        <p className="mt-2 break-all">
          <bdi dir="ltr">{url}</bdi>
        </p>
      )}
      <Button
        type="button"
        className="mt-3 whitespace-normal"
        variant="outline"
        size="sm"
        disabled={!url}
        onClick={() => {
          if (url) useUrl(url);
        }}
      >
        {m.file_source_use_url({}, o)}
      </Button>
    </NativeDisclosure>
  );
}

/** A helper can populate a blank value or add new qualifiers. Never rewrite an existing claim. */
export function FileSourceFields({
  locale,
  draft,
  allowDigest,
  useUrl,
  append,
}: {
  locale: string;
  draft: StatementInput;
  allowDigest: boolean;
  useUrl: (url: string) => void;
  append: (parts: SnakInput[]) => void;
}) {
  const o = { locale: locale as never };
  if (draft.value.type !== 'value') return null;
  const blank = draft.value.content === '' || draft.value.content === undefined;
  const claimed = draft.qualifiers?.some((part) => ['schema:sha256', 'wdt:P3575'].includes(part.property.id));
  const canAdd = allowDigest && !claimed && (draft.qualifiers?.length ?? 0) <= 14;
  return (
    <div className="min-w-0 space-y-1 text-sm">
      <p className="text-muted-foreground">{m.file_source_author({}, o)}</p>
      {blank && <GitHubBuilder locale={locale} useUrl={useUrl} />}
      {canAdd && (
        <NativeDisclosure key={String(draft.value.content)} label={m.file_source_measure({}, o)}>
          <LocalFileDigest locale={locale}>
            {(result) => (
              <div className="space-y-2">
                <FileDigestValue {...result} locale={locale} />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="whitespace-normal"
                  onClick={() =>
                    append([
                      { property: { id: 'schema:sha256' }, value: { type: 'value', content: result.sha256 } },
                      {
                        property: { id: 'wdt:P3575' },
                        value: {
                          type: 'value',
                          content: { amount: '+' + result.size, unit: 'http://www.wikidata.org/entity/Q8799' },
                        },
                      },
                    ])
                  }
                >
                  {m.file_source_add_digest({}, o)}
                </Button>
              </div>
            )}
          </LocalFileDigest>
        </NativeDisclosure>
      )}
    </div>
  );
}
