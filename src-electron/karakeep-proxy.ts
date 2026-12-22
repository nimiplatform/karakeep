import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const KARAKEEP_PROXY_PREFIX = '/_karakeep_proxy';
export const INTERNAL_KARAKEEP_COMPANION_ORIGIN = 'https://karakeep.invalid';
export const KARAKEEP_CONNECTION_ID_HEADER = 'x-karakeep-connection-id';

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

const fileWriteQueues = new Map<string, Promise<void>>();

function canonicalFileQueueKey(filePath: string): string {
  const resolved = path.resolve(filePath);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function enqueueFileOperation<T>(filePath: string, task: () => Promise<T>): Promise<T> {
  const key = canonicalFileQueueKey(filePath);
  const previous = fileWriteQueues.get(key) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(task);
  const tail = next.then(
    () => undefined,
    () => undefined,
  );
  fileWriteQueues.set(key, tail);
  void tail.finally(() => {
    if (fileWriteQueues.get(key) === tail) {
      fileWriteQueues.delete(key);
    }
  });
  return next;
}

class AsyncSerialQueue {
  private tail: Promise<void> = Promise.resolve();

  run<T>(task: () => Promise<T>): Promise<T> {
    const next = this.tail.catch(() => undefined).then(task);
    this.tail = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }
}

async function writeFileAtomic(filePath: string, content: string): Promise<void> {
  await enqueueFileOperation(filePath, async () => {
    const dir = path.dirname(filePath);
    await mkdir(dir, { mode: 0o700, recursive: true });
    const tempPath = `${filePath}.tmp-${process.pid}-${randomUUID()}`;
    try {
      await writeFile(tempPath, content, { encoding: 'utf8', mode: 0o600 });
      await rename(tempPath, filePath);
    } catch (error) {
      await rm(tempPath, { force: true }).catch(() => undefined);
      throw error;
    }
  });
}

async function removeFileSerialized(filePath: string): Promise<void> {
  await enqueueFileOperation(filePath, async () => {
    await rm(filePath, { force: true });
  });
}

async function readFileSerialized(filePath: string): Promise<string> {
  return enqueueFileOperation(filePath, () => readFile(filePath, 'utf8'));
}

const BLOCKED_METADATA_HOSTS = new Set([
  '0.0.0.0',
  '100.100.100.200',
  '169.254.169.254',
  '169.254.170.2',
  '::',
  '[::]',
  '[::ffff:169.254.169.254]',
  '[::ffff:a9fe:a9fe]',
  '[::ffff:a9fe:aa02]',
  '[fd00:ec2::254]',
  'fd00:ec2::254',
  'instance-data',
  'karakeep.invalid',
  'metadata',
  'metadata.google.internal',
]);

const ALLOWED_METHODS = new Set(['DELETE', 'GET', 'HEAD', 'PATCH', 'POST', 'PUT']);
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const MAX_REDIRECT_HOPS = 3;

export const CREDENTIAL_REQUEST_HEADERS = [
  'authorization',
  'cookie',
  'x-api-key',
  'proxy-authorization',
] as const;

const FORWARDED_REQUEST_HEADERS = [
  'accept',
  'accept-language',
  'cache-control',
  'content-type',
  'if-modified-since',
  'if-none-match',
] as const;

export const CREDENTIAL_QUERY_KEYS = new Set([
  'access_token',
  'api_key',
  'apikey',
  'auth',
  'authorization',
  'key',
  'password',
  'secret',
  'session',
  'session_token',
  'token',
  'x-api-key',
  'x_api_key',
]);

const STRIPPED_RESPONSE_HEADERS = new Set([
  'clear-site-data',
  'connection',
  'content-security-policy',
  'content-security-policy-report-only',
  'keep-alive',
  'location',
  'proxy-authenticate',
  'proxy-authorization',
  'set-cookie',
  'set-cookie2',
  'strict-transport-security',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'x-frame-options',
]);

export type KarakeepReconnectReason =
  | 'legacy-plaintext-purged'
  | 'encryption-unavailable'
  | 'session-only-reconnect';

export interface KarakeepReconnectHint {
  readonly serverUrl: string;
  readonly serverLabel: string;
  readonly userName: string;
  readonly reason: KarakeepReconnectReason;
}

export interface KarakeepSecretCipher {
  readonly isAvailable: () => boolean;
  readonly encrypt: (plaintext: string) => string;
  readonly decrypt: (ciphertext: string) => string;
}

export interface KarakeepProxyHandlerOptions {
  readonly allowlist: KarakeepServerOriginAllowlist;
  readonly fetchImpl?: typeof fetch;
  readonly getActiveAuthHeaders?: (targetOrigin: string) => Record<string, string> | null;
  readonly getActiveConnectionId?: () => string | null;
  readonly getActiveServerBasePath?: (targetOrigin: string) => string | null;
  readonly rendererOrigin: string;
  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
}

export interface ParsedKarakeepProxyTarget {
  readonly targetOrigin: string;
  readonly targetUrl: URL;
  readonly canonicalPathSegments: readonly string[];
  readonly canonicalPathname: string;
}

export interface KarakeepConnectionProfile {
  readonly serverUrl: string;
  readonly serverOrigin: string;
  readonly serverLabel: string;
  readonly userId: string;
  readonly userName: string;
  readonly userEmail: string | null;
  readonly localUser: boolean;
  readonly apiKey: string;
  readonly connectedAt: string;
  readonly connectionId: string;
  readonly sessionOnly: boolean;
}

export interface PublicKarakeepConnectionProfile {
  readonly serverUrl: string;
  readonly serverOrigin: string;
  readonly serverLabel: string;
  readonly userId: string;
  readonly userName: string;
  readonly userEmail: string | null;
  readonly localUser: boolean;
  readonly connectedAt: string;
  readonly connectionId: string;
  readonly sessionOnly: boolean;
}

export interface VerifiedKarakeepConnection {
  readonly serverUrl: string;
  readonly serverOrigin: string;
  readonly serverLabel: string;
  readonly userId: string;
  readonly userName: string;
  readonly userEmail: string | null;
  readonly localUser: boolean;
}

export class KarakeepProxyValidationError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'KarakeepProxyValidationError';
    this.statusCode = statusCode;
  }
}

