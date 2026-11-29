import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApi } from './api';
import type { ApiErrorEvent, ApiRoute, RouteTable } from './types';

type TestApi = {
  Test: {
    Get: ApiRoute<Record<string, never>, Record<string, never>, never, string, 'GET'>;
  };
};

const routes = {
  'Test.Get': ['GET', '/api/test'],
} as const satisfies RouteTable;

describe('createApi', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('preserves an NDJSON HTTP error body for asynchronous feedback', async () => {
    const body = {
      code: 0,
      message: "Path '/opt/mock/repos/demo1-weba/main/node_modules/@leuffen/themejs2/_tpl' does not exist.",
      errors: [{ message: 'Missing template directory' }],
    };
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), {
      status: 500,
      statusText: 'Internal Server Error',
      headers: { 'Content-Type': 'application/json' },
    })));
    const details: unknown[] = [];
    const onError = vi.fn(async (event: ApiErrorEvent) => {
      await Promise.resolve();
      details.push(await event.response!.clone().json());
    });
    const onLine = vi.fn();
    const api = createApi<TestApi>(routes, { onError });
    await expect(api.Test.Get.ndjson({ onLine })).rejects.toThrow('API request failed: 500 Internal Server Error');
    await vi.waitFor(() => expect(details).toEqual([body]));
    expect(onError).toHaveBeenCalledOnce();
    expect(onLine).not.toHaveBeenCalled();
  });

  it('ignores legacy API and application base metadata', () => {
    vi.stubGlobal('document', {
      querySelector: (selector: string) =>
        ['meta[name="api-base-url"]', 'meta[name="api-base-path"]', 'meta[name="app-base-path"]'].includes(selector)
          ? { content: '/legacy/' } : null,
    });

    expect(createApi<TestApi>(routes).Test.Get.url()).toBe('/api/test');
  });

  it.each(['/wurst', '/wurst/'])('uses the application URL prefix %s', (prefix) => {
    vi.stubGlobal('document', {
      querySelector: (selector: string) => selector === 'meta[name="app-url-prefix"]' ? { content: prefix } : null,
    });

    expect(createApi<TestApi>(routes).Test.Get.url()).toBe('/wurst/api/test');
  });

  it.each(['', '/'])('uses root-relative URLs for an empty or root prefix', (prefix) => {
    vi.stubGlobal('document', {
      querySelector: (selector: string) => selector === 'meta[name="app-url-prefix"]' ? { content: prefix } : null,
    });

    expect(createApi<TestApi>(routes).Test.Get.url()).toBe('/api/test');
  });

  it('allows an explicit base URL to override metadata', () => {
    vi.stubGlobal('document', {
      querySelector: () => ({ content: '/wurst' }),
    });

    expect(createApi<TestApi>(routes, { baseUrl: 'https://other-api.example.test' }).Test.Get.url())
      .toBe('https://other-api.example.test/api/test');
  });
});


describe('HTTP errors', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each([
    ['application/json', { error: {
      message: 'AI quota exhausted at /srv/Worker.php:42 in runAi; '
        + 'https://worker:provider-pass@provider.example.test/run?token=provider-token '
        + 'Authorization: Bearer auth-secret api_key=key-secret',
    } }, 'AI quota exhausted at /srv/Worker.php:42 in runAi'],
    ['application/problem+json', { title: 'Processing failed', detail: 'Worker timed out' }, 'Worker timed out'],
  ] as const)('preserves the server reason and response for %s failures', async (contentType, body, reason) => {
    const response = new Response(JSON.stringify(body), {
      status: 429,
      statusText: 'Too Many Requests',
      headers: { 'Content-Type': contentType },
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
    const onError = vi.fn();
    const api = createApi<TestApi>(routes, {
      baseUrl: 'https://user:password@api.example.test',
      query: { access_token: 'private-token' },
      onError,
    });
    const error = await api.Test.Get.request().catch(error => error);
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toContain('429 Too Many Requests');
    expect(error.message).toContain(reason);
    expect(error.message).toContain('https://api.example.test/api/test');
    for (const secret of ['private-token', 'user:password', 'provider-pass', 'provider-token', 'auth-secret', 'key-secret']) {
      expect(error.message).not.toContain(secret);
    }
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ error, response }));
    await expect(response.json()).resolves.toEqual(body);
  });

  it.each([
    ['malformed JSON', () => new Response('{"error":', {
      status: 502,
      statusText: 'Bad Gateway',
      headers: { 'Content-Type': 'application/json' },
    })],
    ['unreadable body', () => new Response(new ReadableStream({
      start(controller) { controller.error(new Error('body read failed')); },
    }), { status: 502, statusText: 'Bad Gateway' })],
  ] as const)('keeps the HTTP failure when the response has %s', async (_name, response) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response()));
    await expect(createApi<TestApi>(routes).Test.Get.request()).rejects.toThrow('502 Bad Gateway');
  });

  it('reports the HTTP failure even when its error body never finishes', async () => {
    vi.useFakeTimers();
    const response = new Response(new ReadableStream(), { status: 503 });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
    const onError = vi.fn();
    const running = createApi<TestApi>(routes, { onError }).Test.Get.request();
    const rejected = expect(running).rejects.toThrow('503');
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(2000);
    await rejected;
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ status: 'error', response }));
    await response.body?.cancel();
  });
});


