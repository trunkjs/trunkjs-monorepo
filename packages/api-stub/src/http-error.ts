const HTTP_ERROR_BODY_LIMIT = 16 * 1024;
const HTTP_ERROR_REASON_LIMIT = 2048;
const HTTP_ERROR_BODY_TIMEOUT = 1000;

/** Keep HTTP failures useful without consuming the response supplied to error handlers. */
export async function createHttpError(
  response: Response,
  url: string,
  signal?: AbortSignal | null,
): Promise<Error> {
  signal?.throwIfAborted();
  let reason: string | undefined;
  try {
    const body = await readErrorBody(response, signal);
    reason = getErrorReason(body, response.headers.get('content-type'));
  } catch (error) {
    // An unreadable body must not replace the HTTP failure; cancellation still propagates.
    signal?.throwIfAborted();
    if (typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError') {
      throw error;
    }
  }
  signal?.throwIfAborted();

  const status = `${response.status} ${response.statusText}`.trim();
  const message = `API request failed: ${status} (${getRequestLocation(url)})`;
  return new Error(reason ? `${message}: ${reason}` : message);
}

async function readErrorBody(response: Response, signal?: AbortSignal | null): Promise<string> {
  const reader = response.clone().body?.getReader();
  if (!reader) return '';

  const cancel = () => {
    // Waiting for a cloned stream's cancellation can block until the original is consumed.
    void reader.cancel().catch(() => undefined);
  };
  signal?.addEventListener('abort', cancel, { once: true });
  const timeout = setTimeout(cancel, HTTP_ERROR_BODY_TIMEOUT);
  const decoder = new TextDecoder();
  let body = '';
  let size = 0;

  try {
    while (size < HTTP_ERROR_BODY_LIMIT) {
      signal?.throwIfAborted();
      const { done, value } = await reader.read();
      signal?.throwIfAborted();
      if (done) break;

      const chunk = value.subarray(0, HTTP_ERROR_BODY_LIMIT - size);
      body += decoder.decode(chunk, { stream: true });
      size += chunk.byteLength;
    }
    return body + decoder.decode();
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', cancel);
    cancel();
    reader.releaseLock();
  }
}

function getErrorReason(body: string, contentType: string | null): string | undefined {
  let candidates: unknown[];
  try {
    const value: unknown = JSON.parse(body);
    if (typeof value === 'string') candidates = [value];
    else if (value && typeof value === 'object') {
      const data = value as Record<string, unknown>;
      const error = data['error'];
      const nestedMessage = error && typeof error === 'object'
        ? (error as Record<string, unknown>)['message']
        : undefined;
      candidates = [nestedMessage, data['message'], data['detail'], error, data['title']];
    } else return undefined;
  } catch {
    // Proxy/PHP HTML pages are not helpful as user-visible error messages.
    if (contentType?.includes('html') || /<(?:\/?[a-z][^>]*|![^>]*)>/i.test(body)) return undefined;
    candidates = [body];
  }

  const value = candidates.find(candidate => typeof candidate === 'string' && candidate.trim());
  if (typeof value !== 'string') return undefined;
  const reason = redactErrorReason(value).trim().replace(/\s+/g, ' ');
  return reason.length > HTTP_ERROR_REASON_LIMIT
    ? `${reason.slice(0, HTTP_ERROR_REASON_LIMIT - 1)}…`
    : reason;
}

function redactErrorReason(reason: string): string {
  // Preserve the diagnostic and backtrace, replacing only recognizable credential values.
  return reason
    .replace(/(\b[a-z][a-z\d+.-]*:\/\/)[^/\s?#"'<>]+@/gi, '$1[REDACTED]@')
    .replace(/(\b(?:Proxy-)?Authorization["']?\s*[:=]\s*["']?(?:Bearer|Basic)\s+)[^\s"'<>,;]+/gi, '$1[REDACTED]')
    .replace(/(\bBearer\s+)[^\s"'<>,;]+/gi, '$1[REDACTED]')
    .replace(/(\b(?:[a-z\d]+[_-])*(?:api[_-]?key|access[_-]?token|refresh[_-]?token|id[_-]?token|token|password|passwd|client[_-]?secret|secret)\b["']?\s*[:=]\s*)(?:"(?:\\[\s\S]|[^"\\])*\\?(?:"|$)|'(?:\\[\s\S]|[^'\\])*\\?(?:'|$)|\[REDACTED\]|[^\s&;,'")\]}]+)/gi, '$1[REDACTED]');
}

function getRequestLocation(url: string): string {
  try {
    const parsed = new URL(url, 'http://api.invalid');
    const origin = url.startsWith('//') ? `//${parsed.host}`
      : /^[a-z][a-z\d+.-]*:\/\//i.test(url) ? parsed.origin : '';
    return `${origin}${parsed.pathname}`;
  } catch {
    return '(invalid URL)';
  }
}