export function validateKarakeepApiKey(rawKey: unknown): string {
  if (typeof rawKey !== 'string') {
    throw new KarakeepProxyValidationError('Karakeep Bearer API key must be a string.');
  }
  const trimmed = rawKey.trim();
  if (!trimmed || trimmed.length > 1024 || hasControlChars(trimmed)) {
    throw new KarakeepProxyValidationError(
      'Karakeep Bearer API key is empty or contains invalid characters.',
    );
  }
  return trimmed;
}

export function toPublicConnectionProfile(
  profile: KarakeepConnectionProfile,
): PublicKarakeepConnectionProfile {
  return {
    serverUrl: profile.serverUrl,
    serverOrigin: profile.serverOrigin,
    serverLabel: profile.serverLabel,
    userId: profile.userId,
    userName: profile.userName,
    userEmail: profile.userEmail,
    localUser: profile.localUser,
    connectedAt: profile.connectedAt,
    connectionId: profile.connectionId,
    sessionOnly: profile.sessionOnly,
  };
}

export function parseCanonicalPathSegments(rawPathname: string): readonly string[] {
  if (typeof rawPathname !== 'string' || hasControlChars(rawPathname)) {
    throw new KarakeepProxyValidationError('Proxy target path contains control characters.', 400);
  }
  if (rawPathname.includes('\\')) {
    throw new KarakeepProxyValidationError('Proxy target path contains forbidden characters.', 400);
  }

  const trimmedStart = rawPathname.startsWith('/') ? rawPathname.slice(1) : rawPathname;
  if (trimmedStart === '') {
    return [];
  }

  const rawSegments = trimmedStart.split('/');
  const canonical: string[] = [];

  for (let i = 0; i < rawSegments.length; i += 1) {
    const rawSegment = rawSegments[i] ?? '';
    if (rawSegment === '') {
      if (i === rawSegments.length - 1) {
        continue;
      }
      throw new KarakeepProxyValidationError('Proxy target path contains empty segments.', 400);
    }

    if (/%2f|%5c/iu.test(rawSegment)) {
      throw new KarakeepProxyValidationError(
        'Proxy target path segment contains encoded path separators.',
        400,
      );
    }

    let decoded: string;
    try {
      decoded = decodeURIComponent(rawSegment);
    } catch {
      throw new KarakeepProxyValidationError(
        'Proxy target path segment has invalid percent-encoding.',
        400,
      );
    }

    if (decoded.includes('\0') || hasControlChars(decoded)) {
      throw new KarakeepProxyValidationError(
        'Proxy target path segment contains control characters.',
        400,
      );
    }

    if (decoded.includes('/') || decoded.includes('\\')) {
      throw new KarakeepProxyValidationError(
        'Proxy target path segment contains forbidden path separators.',
        400,
      );
    }

    if (decoded === '.' || decoded === '..') {
      throw new KarakeepProxyValidationError(
        'Proxy target path must not contain dot traversal segments.',
        400,
      );
    }

    canonical.push(decoded);
  }

  return canonical;
}

function buildCanonicalPathname(segments: readonly string[]): string {
  if (segments.length === 0) {
    return '/';
  }
  return `/${segments.map((segment) => encodeURIComponent(segment)).join('/')}`;
}

export class KarakeepServerOriginAllowlist {
  private readonly origins = new Set<string>();
  private readonly storageFilePath: null | string;
  private readonly queue = new AsyncSerialQueue();

  constructor(storageFilePath: null | string = null, initialUrls: readonly string[] = []) {
    this.storageFilePath = storageFilePath;
    for (const rawUrl of initialUrls) {
      try {
        this.origins.add(validateKarakeepServerOrigin(rawUrl));
      } catch {
        // Ignore invalid initial entries.
      }
    }
  }

  async allowOrigin(rawUrl: string): Promise<string> {
    return this.queue.run(async () => {
      const canonical = validateKarakeepServerOrigin(rawUrl);
      if (!this.origins.has(canonical)) {
        this.origins.add(canonical);
        try {
          await this.persist();
        } catch (error) {
          this.origins.delete(canonical);
          throw error;
        }
      }
      return canonical;
    });
  }

  async clear(): Promise<void> {
    return this.queue.run(async () => {
      this.origins.clear();
      await this.persist();
    });
  }

  isAllowed(origin: string): boolean {
    try {
      const canonical = validateKarakeepServerOrigin(origin);
      return this.origins.has(canonical);
    } catch {
      return false;
    }
  }

  list(): readonly string[] {
    return [...this.origins].sort();
  }

