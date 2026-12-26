import 'reflect-metadata/lite';
import {
  BasicConstraintsExtension,
  ExtendedKeyUsage,
  ExtendedKeyUsageExtension,
  KeyUsageFlags,
  KeyUsagesExtension,
  PemConverter,
  SubjectAlternativeNameExtension,
  X509Certificate,
} from '@peculiar/x509';
import { fromBER } from 'asn1js';

const invalid = 'Choose one DER certificate or paste complete PEM certificate blocks, starting with the leaf.';
const usages = new Map<string, string>([
  [ExtendedKeyUsage.serverAuth, 'Server authentication'],
  [ExtendedKeyUsage.clientAuth, 'Client authentication'],
  [ExtendedKeyUsage.codeSigning, 'Code signing'],
  [ExtendedKeyUsage.emailProtection, 'Email protection'],
  [ExtendedKeyUsage.timeStamping, 'Timestamping'],
  [ExtendedKeyUsage.ocspSigning, 'OCSP signing'],
]);
const purposes: [KeyUsageFlags, string][] = [
  [KeyUsageFlags.digitalSignature, 'Digital signature'],
  [KeyUsageFlags.nonRepudiation, 'Content commitment'],
  [KeyUsageFlags.keyEncipherment, 'Key encipherment'],
  [KeyUsageFlags.dataEncipherment, 'Data encipherment'],
  [KeyUsageFlags.keyAgreement, 'Key agreement'],
  [KeyUsageFlags.keyCertSign, 'Certificate signing'],
  [KeyUsageFlags.cRLSign, 'CRL signing'],
  [KeyUsageFlags.encipherOnly, 'Encipher only'],
  [KeyUsageFlags.decipherOnly, 'Decipher only'],
];

function describe(raw: ArrayBuffer) {
  // Reject trailing material, including a second DER object hidden after a certificate.
  if (!raw.byteLength || fromBER(raw).offset !== raw.byteLength) throw Error(invalid);
  const cert = new X509Certificate(raw);
  const starts = cert.notBefore.getTime(),
    ends = cert.notAfter.getTime();
  if (!Number.isFinite(starts) || !Number.isFinite(ends) || starts > ends) throw Error(invalid);
  const names = cert.getExtension(SubjectAlternativeNameExtension)?.names.items ?? [];
  const constraints = cert.getExtension(BasicConstraintsExtension);
  const flags = cert.getExtension(KeyUsagesExtension)?.usages ?? 0;
  const key = cert.publicKey.algorithm;
  const parameters =
    'namedCurve' in key ? String(key.namedCurve) : 'modulusLength' in key ? String(key.modulusLength) + ' bits' : '';
  return {
    cert,
    starts,
    ends,
    subject: cert.subject,
    issuer: cert.issuer,
    serial: cert.serialNumber.toUpperCase(),
    title: cert.subjectName.getField('CN')[0] || names[0]?.value || cert.subject,
    names: names.map((name) => name.type.toUpperCase() + ' ' + name.value),
    role: constraints ? (constraints.ca ? 'Certificate authority' : 'End entity') : undefined,
    publicKey: [key.name, parameters].filter(Boolean).join(' · '),
    signature: [cert.signatureAlgorithm.name, cert.signatureAlgorithm.hash?.name].filter(Boolean).join(' · '),
    usage: purposes.filter(([bit]) => flags & bit).map(([, label]) => label),
    extended:
      cert.getExtension(ExtendedKeyUsageExtension)?.usages.map((oid) => usages.get(String(oid)) ?? String(oid)) ?? [],
  };
}

export type Certificate = ReturnType<typeof describe>;

export function inspect(input: string | ArrayBuffer) {
  if (typeof input === 'string' && /-----BEGIN [^-]*PRIVATE KEY-----/.test(input)) {
    throw Error('Keep private keys in a separate Key item. Import only the certificate and its issuers here.');
  }
  try {
    const blocks = typeof input === 'string' ? PemConverter.decode(input) : [input];
    if (!blocks.length) throw Error(invalid);
    const pem = PemConverter.encode(blocks, PemConverter.CertificateTag);
    // A PEM decoder may skip unrecognized text, other labels or an incomplete last block.
    if (typeof input === 'string' && input.replace(/\s/g, '') !== pem.replace(/\s/g, '')) throw Error(invalid);
    return { pem, chain: blocks.map(describe) };
  } catch {
    // Do not propagate parser errors containing user-supplied input.
    throw Error(invalid);
  }
}

export async function importCertificate(file: File) {
  const data = await file.arrayBuffer().catch(() => {
    throw Error('Could not read the selected file. Choose it again.');
  });
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(data);
  } catch {
    return inspect(data);
  }
  return inspect(text.trimStart().startsWith('-----BEGIN') ? text : data);
}

export function certificatePem(input?: string) {
  return inspect(input ?? '').pem;
}

async function checkIssuer(current: Certificate, next?: Certificate) {
  if (!next && current.subject !== current.issuer) return 'Issuer certificate omitted';
  if (next && next.subject !== current.issuer) return 'Issuer name differs from the next subject. Check the order.';
  try {
    const ok = await current.cert.verify({ publicKey: (next ?? current).cert.publicKey, signatureOnly: true }, crypto);
    if (ok) return next ? 'Signature matches the next public key' : 'Self-signature verified';
  } catch {
    // Local Web Crypto may lack support for this signature algorithm.
  }
  return 'Could not verify this signature on this device';
}

async function fingerprint(bytes: ArrayBuffer) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0'))
    .join(':')
    .toUpperCase();
}

export async function check(current: Certificate, next?: Certificate) {
  const [certificate, key, issuer] = await Promise.all([
    fingerprint(current.cert.rawData),
    fingerprint(current.cert.publicKey.rawData),
    checkIssuer(current, next),
  ]);
  return { certificate, key, issuer };
}
