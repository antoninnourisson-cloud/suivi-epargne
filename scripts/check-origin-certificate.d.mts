// Types de check-origin-certificate.mjs (pour son test).
import type { ConnectionOptions, TLSSocket } from 'node:tls';

export declare const SITE_HOST: string;
export declare const GITHUB_PAGES_IPS: string[];
export declare const MIN_DAYS: number;
export declare const ORIGIN_MIN_DAYS: number;
export interface Verdict {
  ok: boolean;
  message: string;
}
export interface ReadCertificate {
  validTo: string | null;
  problem: string | null;
}
/** Ouverture d'une connexion TLS (`tls.connect`), remplaçable dans les tests. */
export type Connect = (options: ConnectionOptions, onSecure: () => void) => TLSSocket;
export type Reader = (target: {
  host: string;
  address?: string;
  port?: number;
  timeoutMs?: number;
  connect?: Connect;
}) => Promise<ReadCertificate>;
export interface CheckOptions {
  read?: Reader;
  now?: Date;
  minDays?: number;
}
export declare const certificateVerdict: (
  name: string,
  cert: ReadCertificate,
  opts?: { now?: Date; minDays?: number },
) => Verdict;
export declare const readCertificate: Reader;
export declare const checkCertificate: (
  name: string,
  host: string,
  addresses: string[],
  opts?: CheckOptions,
) => Promise<Verdict>;
export declare const checkBoth: (host?: string, opts?: CheckOptions & { originMinDays?: number }) => Promise<Verdict[]>;