  async load(): Promise<void> {
    return this.queue.run(async () => {
      if (!this.storageFilePath) {
        return;
      }
      try {
        const raw = await readFileSerialized(this.storageFilePath);
        const parsed = JSON.parse(raw) as { origins?: unknown };
        if (!Array.isArray(parsed?.origins)) {
          this.origins.clear();
          return;
        }
        this.origins.clear();
        for (const item of parsed.origins) {
          if (typeof item !== 'string') {
            continue;
          }
          try {
            this.origins.add(validateKarakeepServerOrigin(item));
          } catch {
            // Skip invalid or retired origins.
          }
        }
      } catch {
        this.origins.clear();
      }
    });
  }

  async syncOrigins(rawUrls: readonly string[]): Promise<readonly string[]> {
    return this.queue.run(async () => {
      const next = new Set<string>();
      for (const item of rawUrls) {
        if (typeof item !== 'string' || !item.trim()) {
          continue;
        }
        next.add(validateKarakeepServerOrigin(item));
      }
      this.origins.clear();
      for (const origin of next) {
        this.origins.add(origin);
      }
      await this.persist();
      return this.list();
    });
  }

  private async persist(): Promise<void> {
    if (!this.storageFilePath) {
      return;
    }
    await writeFileAtomic(
      this.storageFilePath,
      `${JSON.stringify({ origins: this.list() }, null, 2)}\n`,
    );
  }
}

interface StoredConnectionFilePayload {
  readonly serverUrl?: unknown;
  readonly serverLabel?: unknown;
  readonly userId?: unknown;
  readonly userName?: unknown;
  readonly userEmail?: unknown;
  readonly localUser?: unknown;
  readonly apiKey?: unknown;
  readonly apiKeyEncrypted?: unknown;
  readonly connectedAt?: unknown;
}

export class KarakeepConnectionStore {
  private current: KarakeepConnectionProfile | null = null;
  private reconnectHint: KarakeepReconnectHint | null = null;
  private readonly storageFilePath: null | string;
  private readonly allowlist: KarakeepServerOriginAllowlist;
  private readonly cipher?: KarakeepSecretCipher;
  private readonly queue = new AsyncSerialQueue();

  constructor(
    storageFilePath: null | string,
    allowlist: KarakeepServerOriginAllowlist,
    cipher?: KarakeepSecretCipher,
  ) {
    this.storageFilePath = storageFilePath;
    this.allowlist = allowlist;
    this.cipher = cipher;
  }

  get(): KarakeepConnectionProfile | null {
    return this.current;
  }

  getPublicProfile(): PublicKarakeepConnectionProfile | null {
    return this.current ? toPublicConnectionProfile(this.current) : null;
  }

  getReconnectHint(): KarakeepReconnectHint | null {
    return this.reconnectHint;
  }

  getActiveConnectionId(): string | null {
    return this.current?.connectionId ?? null;
  }

  getBasePathnameForOrigin(targetOrigin: string): string | null {
    if (!this.current) {
      return null;
    }
    try {
      const canonical = validateKarakeepServerOrigin(targetOrigin);
      if (canonical !== this.current.serverOrigin) {
        return null;
      }
      return new URL(this.current.serverUrl).pathname;
    } catch {
      return null;
    }
  }

  getAuthHeadersForOrigin(targetOrigin: string): Record<string, string> | null {
    if (!this.current || !this.current.apiKey) {
      return null;
    }
    try {
      const canonical = validateKarakeepServerOrigin(targetOrigin);
      if (canonical !== this.current.serverOrigin) {
        return null;
      }
      return {
        authorization: `Bearer ${this.current.apiKey}`,
      };
    } catch {
      return null;
    }
  }

  private async writeDiskPayload(payload: Record<string, unknown>): Promise<void> {
    if (!this.storageFilePath) {
      return;
    }
    await writeFileAtomic(this.storageFilePath, `${JSON.stringify(payload, null, 2)}\n`);
  }

