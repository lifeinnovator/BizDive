// NextURL canonicalizes loopback hostnames to localhost. For the explicitly
// enabled local runtime only, retain the actual 127.0.0.1 Host and same port.
// Never trust forwarded headers or apply this exception to production.
export function developmentOrigin(request: Request): string | null {
  const url = new URL(request.url), host = request.headers.get('host');
  if (url.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(url.hostname) || !host || !/^127\.0\.0\.1:\d{1,5}$/.test(host)) return null;
  const port = Number(host.split(':')[1]);
  if (port < 1 || port > 65535 || port !== Number(url.port || 80)) return null;
  return `http://${host}`;
}
