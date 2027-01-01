import dns from 'node:dns/promises';
import net from 'node:net';

const MAX_REDIRECTS = 5;
const MAX_BODY_BYTES = 3 * 1024 * 1024; // 3 MB
const REQUEST_TIMEOUT_MS = 10_000;

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8 unspecified
  if (a === 10) return true; // 10.0.0.0/8 private
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 private
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 private
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a >= 224) return true; // multicast / reserved
  return false;
}

export function isPrivateIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase();
  if (net.isIPv4(ip)) {
    return isPrivateIpv4(ip);
  }
  if (net.isIPv6(ip)) {
    // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
    if (ip.startsWith('::ffff:')) {
      const mapped = ip.slice(7);
      if (net.isIPv4(mapped)) {
        return isPrivateIpv4(mapped);
      }
      return true;
    }
    if (ip === '::1' || ip === '::') return true;
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // unique local
    if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) {
      return true; // link-local
    }
    if (ip.startsWith('ff')) return true; // multicast
    return false;
  }
  return true;
}

export function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower === 'metadata.google.internal' ||
    lower === 'metadata.goog'
  ) {
    return true;
  }
  return false;
}

export async function assertPublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Please enter a valid URL starting with https:// or http://.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only public http:// and https:// web addresses are allowed.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('URLs containing embedded credentials are not allowed.');
  }

  const hostname = parsed.hostname.replace(/^\[|\]$/g, '');
  if (!hostname || isBlockedHostname(hostname)) {
    throw new Error('Local, internal, and private network addresses cannot be scanned.');
  }

  if (net.isIP(hostname)) {
    if (isPrivateIp(hostname)) {
      throw new Error('Private, loopback, and metadata IP addresses cannot be scanned.');
    }
    return parsed;
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await dns.lookup(hostname, { all: true });
  } catch {
    throw new Error(`Could not resolve host "${hostname}". Check the address and try again.`);
  }

  if (!records || records.length === 0) {
    throw new Error(`Could not resolve host "${hostname}".`);
  }

  for (const record of records) {
    if (isPrivateIp(record.address)) {
      throw new Error('Target host resolves to a private or restricted network address.');
    }
  }

  return parsed;
}

export interface SafeFetchResult {
  finalUrl: string;
  httpStatus: number;
  responseTimeMs: number;
  htmlSizeBytes: number;
  html: string;
  headers: Record<string, string>;
  redirectChain: string[];
}

export async function safeFetchHtml(inputUrl: string): Promise<SafeFetchResult> {
  let currentUrl = inputUrl.trim();
  if (!/^https?:\/\//i.test(currentUrl)) {
    currentUrl = `https://${currentUrl}`;
  }

  const redirectChain: string[] = [];
  const startTime = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const validatedUrl = await assertPublicUrl(currentUrl);
      const response = await fetch(validatedUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'Clearcheck-Accessibility-Scanner/1.0 (+public-wcag-audit)',
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
          'Accept-Language': 'en-US,en;q=0.9'
        }
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) {
          throw new Error(`Received redirect (${response.status}) without a destination URL.`);
        }
        if (hop === MAX_REDIRECTS) {
          throw new Error('Too many redirects while trying to reach the target URL.');
        }
        const nextUrl = new URL(location, validatedUrl).toString();
        redirectChain.push(validatedUrl.toString());
        currentUrl = nextUrl;
        continue;
      }

      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      if (
        contentType &&
        !contentType.includes('text/html') &&
        !contentType.includes('application/xhtml+xml') &&
        !contentType.includes('text/plain')
      ) {
        throw new Error(`Expected an HTML page, but received "${contentType.split(';')[0]}".`);
      }

      const reader = response.body?.getReader();
      let totalBytes = 0;
      const chunks: Uint8Array[] = [];

      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            totalBytes += value.byteLength;
            if (totalBytes > MAX_BODY_BYTES) {
              await reader.cancel();
              throw new Error('Target page exceeded the 3 MB HTML size limit.');
            }
            chunks.push(value);
          }
        }
      }

      const html = Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
      const headersObj: Record<string, string> = {};
      response.headers.forEach((value, key) => {
        headersObj[key.toLowerCase()] = value;
      });

      return {
        finalUrl: validatedUrl.toString(),
        httpStatus: response.status,
        responseTimeMs: Date.now() - startTime,
        htmlSizeBytes: totalBytes,
        html,
        headers: headersObj,
        redirectChain
      };
    }

    throw new Error('Exceeded maximum redirect limit.');
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Request timed out after 10 seconds while fetching the target page.');
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}