  async load(): Promise<KarakeepConnectionProfile | null> {
    return this.queue.run(async () => {
      if (!this.storageFilePath) {
        await this.allowlist.syncOrigins(this.current ? [this.current.serverOrigin] : []);
        return this.current;
      }

      let raw: string;
      try {
        raw = await readFileSerialized(this.storageFilePath);
      } catch {
        this.current = null;
        this.reconnectHint = null;
        await this.allowlist.syncOrigins([]);
        return null;
      }

      try {
        const parsed = JSON.parse(raw) as StoredConnectionFilePayload;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new KarakeepProxyValidationError('Stored connection profile must be an object.');
        }

        const serverUrl = normalizeKarakeepServerUrl(
          typeof parsed.serverUrl === 'string' ? parsed.serverUrl : '',
        );
        const serverOrigin = new URL(serverUrl).origin;
        const userId = typeof parsed.userId === 'string' ? parsed.userId.trim() : '';
        if (!userId || hasControlChars(userId)) {
          throw new KarakeepProxyValidationError('Stored Karakeep userId is invalid.');
        }

        const serverLabel =
          typeof parsed.serverLabel === 'string' && parsed.serverLabel.trim()
            ? parsed.serverLabel.trim().slice(0, 160)
            : new URL(serverOrigin).host;
        const userName =
          typeof parsed.userName === 'string' && parsed.userName.trim()
            ? parsed.userName.trim().slice(0, 120)
            : 'Karakeep User';
        const userEmail =
          typeof parsed.userEmail === 'string' && parsed.userEmail.trim()
            ? parsed.userEmail.trim().slice(0, 160)
            : null;
        const localUser = Boolean(parsed.localUser);
        const connectedAt =
          typeof parsed.connectedAt === 'string' && parsed.connectedAt.trim()
            ? parsed.connectedAt.trim()
            : new Date().toISOString();

        const hasLegacyPlaintext =
          typeof parsed.apiKey === 'string' && parsed.apiKey.trim().length > 0;
        const hasPlaintextField = 'apiKey' in parsed;
        const hasEncryptedField =
          typeof parsed.apiKeyEncrypted === 'string' && parsed.apiKeyEncrypted.trim().length > 0;

        let decryptedApiKey: string | null = null;
        if (hasEncryptedField && this.cipher?.isAvailable()) {
          try {
            decryptedApiKey = validateKarakeepApiKey(
              this.cipher.decrypt((parsed.apiKeyEncrypted as string).trim()),
            );
          } catch {
            decryptedApiKey = null;
          }
        }

        if (decryptedApiKey) {
          if (hasLegacyPlaintext || hasPlaintextField) {
            await this.writeDiskPayload({
              serverUrl,
              serverLabel,
              userId,
              userName,
              userEmail,
              localUser,
              apiKeyEncrypted: (parsed.apiKeyEncrypted as string).trim(),
              connectedAt,
            });
          }
          this.current = {
            serverUrl,
            serverOrigin,
            serverLabel,
            userId,
            userName,
            userEmail,
            localUser,
            apiKey: decryptedApiKey,
            connectedAt,
            connectionId: randomUUID(),
            sessionOnly: false,
          };
          this.reconnectHint = null;
          await this.allowlist.syncOrigins([serverOrigin]);
          return this.current;
        }

        // Fail closed: NEVER accept plaintext apiKey from disk. Purge legacy plaintext immediately.
        this.current = null;
        if (hasLegacyPlaintext || hasPlaintextField) {
          await this.writeDiskPayload({
            serverUrl,
            serverLabel,
            userId,
            userName,
            userEmail,
            localUser,
            ...(hasEncryptedField
              ? { apiKeyEncrypted: (parsed.apiKeyEncrypted as string).trim() }
              : {}),
            connectedAt,
          });
          this.reconnectHint = {
            serverUrl,
            serverLabel,
            userName,
            reason: 'legacy-plaintext-purged',
          };
        } else if (hasEncryptedField) {
          this.reconnectHint = {
            serverUrl,
            serverLabel,
            userName,
            reason: 'encryption-unavailable',
          };
        } else {
          this.reconnectHint = {
            serverUrl,
            serverLabel,
            userName,
            reason: 'session-only-reconnect',
          };
        }

        await this.allowlist.syncOrigins([]);
        return null;
      } catch {
        if (raw.includes('apiKey')) {
          await removeFileSerialized(this.storageFilePath).catch(() => undefined);
        }
        this.current = null;
        this.reconnectHint = null;
        await this.allowlist.syncOrigins([]);
        return null;
      }
    });
  }

  async save(input: Partial<KarakeepConnectionProfile>): Promise<KarakeepConnectionProfile> {
    return this.queue.run(async () => {
      const validated = validateConnectionProfileInput(input);

      let encryptedApiKey: string | null = null;
      if (this.cipher?.isAvailable()) {
        try {
          const candidate = this.cipher.encrypt(validated.apiKey);
          if (typeof candidate === 'string' && candidate.trim()) {
            encryptedApiKey = candidate.trim();
          }
        } catch {
          encryptedApiKey = null;
        }
      }
      const sessionOnly = encryptedApiKey === null;

      const next: KarakeepConnectionProfile = {
        ...validated,
        connectionId: randomUUID(),
        sessionOnly,
      };

      if (this.storageFilePath) {
        // Never write apiKey in plaintext to disk. When OS safeStorage encryption is
        // unavailable, persist only non-sensitive server metadata (overwriting any stale
        // legacy plaintext key) and keep the API key strictly in session-only memory.
        await this.writeDiskPayload({
          serverUrl: next.serverUrl,
          serverLabel: next.serverLabel,
          userId: next.userId,
          userName: next.userName,
          userEmail: next.userEmail,
          localUser: next.localUser,
          ...(encryptedApiKey ? { apiKeyEncrypted: encryptedApiKey } : {}),
          connectedAt: next.connectedAt,
        });
      }

      this.current = next;
      this.reconnectHint = null;
      await this.allowlist.syncOrigins([next.serverOrigin]);
      return next;
    });
  }

  async clear(): Promise<void> {
    return this.queue.run(async () => {
      this.current = null;
      this.reconnectHint = null;
      await this.allowlist.clear();
      if (this.storageFilePath) {
        await removeFileSerialized(this.storageFilePath);
      }
    });
  }
}

export function validateConnectionProfileInput(
  input: Partial<KarakeepConnectionProfile> | null | undefined,
): KarakeepConnectionProfile {
  if (!input || typeof input !== 'object') {
    throw new KarakeepProxyValidationError('Connection profile must be an object.');
  }
  const serverUrl = normalizeKarakeepServerUrl(String(input.serverUrl ?? ''));
  const serverOrigin = validateKarakeepServerOrigin(serverUrl);
  const userId = typeof input.userId === 'string' ? input.userId.trim() : '';
  const apiKey = validateKarakeepApiKey(input.apiKey);
  const serverLabel =
    typeof input.serverLabel === 'string' && input.serverLabel.trim()
      ? input.serverLabel.trim().slice(0, 160)
      : new URL(serverOrigin).host;
  const userName =
    typeof input.userName === 'string' && input.userName.trim()
      ? input.userName.trim().slice(0, 120)
      : 'Karakeep User';
  const userEmail =
    typeof input.userEmail === 'string' && input.userEmail.trim()
      ? input.userEmail.trim().slice(0, 160)
      : null;
  const localUser = Boolean(input.localUser);
  const connectedAt =
    typeof input.connectedAt === 'string' && input.connectedAt.trim()
      ? input.connectedAt.trim()
      : new Date().toISOString();

  if (!userId || hasControlChars(userId)) {
    throw new KarakeepProxyValidationError('Karakeep userId is required.');
  }

  return {
    serverUrl,
    serverOrigin,
    serverLabel,
    userId,
    userName,
    userEmail,
    localUser,
    apiKey,
    connectedAt,
    connectionId:
      typeof input.connectionId === 'string' && input.connectionId.trim()
        ? input.connectionId.trim()
        : randomUUID(),
    sessionOnly: Boolean(input.sessionOnly),
  };
}

