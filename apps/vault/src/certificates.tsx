import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileBadge } from 'lucide-react';
import type { Content, Entry } from '@rezics/vault';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Label } from '@rezics/ui/shadcn/label';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { Failure, Field, useTask, Value } from './ui';
import type { Groups } from './model';
import { download } from './files';
import { check, importCertificate, inspect, type Certificate } from './certificates/inspect';

export { certificatePem } from './certificates/inspect';

const day = 86_400_000;
const dates = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'long' });

function validity({ starts, ends }: Certificate, now: number) {
  if (now < starts) return 'Not valid yet';
  if (now > ends) return 'Expired';
  if (ends - now < day) return 'Expires within 24 hours';
  const days = Math.ceil((ends - now) / day);
  return days === 1 ? 'Expires in one day' : 'Expires in ' + days.toLocaleString() + ' days';
}

function Metadata({ current, next, index }: { current: Certificate; next?: Certificate; index: number }) {
  const [checked, setChecked] = useState<{ source: Certificate; result: Awaited<ReturnType<typeof check>> | null }>();
  const result = checked?.source === current ? checked.result : undefined;
  const { pending, error, run } = useTask();
  useEffect(() => {
    let active = true;
    void check(current, next).then(
      (value) => {
        if (active) setChecked({ source: current, result: value });
      },
      () => {
        if (active) setChecked({ source: current, result: null });
      },
    );
    return () => {
      active = false;
    };
  }, [current, next]);
  return (
    <div className="grid min-w-0 gap-3">
      <dl className="grid gap-2 text-sm">
        {[
          ['Subject', current.subject || 'No subject name'],
          ['Issuer', current.issuer],
          ['Alternative names', current.names.join(' · ')],
          ['Valid from', dates.format(current.starts)],
          ['Expires', dates.format(current.ends)],
          ['Role', current.role],
          ['Serial number', current.serial],
          ['Public key', current.publicKey],
          ['Key usage', current.usage.join(', ')],
          ['Extended usage', current.extended.join(', ')],
          ['Signature algorithm', current.signature],
        ].map(
          ([label, value]) =>
            value && (
              <div key={label}>
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd>
                  <bdi>{value}</bdi>
                </dd>
              </div>
            ),
        )}
      </dl>
      {result ? (
        <>
          <p>{result.issuer}</p>
          <Value label="Certificate SHA-256" value={result.certificate} />
          <Value label="Public key SHA-256 (SPKI)" value={result.key} />
        </>
      ) : (
        <p role="status">{result === null ? 'Fingerprint and signature checks unavailable' : 'Checking locally…'}</p>
      )}
      <Button
        variant="outline"
        size="sm"
        type="button"
        disabled={pending}
        className="ui-control-sm justify-self-start"
        onClick={() => run(() => download('certificate-' + (index + 1) + '.der', new Uint8Array(current.cert.rawData)))}
      >
        <Download />
        Save DER
      </Button>
      <Failure message={error} />
    </div>
  );
}

