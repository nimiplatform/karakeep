import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const KARAKEEP_PROXY_PREFIX = '/_karakeep_proxy';

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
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

export const CREDENTIAL_REQUEST_HEADERS = ['authorization', 'cookie'] as const;

const FORWARDED_REQUEST_HEADERS = [
  'accept',
  'accept-language',
  ...CREDENTIAL_REQUEST_HEADERS,
  'cache-control',
  'content-type',
  'if-modified-since',
  'if-none-match',
] as const;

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

export interface KarakeepProxyHandlerOptions {
  readonly allowlist: KarakeepServerOriginAllowlist;
  readonly fetchImpl?: typeof fetch;
  readonly getActiveAuthHeaders?: (targetOrigin: string) => Record<string, string> | null;
  readonly rendererOrigin: string;
  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
}

export interface ParsedKarakeepProxyTarget {
  readonly targetOrigin: string;
  readonly targetUrl: URL;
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
}

export class KarakeepProxyValidationError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'KarakeepProxyValidationError';
    this.statusCode = statusCode;
  }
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
  };
}

export class KarakeepServerOriginAllowlist {
  private readonly origins = new Set<string>();
  private readonly storageFilePath: null | string;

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
    const canonical = validateKarakeepServerOrigin(rawUrl);
    if (!this.origins.has(canonical)) {
      this.origins.add(canonical);
      await this.persist();
    }
    return canonical;
  }

  async clear(): Promise<void> {
    this.origins.clear();
    await this.persist();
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
    if (!this.storageFilePath) {
      return;
    }
    try {
      const raw = await readFile(this.storageFilePath, 'utf8');
      const parsed = JSON.parse(raw) as { origins?: unknown };
      if (!Array.isArray(parsed?.origins)) {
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
      // Allowlist file does not exist yet on fresh install.
    }
  }

  async syncOrigins(rawUrls: readonly string[]): Promise<readonly string[]> {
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
  }

  private async persist(): Promise<void> {
    if (!this.storageFilePath) {
      return;
    }
    const dir = path.dirname(this.storageFilePath);
    await mkdir(dir, { mode: 0o700, recursive: true });
    await writeFile(
      this.storageFilePath,
      `${JSON.stringify({ origins: this.list() }, null, 2)}\n`,
      { encoding: 'utf8', mode: 0o600 },
    );
  }
}

export class KarakeepConnectionStore {
  private current: KarakeepConnectionProfile | null = null;
  private readonly storageFilePath: null | string;
  private readonly allowlist: KarakeepServerOriginAllowlist;

  constructor(
    storageFilePath: null | string,
    allowlist: KarakeepServerOriginAllowlist,
  ) {
    this.storageFilePath = storageFilePath;
    this.allowlist = allowlist;
  }

  get(): KarakeepConnectionProfile | null {
    return this.current;
  }

  getPublicProfile(): PublicKarakeepConnectionProfile | null {
    return this.current ? toPublicConnectionProfile(this.current) : null;
  }

  getAuthHeadersForOrigin(targetOrigin: string): Record<string, string> | null {
    if (!this.current || !this.current.apiKey) {
      return null;
    }
    if (this.current.serverOrigin !== targetOrigin) {
      return null;
    }
    return {
      authorization: `Bearer ${this.current.apiKey}`,
    };
  }

  async load(): Promise<KarakeepConnectionProfile | null> {
    if (!this.storageFilePath) {
      return this.current;
    }
    try {
      const raw = await readFile(this.storageFilePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<KarakeepConnectionProfile> | null;
      const validated = validateConnectionProfileInput(parsed);
      this.current = validated;
      await this.allowlist.syncOrigins([validated.serverOrigin]);
      return validated;
    } catch {
      this.current = null;
      return null;
    }
  }

  async save(input: Partial<KarakeepConnectionProfile>): Promise<KarakeepConnectionProfile> {
    const validated = validateConnectionProfileInput(input);
    this.current = validated;
    await this.allowlist.syncOrigins([validated.serverOrigin]);
    if (this.storageFilePath) {
      const dir = path.dirname(this.storageFilePath);
      await mkdir(dir, { mode: 0o700, recursive: true });
      await writeFile(
        this.storageFilePath,
        `${JSON.stringify(validated, null, 2)}\n`,
        { encoding: 'utf8', mode: 0o600 },
      );
    }
    return validated;
  }

  async clear(): Promise<void> {
    this.current = null;
    await this.allowlist.clear();
    if (this.storageFilePath) {
      await rm(this.storageFilePath, { force: true });
    }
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
  const apiKey = typeof input.apiKey === 'string' ? input.apiKey.trim() : '';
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
  if (!apiKey || hasControlChars(apiKey)) {
    throw new KarakeepProxyValidationError('Karakeep Bearer API key is required.');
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
  let cleanSubpath = parsed.pathname.replace(/\/+$/u, '');
  if (/\/api\/v1$/iu.test(cleanSubpath)) {
    cleanSubpath = cleanSubpath.replace(/\/api\/v1$/iu, '');
  }
  const subpath = cleanSubpath === '/' ? '' : cleanSubpath;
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

  const forwardedHeaders = new Headers();
  for (const headerName of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(headerName);
    if (value && !hasControlChars(value)) {
      forwardedHeaders.set(headerName, value);
    }
  }

  if (!forwardedHeaders.has('authorization') && options.getActiveAuthHeaders) {
    const activeHeaders = options.getActiveAuthHeaders(parsedTarget.targetOrigin);
    if (activeHeaders) {
      for (const [key, value] of Object.entries(activeHeaders)) {
        if (value && !hasControlChars(value)) {
          forwardedHeaders.set(key, value);
        }
      }
    }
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
      try {
        nextUrl = new URL(locationHeader, currentUrl);
        validateKarakeepServerOrigin(nextUrl.origin);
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

      if (
        upstream.status === 303
        || ((upstream.status === 301 || upstream.status === 302) && currentMethod === 'POST')
      ) {
        currentMethod = 'GET';
        currentBody = undefined;
        forwardedHeaders.delete('content-type');
      }

      if (nextUrl.origin !== currentUrl.origin) {
        if (currentBody !== undefined) {
          return Response.json(
            { error: 'Upstream cross-origin redirect with request body is forbidden.' },
            { status: 403 },
          );
        }
        for (const headerName of CREDENTIAL_REQUEST_HEADERS) {
          forwardedHeaders.delete(headerName);
        }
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
  const restPath = restSegments.length > 0 ? `/${restSegments.join('/')}` : '/';

  const targetUrl = new URL(targetOrigin);
  targetUrl.pathname = restPath;
  targetUrl.search = requestUrl.search;

  if (targetUrl.origin !== targetOrigin) {
    throw new KarakeepProxyValidationError('Resolved target URL escaped target origin.');
  }

  return { targetOrigin, targetUrl };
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