export function normalizeKarakeepServerUrl(rawUrl: string): string {
  const origin = validateKarakeepServerOrigin(rawUrl);
  const parsed = new URL(rawUrl.trim());
  if (parsed.search || parsed.hash) {
    throw new KarakeepProxyValidationError(
      'Karakeep server URL must not contain query parameters or hash fragments.',
    );
  }
  const canonicalSegments = parseCanonicalPathSegments(parsed.pathname);
  const trimmedSegments =
    canonicalSegments.length >= 2
    && canonicalSegments[canonicalSegments.length - 2]?.toLowerCase() === 'api'
    && canonicalSegments[canonicalSegments.length - 1]?.toLowerCase() === 'v1'
      ? canonicalSegments.slice(0, -2)
      : canonicalSegments;
  const subpath = trimmedSegments.length > 0 ? buildCanonicalPathname(trimmedSegments) : '';
  return `${origin}${subpath}`;
}

export function encodeKarakeepProxyBaseUrl(rawServerUrl: string, proxyOrigin: string): string {
  const trimmed = rawServerUrl.trim();
  const normalizedProxyOrigin = new URL(proxyOrigin).origin;
  const existingPrefix = `${normalizedProxyOrigin}${KARAKEEP_PROXY_PREFIX}/`;
  if (trimmed.startsWith(existingPrefix)) {
    return trimmed.replace(/\/+$/u, '');
  }

  const normalizedServer = normalizeKarakeepServerUrl(trimmed);
  const parsed = new URL(normalizedServer);
  const scheme = parsed.protocol === 'https:' ? 'https' : 'http';
  const hostSegment = parsed.hostname.includes(':')
    ? encodeURIComponent(parsed.host)
    : parsed.host;
  const cleanSubpath = parsed.pathname.replace(/\/+$/u, '');
  const subpath = cleanSubpath === '/' ? '' : cleanSubpath;

  return `${normalizedProxyOrigin}${KARAKEEP_PROXY_PREFIX}/${scheme}/${hostSegment}${subpath}`;
}

function stripCrossOriginQueryCredentials(sourceUrl: URL, targetUrl: URL): void {
  const sourceValues = new Map<string, Set<string>>();
  for (const [key, value] of sourceUrl.searchParams.entries()) {
    const lower = key.toLowerCase();
    if (!CREDENTIAL_QUERY_KEYS.has(lower)) {
      continue;
    }
    let values = sourceValues.get(lower);
    if (!values) {
      values = new Set<string>();
      sourceValues.set(lower, values);
    }
    values.add(value);
  }

  const keysToDelete: string[] = [];
  for (const [key, value] of targetUrl.searchParams.entries()) {
    const lower = key.toLowerCase();
    if (CREDENTIAL_QUERY_KEYS.has(lower) || sourceValues.get(lower)?.has(value)) {
      keysToDelete.push(key);
    }
  }
  for (const key of keysToDelete) {
    targetUrl.searchParams.delete(key);
  }
}