function Chain({ source, preview = false }: { source: string; preview?: boolean }) {
  const { pending, error, run } = useTask();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, 60000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  const parsed = useMemo(() => {
    try {
      return inspect(source);
    } catch (reason) {
      return reason instanceof Error ? reason.message : 'Could not read the certificate.';
    }
  }, [source]);
  if (typeof parsed === 'string') return <Failure message={parsed} />;
  return (
    <section className="grid min-w-0 gap-2 rounded-xl bg-muted/50 p-4" aria-label="Certificate chain">
      <h3 className="flex items-center gap-2 font-semibold">
        <FileBadge className="size-4" aria-hidden />
        {parsed.chain.length === 1
          ? 'X.509 certificate'
          : 'Certificate chain · ' + parsed.chain.length.toLocaleString()}
      </h3>
      <ol className="divide-y">
        {parsed.chain.map((current, index) => (
          <li className="grid min-w-0 gap-1 py-2" key={index}>
            <strong>
              {index + 1}. <bdi>{current.title || current.serial}</bdi>
            </strong>
            <div
              className={
                now < current.starts || current.ends - now < 30 * day
                  ? 'font-semibold text-destructive'
                  : 'text-muted-foreground'
              }
            >
              {validity(current, now)} ·{' '}
              <time dateTime={new Date(current.ends).toISOString()}>{dates.format(current.ends)}</time>
            </div>
            <NativeDisclosure label="Certificate details" open={undefined}>
              <Metadata current={current} next={parsed.chain[index + 1]} index={index} />
            </NativeDisclosure>
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted-foreground">
        Dates use this device’s clock. Signature checks use the supplied chain. Vault does not check trust stores, host
        names or revocation.
      </p>
      {!preview && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="ui-control-sm justify-self-start"
          disabled={pending}
          onClick={() => run(() => download('certificates.pem', parsed.pem + '\n'))}
        >
          <Download />
          Save PEM bundle
        </Button>
      )}
      <Failure message={error} />
    </section>
  );
}

function keyItem(row: Entry) {
  return (row.value.kind === 'key' || row.value.kind === 'ssh') && !row.redacted && !row.destroyed;
}

type EditorProps = {
  value: Content;
  options: Entry[];
  change: (patch: Partial<Content>) => void;
  replacing: boolean;
};

export function CertificateEditor({ value, options, change, replacing }: EditorProps) {
  const links = value.links ?? [];
  const candidates = new Map(
    options.filter((row) => !row.deleted && keyItem(row)).map((row) => [row.item, row.value.title]),
  );
  const keyIds = links.filter((id) => candidates.has(id));
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState('');
  const source = useRef<HTMLTextAreaElement>(null);

  async function load(file: File) {
    const field = source.current;
    if (!field) return;
    setFailure('');
    setPending(true);
    field.setCustomValidity('Wait for the certificate to load.');
    try {
      const { pem } = await importCertificate(file);
      if (field === source.current) change({ secret: pem });
    } catch (reason) {
      setFailure(reason instanceof Error ? reason.message : 'Could not read the selected certificate.');
    } finally {
      field.setCustomValidity('');
      setPending(false);
    }
  }

  return (
    <div className="grid min-w-0 gap-3">
      <Field
        label={replacing ? 'Replace certificate or chain' : 'Import certificate or chain'}
        type="file"
        accept=".cer,.crt,.pem,.der,application/pkix-cert,application/x-x509-ca-cert"
        disabled={pending}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) void load(file);
        }}
      />
      <p className="text-xs text-muted-foreground">
        Import a DER certificate or PEM bundle with the leaf first. Keep the private key in its own Key item.
        {replacing &&
          ' To renew, import the replacement and review the linked key before saving. The previous version stays in History.'}
      </p>
      {pending && <p role="status">Reading certificate…</p>}
      <Failure message={failure} />
      <Label className="grid min-w-0 gap-2">
        Certificate PEM
        <Textarea
          ref={source}
          required
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          className="max-h-44 font-mono text-xs"
          value={value.secret ?? ''}
          onChange={(event) => {
            if (!pending) {
              setFailure('');
              change({ secret: event.target.value });
            }
          }}
        />
      </Label>
      {value.secret && <Chain source={value.secret} preview />}
      <NativeDisclosure label={'Private key references · ' + keyIds.length.toLocaleString()}>
        <p className="mb-2 text-xs text-muted-foreground">
          These links do not copy the key or verify that it matches the certificate.
        </p>
        {candidates.size === 0 && <p>Add a Key or SSH key item to this vault to link it.</p>}
        <div className="max-h-48 overflow-y-auto px-2">
          {[...candidates].map(([id, title]) => (
            <Label key={id} className="min-h-10 leading-snug">
              <Checkbox
                checked={links.includes(id)}
                onCheckedChange={(checked) =>
                  change({ links: checked ? [...links, id] : links.filter((link) => link !== id) })
                }
              />
              <bdi>{title}</bdi>
            </Label>
          ))}
        </div>
      </NativeDisclosure>
    </div>
  );
}

export function CertificateDetails({ value, groups }: { value: Content; groups: Groups }) {
  const keys = (value.links ?? []).flatMap((id) => groups.get(id) ?? []).filter(keyItem);
  return (
    <>
      {value.secret && <Chain source={value.secret} />}
      {keys.length > 0 && (
        <section>
          <h3 className="text-xs text-muted-foreground">Private key references</h3>
          {keys.map((row) => (
            <p key={row.id}>
              <bdi>{row.value.title}</bdi>
              {row.deleted && ' · In trash'}
            </p>
          ))}
          <p className="text-xs text-muted-foreground">
            Key matches are unverified. See Related items for the linked records.
          </p>
        </section>
      )}
    </>
  );
}