describe('request concurrency', () => {
  afterEach(() => vi.unstubAllGlobals());

  function delayedFetch() {
    const resolve: ((response: Response) => void)[] = [];
    const fetch = vi.fn((_url: string, init: RequestInit) => new Promise<Response>((done, reject) => {
      resolve.push(done);
      init.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
    }));
    vi.stubGlobal('fetch', fetch);
    return { fetch, resolve };
  }

  it('shares an in-flight result across derived proxies, but not completed requests', async () => {
    const { fetch, resolve } = delayedFetch();
    const api = createApi<TestApi>(routes, { concurrency: 'join' });
    const a = api.Test.Get.request();
    const b = api.Test.Get.with({}).request();
    expect(fetch).toHaveBeenCalledOnce();
    resolve[0](new Response('"shared"'));
    await expect(Promise.all([a, b])).resolves.toEqual(['shared', 'shared']);
    const c = api.Test.Get.request();
    expect(fetch).toHaveBeenCalledTimes(2);
    resolve[1](new Response('"new"'));
    await expect(c).resolves.toBe('new');
  });

  it('rejects a duplicate even if the first call used parallel mode', async () => {
    const { fetch, resolve } = delayedFetch();
    const api = createApi<TestApi>(routes);
    const a = api.Test.Get.request({ concurrency: 'parallel' });
    await expect(api.Test.Get.request({ concurrency: 'reject' })).rejects.toThrow('already in progress');
    expect(fetch).toHaveBeenCalledOnce();
    resolve[0](new Response('"ok"'));
    await a;
  });

  it('aborts matching calls and starts a replacement', async () => {
    const { fetch, resolve } = delayedFetch();
    const api = createApi<TestApi>(routes);
    const a = api.Test.Get.request({ concurrency: 'parallel' });
    const b = api.Test.Get.request({ concurrency: 'parallel' });
    const rejected = Promise.all([
      expect(a).rejects.toMatchObject({ name: 'AbortError' }),
      expect(b).rejects.toMatchObject({ name: 'AbortError' }),
    ]);
    const c = api.Test.Get.request({ concurrency: 'abort' });
    expect(fetch).toHaveBeenCalledTimes(3);
    resolve[2](new Response('"replacement"'));
    await rejected;
    await expect(c).resolves.toBe('replacement');
  });

  it('does not join requests with different headers, body or method', async () => {
    type Routes = { Save: ApiRoute<{}, {}, { value: number }, string, 'POST' | 'PUT'> };
    const { fetch, resolve } = delayedFetch();
    const api = createApi<Routes>({ Save: [['POST', 'PUT'], '/save'] }, { concurrency: 'join' });
    const a = api.Save.request({ body: { value: 1 } });
    const b = api.Save.request({ body: { value: 2 } });
    const c = api.Save.request({ body: { value: 1 }, options: { headers: { Authorization: 'other' } } });
    const d = api.Save.request({ method: 'PUT', body: { value: 1 } });
    expect(fetch).toHaveBeenCalledTimes(4);
    resolve.forEach(done => done(new Response('"ok"')));
    await Promise.all([a, b, c, d]);
  });

  it('respects caller cancellation and cleans up after a shared failure', async () => {
    const { fetch, resolve } = delayedFetch();
    const api = createApi<TestApi>(routes, { concurrency: 'join' });
    const abort = new AbortController();
    const a = api.Test.Get.request({ options: { signal: abort.signal } });
    const b = api.Test.Get.request();
    const rejected = expect(a).rejects.toMatchObject({ name: 'AbortError' });
    const failure = expect(b).rejects.toThrow('503');
    abort.abort();
    await rejected;
    expect(fetch.mock.calls[0][1].signal?.aborted).toBe(false);
    resolve[0](new Response('unavailable', { status: 503 }));
    await failure;
    const c = api.Test.Get.request();
    expect(fetch).toHaveBeenCalledTimes(2);
    resolve[1](new Response('"retry"'));
    await expect(c).resolves.toBe('retry');
  });

  it('queues identical requests by default, warns, and executes in FIFO order', async () => {
    const { fetch, resolve } = delayedFetch();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const route = createApi<TestApi>(routes).Test.Get;
      const a = route.request();
      const b = route.request();
      const c = route.request();
      expect(fetch).toHaveBeenCalledOnce();
      expect(warn).toHaveBeenCalledTimes(2);
      resolve[0](new Response('"first"'));
      await expect(a).resolves.toBe('first');
      expect(fetch).toHaveBeenCalledTimes(2);
      resolve[1](new Response('"second"'));
      await expect(b).resolves.toBe('second');
      expect(fetch).toHaveBeenCalledTimes(3);
      resolve[2](new Response('"third"'));
      await expect(c).resolves.toBe('third');
    } finally {
      warn.mockRestore();
    }
  });

  it('queue-latest keeps the running call and replaces the waiting call', async () => {
    const { fetch, resolve } = delayedFetch();
    const route = createApi<TestApi>(routes, { concurrency: 'queue-latest' }).Test.Get;
    const a = route.request();
    const b = route.request();
    const discarded = expect(b).rejects.toMatchObject({ name: 'AbortError' });
    const c = route.request();
    await discarded;
    expect(fetch).toHaveBeenCalledOnce();
    resolve[0](new Response('"first"'));
    await expect(a).resolves.toBe('first');
    expect(fetch).toHaveBeenCalledTimes(2);
    resolve[1](new Response('"latest"'));
    await expect(c).resolves.toBe('latest');
  });

  it('limits matching parallel requests and releases slots on failure', async () => {
    const { fetch, resolve } = delayedFetch();
    const route = createApi<TestApi>(routes).Test.Get.with({
      concurrency: 'parallel', concurrencyLimit: 2,
    });
    const a = route.request();
    const b = route.request();
    const c = route.request();
    const failed = expect(a).rejects.toThrow('503');
    expect(fetch).toHaveBeenCalledTimes(2);
    resolve[0](new Response('error', { status: 503 }));
    await failed;
    expect(fetch).toHaveBeenCalledTimes(3);
    resolve[1](new Response('"second"'));
    resolve[2](new Response('"third"'));
    await expect(Promise.all([b, c])).resolves.toEqual(['second', 'third']);
    await expect(route.request({ concurrencyLimit: 0 })).rejects.toThrow('positive integer');
  });

  it('cancels a queued call before it sends any HTTP request', async () => {
    const { fetch, resolve } = delayedFetch();
    const route = createApi<TestApi>(routes).Test.Get;
    const a = route.request();
    const abort = new AbortController();
    const b = route.request({ options: { signal: abort.signal } });
    const cancelled = expect(b).rejects.toMatchObject({ name: 'AbortError' });
    const c = route.request();
    abort.abort();
    await cancelled;
    expect(fetch).toHaveBeenCalledOnce();
    resolve[0](new Response('"first"'));
    await a;
    expect(fetch).toHaveBeenCalledTimes(2);
    resolve[1](new Response('"third"'));
    await expect(c).resolves.toBe('third');
  });

});