export async function handleKarakeepProxyRequest(
  request: Request,
  options: KarakeepProxyHandlerOptions,
): Promise<Response> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const secFetchSite = request.headers.get('sec-fetch-site');
  const requestOrigin = request.headers.get('origin');

  if (
    secFetchSite === 'cross-site'
    || (requestOrigin !== null && requestOrigin !== options.rendererOrigin)
  ) {
    return Response.json(
      { error: 'Cross-origin access to Karakeep proxy is forbidden.' },
      { status: 403 },
    );
  }

  const method = request.method.toUpperCase();
  if (method === 'OPTIONS') {
    return new Response(null, { status: 204 });
  }
  if (!ALLOWED_METHODS.has(method)) {
    return Response.json({ error: `Unsupported HTTP method: ${method}` }, { status: 405 });
  }

  let parsedTarget: ParsedKarakeepProxyTarget;
  try {
    parsedTarget = parseKarakeepProxyRequestUrl(new URL(request.url));
  } catch (error) {
    const status = error instanceof KarakeepProxyValidationError ? error.statusCode : 400;
    const message = error instanceof Error ? error.message : 'Invalid Karakeep proxy URL.';
    return Response.json({ error: message }, { status });
  }

  if (!options.allowlist.isAllowed(parsedTarget.targetOrigin)) {
    return Response.json(
      { error: 'Target Karakeep server origin is not authorized in Karakeep Companion.' },
      { status: 403 },
    );
  }

  const isMutatingMethod = method !== 'GET' && method !== 'HEAD';
  const expectedConnectionId = request.headers.get(KARAKEEP_CONNECTION_ID_HEADER);
  if (options.getActiveConnectionId && (isMutatingMethod || expectedConnectionId !== null)) {
    const activeConnectionId = options.getActiveConnectionId();
    if (
      !activeConnectionId
      || !expectedConnectionId
      || expectedConnectionId !== activeConnectionId
    ) {
      return Response.json(
        {
          error:
            'Karakeep server connection changed or was disconnected. Refresh before retrying.',
        },
        { status: 409 },
      );
    }
  }

  const activeHeaders = options.getActiveAuthHeaders?.(parsedTarget.targetOrigin) ?? null;
  if (!activeHeaders) {
    return Response.json(
      {
        error:
          'No active Karakeep server credentials are available for this origin. Connect to your Karakeep server first.',
      },
      { status: 401 },
    );
  }

  const configuredBasePathname = options.getActiveServerBasePath
    ? options.getActiveServerBasePath(parsedTarget.targetOrigin)
    : '/';
  if (configuredBasePathname === null) {
    return Response.json(
      { error: 'Target Karakeep server origin does not match the active server configuration.' },
      { status: 403 },
    );
  }
  const baseSegments = parseCanonicalPathSegments(configuredBasePathname);
  const matchesBasePath =
    parsedTarget.canonicalPathSegments.length >= baseSegments.length
    && baseSegments.every((seg, idx) => parsedTarget.canonicalPathSegments[idx] === seg);
  if (!matchesBasePath) {
    return Response.json(
      { error: 'Target request path is outside the configured Karakeep server base path.' },
      { status: 403 },
    );
  }

  const forwardedHeaders = new Headers();
  for (const headerName of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(headerName);
    if (value && !hasControlChars(value)) {
      forwardedHeaders.set(headerName, value);
    }
  }

  let injectedCredentialHeader = false;
  for (const [key, value] of Object.entries(activeHeaders)) {
    const trimmed = typeof value === 'string' ? value.trim() : '';
    if (trimmed && !hasControlChars(trimmed)) {
      forwardedHeaders.set(key, trimmed);
      const lower = key.toLowerCase();
      if (lower === 'authorization' || lower === 'x-api-key') {
        injectedCredentialHeader = true;
      }
    }
  }
  if (!injectedCredentialHeader) {
    return Response.json(
      {
        error:
          'Active Karakeep server credentials are missing or invalid. Reconnect to your Karakeep server.',
      },
      { status: 401 },
    );
  }

  const signals: AbortSignal[] = [request.signal];
  if (options.signal) {
    signals.push(options.signal);
  }
  if (options.timeoutMs && options.timeoutMs > 0) {
    signals.push(AbortSignal.timeout(options.timeoutMs));
  }
  const combinedSignal = signals.length === 1 ? signals[0] : AbortSignal.any(signals);

  const hasBody = method !== 'GET' && method !== 'HEAD';
  const bufferedBody = hasBody && request.body ? await request.arrayBuffer() : undefined;

  let currentUrl = parsedTarget.targetUrl;
  let currentMethod = method;
  let currentBody = bufferedBody;
  let upstream: Response | undefined;

  try {
    for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop += 1) {
      upstream = await fetchImpl(currentUrl, {
        headers: forwardedHeaders,
        method: currentMethod,
        ...(currentBody !== undefined && currentMethod !== 'GET' && currentMethod !== 'HEAD'
          ? { body: currentBody }
          : {}),
        redirect: 'manual',
        signal: combinedSignal,
      });

      if (!REDIRECT_STATUSES.has(upstream.status)) {
        break;
      }

      const locationHeader = upstream.headers.get('location');
      void upstream.body?.cancel().catch(() => undefined);

      if (!locationHeader || hop === MAX_REDIRECT_HOPS) {
        return Response.json(
          { error: 'Upstream Karakeep server returned an invalid or excessive redirect.' },
          { status: 502 },
        );
      }

      let nextUrl: URL;
      let canonicalNextSegments: readonly string[];
      try {
        if (hasControlChars(locationHeader)) {
          throw new KarakeepProxyValidationError(
            'Upstream redirect target contains control characters.',
            403,
          );
        }
        nextUrl = new URL(locationHeader, currentUrl);
        if (nextUrl.username || nextUrl.password) {
          throw new KarakeepProxyValidationError(
            'Upstream redirect target must not embed credentials.',
            403,
          );
        }
        validateKarakeepServerOrigin(nextUrl.href);
        canonicalNextSegments = parseCanonicalPathSegments(nextUrl.pathname);
        nextUrl.pathname = buildCanonicalPathname(canonicalNextSegments);
      } catch (error) {
        const status = error instanceof KarakeepProxyValidationError ? error.statusCode : 403;
        return Response.json(
          { error: 'Upstream redirect target was blocked by security policy.' },
          { status },
        );
      }

      if (!options.allowlist.isAllowed(nextUrl.origin)) {
        return Response.json(
          { error: 'Upstream redirect to an unconfigured server origin is forbidden.' },
          { status: 403 },
        );
      }

      if (nextUrl.origin === parsedTarget.targetOrigin) {
        const activeBasePathname = options.getActiveServerBasePath
          ? options.getActiveServerBasePath(nextUrl.origin)
          : configuredBasePathname;
        if (activeBasePathname === null) {
          return Response.json(
            {
              error:
                'Target Karakeep server origin does not match the active server configuration.',
            },
            { status: 403 },
          );
        }
        const activeBaseSegments = parseCanonicalPathSegments(activeBasePathname);
        if (activeBaseSegments.length > 0) {
          const nextMatchesBasePath =
            canonicalNextSegments.length >= activeBaseSegments.length
            && activeBaseSegments.every((seg, idx) => canonicalNextSegments[idx] === seg);
          if (!nextMatchesBasePath) {
            return Response.json(
              {
                error:
                  'Upstream redirect target is outside the configured Karakeep server base path.',
              },
              { status: 403 },
            );
          }
        }
      }

      if (
        upstream.status === 303
        || ((upstream.status === 301 || upstream.status === 302) && currentMethod === 'POST')
      ) {
        currentMethod = 'GET';
        currentBody = undefined;
        forwardedHeaders.delete('content-type');
      }

      if (nextUrl.origin !== currentUrl.origin) {
        if (currentBody !== undefined || (currentMethod !== 'GET' && currentMethod !== 'HEAD')) {
          return Response.json(
            { error: 'Upstream cross-origin redirect with request body is forbidden.' },
            { status: 403 },
          );
        }
        for (const headerName of CREDENTIAL_REQUEST_HEADERS) {
          forwardedHeaders.delete(headerName);
        }
        stripCrossOriginQueryCredentials(currentUrl, nextUrl);
      }
      currentUrl = nextUrl;
    }
  } catch (error) {
    if (combinedSignal?.aborted) {
      return new Response(null, { status: 499 });
    }
    return Response.json(
      {
        error:
          error instanceof Error
            ? `Unable to reach Karakeep server: ${error.message}`
            : 'Unable to reach Karakeep server.',
      },
      { status: 502 },
    );
  }

  if (!upstream) {
    return Response.json({ error: 'No response from Karakeep server.' }, { status: 502 });
  }

  const hadContentEncoding = upstream.headers.has('content-encoding');
  const responseHeaders = new Headers();
  upstream.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (STRIPPED_RESPONSE_HEADERS.has(lower) || lower.startsWith('access-control-')) {
      return;
    }
    if (hadContentEncoding && (lower === 'content-encoding' || lower === 'content-length')) {
      return;
    }
    responseHeaders.set(key, value);
  });

  responseHeaders.set('x-content-type-options', 'nosniff');
  if (!isAssetMediaContentType(responseHeaders.get('content-type'))) {
    responseHeaders.set('content-security-policy', "sandbox; default-src 'none'");
  }

  const statusWithoutBody =
    upstream.status === 204 || upstream.status === 205 || upstream.status === 304;

  return new Response(statusWithoutBody ? null : upstream.body, {
    headers: responseHeaders,
    status: upstream.status,
  });
}

