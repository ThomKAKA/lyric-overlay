import { createHash, randomBytes } from 'node:crypto';

export function base64Url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function makeVerifier(): string {
  return base64Url(randomBytes(64));
}

export function challengeFor(verifier: string): string {
  return base64Url(createHash('sha256').update(verifier).digest());
}
