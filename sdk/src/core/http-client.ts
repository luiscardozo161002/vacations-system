import { SdkHttpError } from './api-error';

const DEFAULT_API_PREFIX = '/api/v1';
const REFRESH_PATH = '/auth/refresh';
const UNAUTHORIZED = 401;
const FORBIDDEN = 403;

type QueryScalar = string | number | boolean;
export type QueryValue = QueryScalar | QueryScalar[] | undefined | null;

export interface SdkClientOptions {
  baseUrl: string;
  apiPrefix?: string;
  onSessionExpired?: () => void;
}

export interface RequestOptions {
  method?: string;
  body?: unknown;
  query?: object;
  signal?: AbortSignal;
  auth?: boolean;
}

const buildQueryString = (query: object = {}): string => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null) continue;
    params.set(key, Array.isArray(value) ? value.join(',') : String(value));
  }

  const queryString = params.toString();
  return queryString ? `?${queryString}` : '';
};

const parseResponse = async <T>(response: Response): Promise<T> => {
  const raw = await response.text();
  let body: unknown;

  if (raw) {
    try {
      body = JSON.parse(raw);
    } catch {
      if (response.ok) throw new Error('La API devolvió una respuesta JSON inválida');
    }
  }

  if (!response.ok) throw new SdkHttpError(response.status, body);

  return body as T;
};

export class HttpClient {
  private readonly apiUrl: string;
  private signedIn = false;
  private epoch = 0;
  private refreshing?: { epoch: number; promise: Promise<boolean> };

  constructor(private readonly options: SdkClientOptions) {
    this.apiUrl = `${options.baseUrl}${options.apiPrefix ?? DEFAULT_API_PREFIX}`;
  }

  isSignedIn(): boolean {
    return this.signedIn;
  }

  markSignedIn(value: boolean): void {
    this.signedIn = value;
    this.epoch += 1;
  }

  async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    return parseResponse<T>(await this.sendWithRefresh(path, options));
  }

  async requestBlob(path: string, options: RequestOptions = {}): Promise<Blob> {
    const response = await this.sendWithRefresh(path, options);
    if (!response.ok) return parseResponse<never>(response);
    return response.blob();
  }

  refreshSession(): Promise<boolean> {
    if (this.refreshing?.epoch === this.epoch) return this.refreshing.promise;

    const epoch = this.epoch;
    const promise = this.renew(epoch).finally(() => {
      if (this.refreshing?.promise === promise) this.refreshing = undefined;
    });
    this.refreshing = { epoch, promise };
    return promise;
  }

  private async sendWithRefresh(path: string, options: RequestOptions): Promise<Response> {
    const response = await this.send(path, options);
    if (response.status === UNAUTHORIZED && options.auth !== false && (await this.refreshSession())) {
      return this.send(path, options);
    }
    return response;
  }

  private send(path: string, options: RequestOptions): Promise<Response> {
    const headers: Record<string, string> = {};
    const { body } = options;
    if (body !== undefined) headers['Content-Type'] = body instanceof Blob ? body.type : 'application/json';

    return fetch(`${this.apiUrl}${path}${buildQueryString(options.query)}`, {
      method: options.method ?? 'GET',
      headers,
      credentials: 'include',
      body: body === undefined || body instanceof Blob ? body : JSON.stringify(body),
      signal: options.signal,
    });
  }

  private async renew(epoch: number): Promise<boolean> {
    try {
      await this.request<unknown>(REFRESH_PATH, { method: 'POST', auth: false });
      return epoch === this.epoch;
    } catch (err) {
      if (epoch !== this.epoch) return false;
      if (err instanceof SdkHttpError && (err.status === UNAUTHORIZED || err.status === FORBIDDEN)) {
        const hadSession = this.signedIn;
        this.signedIn = false;
        if (hadSession) this.options.onSessionExpired?.();
        return false;
      }
      throw err;
    }
  }
}
