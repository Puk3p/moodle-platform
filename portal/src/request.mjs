/** The request in an event of an API Gateway HTTP API (payload format 2.0). */
export const toRequest = (event) => ({
  method: event.requestContext.http.method,
  path: event.rawPath,
  query: new URLSearchParams(event.rawQueryString),
  headers: event.headers,
  cookies: Object.fromEntries((event.cookies ?? []).map((c) => {
    const at = c.indexOf('=');
    return [c.slice(0, at).trim(), c.slice(at + 1)];
  })),
  body: event.isBase64Encoded ? Buffer.from(event.body ?? '', 'base64').toString() : (event.body ?? ''),
});