export async function verifyKarakeepServerConnection(options: {
  readonly serverUrl: string;
  readonly apiKey: string;
  readonly fetchImpl?: typeof fetch;
  readonly timeoutMs?: number;
}): Promise<VerifiedKarakeepConnection> {
  const serverUrl = normalizeKarakeepServerUrl(options.serverUrl);
  const serverOrigin = new URL(serverUrl).origin;
  const apiKey = validateKarakeepApiKey(options.apiKey);
  const serverBasePathname = new URL(serverUrl).pathname;

  const allowlist = new KarakeepServerOriginAllowlist(null, [serverOrigin]);
  const proxyBase = encodeKarakeepProxyBaseUrl(serverUrl, INTERNAL_KARAKEEP_COMPANION_ORIGIN);
  const response = await handleKarakeepProxyRequest(
    new Request(`${proxyBase}/api/v1/users/me`, {
      headers: {
        accept: 'application/json',
        origin: INTERNAL_KARAKEEP_COMPANION_ORIGIN,
      },
      method: 'GET',
    }),
    {
      allowlist,
      fetchImpl: options.fetchImpl,
      getActiveAuthHeaders: (origin) =>
        origin === serverOrigin ? { authorization: `Bearer ${apiKey}` } : null,
      getActiveServerBasePath: (origin) =>
        origin === serverOrigin ? serverBasePathname : null,
      rendererOrigin: INTERNAL_KARAKEEP_COMPANION_ORIGIN,
      timeoutMs: options.timeoutMs ?? 15_000,
    },
  );

  if (!response.ok) {
    const detail = await readErrorSummary(response);
    throw new KarakeepProxyValidationError(
      response.status === 401 || response.status === 403
        ? `Karakeep server rejected credentials (HTTP ${response.status})${detail ? `: ${detail}` : ''}.`
        : `Karakeep verification failed (HTTP ${response.status})${detail ? `: ${detail}` : ''}.`,
      response.status,
    );
  }

  const user = (await safeReadJson(response)) as {
    id?: unknown;
    name?: unknown;
    email?: unknown;
    localUser?: unknown;
  } | null;

  const userId = typeof user?.id === 'string' ? user.id.trim() : '';
  if (!userId || hasControlChars(userId)) {
    throw new KarakeepProxyValidationError(
      'Unexpected response from Karakeep /api/v1/users/me.',
      502,
    );
  }

  const userEmail =
    typeof user?.email === 'string' && user.email.trim() ? user.email.trim().slice(0, 160) : null;
  const userName =
    typeof user?.name === 'string' && user.name.trim()
      ? user.name.trim().slice(0, 120)
      : userEmail ?? 'Karakeep User';

  return {
    serverUrl,
    serverOrigin,
    serverLabel: new URL(serverOrigin).host,
    userId,
    userName,
    userEmail,
    localUser: Boolean(user?.localUser),
  };
}

export function isKarakeepProxyPathname(pathname: string): boolean {
  return pathname === KARAKEEP_PROXY_PREFIX || pathname.startsWith(`${KARAKEEP_PROXY_PREFIX}/`);
}

export function parseKarakeepProxyRequestUrl(requestUrl: URL): ParsedKarakeepProxyTarget {
  const rawHref = requestUrl.href;
  if (hasControlChars(rawHref)) {
    throw new KarakeepProxyValidationError('Proxy request URL contains control characters.');
  }

  const prefixWithSlash = `${KARAKEEP_PROXY_PREFIX}/`;
  if (!requestUrl.pathname.startsWith(prefixWithSlash)) {
    throw new KarakeepProxyValidationError('Invalid Karakeep proxy path prefix.');
  }

  const remainder = requestUrl.pathname.slice(prefixWithSlash.length);
  const segments = remainder.split('/');
  const schemeSegment = segments[0] ?? '';
  const rawHostSegment = segments[1] ?? '';

  if (schemeSegment !== 'http' && schemeSegment !== 'https') {
    throw new KarakeepProxyValidationError('Proxy scheme segment must be http or https.');
  }
  if (!rawHostSegment) {
    throw new KarakeepProxyValidationError('Proxy target host segment is missing.');
  }

  let decodedHost: string;
  try {
    decodedHost = decodeURIComponent(rawHostSegment);
  } catch {
    throw new KarakeepProxyValidationError(
      'Proxy target host segment has invalid percent-encoding.',
    );
  }

  if (!decodedHost || hasControlChars(decodedHost) || /[\\/?#@\s]/u.test(decodedHost)) {
    throw new KarakeepProxyValidationError(
      'Proxy target host segment contains forbidden characters.',
    );
  }

  let candidateBase: URL;
  try {
    candidateBase = new URL(`${schemeSegment}://${decodedHost}`);
  } catch {
    throw new KarakeepProxyValidationError('Proxy target host is not a valid origin.');
  }

  if (
    candidateBase.host.toLowerCase() !== decodedHost.toLowerCase()
    || candidateBase.pathname !== '/'
  ) {
    throw new KarakeepProxyValidationError(
      'Proxy target host failed canonical host verification.',
    );
  }

  const targetOrigin = validateKarakeepServerOrigin(candidateBase.origin);
  const restSegments = segments.slice(2);
  const rawRestPath = restSegments.length > 0 ? `/${restSegments.join('/')}` : '/';
  const canonicalPathSegments = parseCanonicalPathSegments(rawRestPath);
  const canonicalPathname = buildCanonicalPathname(canonicalPathSegments);

  const targetUrl = new URL(targetOrigin);
  targetUrl.pathname = canonicalPathname;
  targetUrl.search = requestUrl.search;

  if (targetUrl.origin !== targetOrigin) {
    throw new KarakeepProxyValidationError('Resolved target URL escaped target origin.');
  }

  return { targetOrigin, targetUrl, canonicalPathSegments, canonicalPathname };
}

export function validateKarakeepServerOrigin(rawUrl: string): string {
  if (typeof rawUrl !== 'string') {
    throw new KarakeepProxyValidationError('Karakeep server URL must be a string.');
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048 || hasControlChars(trimmed)) {
    throw new KarakeepProxyValidationError(
      'Karakeep server URL is empty or contains invalid characters.',
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new KarakeepProxyValidationError(
      'Karakeep server URL must be a valid absolute HTTP(S) URL.',
    );
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new KarakeepProxyValidationError(
      'Only http:// and https:// Karakeep server URLs are allowed.',
    );
  }

  if (parsed.username || parsed.password) {
    throw new KarakeepProxyValidationError('Karakeep server URL must not embed credentials.');
  }

  if (isBlockedHostname(parsed.hostname)) {
    throw new KarakeepProxyValidationError(
      `Karakeep server host "${parsed.hostname}" is blocked by security policy.`,
      403,
    );
  }

  if (isKarakeepProxyPathname(parsed.pathname)) {
    throw new KarakeepProxyValidationError(
      'Karakeep server URL cannot target the local proxy path.',
    );
  }

  return parsed.origin;
}

function isBlockedHostname(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase();
  if (!normalized) {
    return true;
  }
  if (BLOCKED_METADATA_HOSTS.has(normalized)) {
    return true;
  }
  if (normalized.endsWith('.invalid')) {
    return true;
  }
  if (normalized.startsWith('169.254.')) {
    return true;
  }
  if (
    normalized.startsWith('[fe80:')
    || normalized.startsWith('fe80:')
    || normalized.startsWith('[::ffff:a9fe:')
  ) {
    return true;
  }
  return false;
}

function isAssetMediaContentType(contentType: null | string): boolean {
  if (!contentType) {
    return false;
  }
  const lower = contentType.trim().toLowerCase();
  return (
    lower.startsWith('image/')
    || lower.startsWith('audio/')
    || lower.startsWith('video/')
    || lower === 'application/pdf'
  );
}

async function safeReadJson(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

async function readErrorSummary(res: Response): Promise<string> {
  try {
    const text = (await res.text()).trim();
    if (!text) return '';
    try {
      const parsed = JSON.parse(text) as { message?: unknown; error?: unknown };
      if (typeof parsed.message === 'string' && parsed.message.trim()) {
        return parsed.message.trim().slice(0, 200);
      }
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        return parsed.error.trim().slice(0, 200);
      }
    } catch {
      // Not JSON; fall back to plain text summary.
    }
    return text.slice(0, 200);
  } catch {
    return '';
  }
}
