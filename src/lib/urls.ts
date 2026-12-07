export function safeHttpUrl(value: unknown, base = ''): string {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(value.trim(), base || undefined);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}

function parseIpv4(host: string): [number, number, number, number] | null {
  const parts = host.split('.');
  if (parts.length !== 4) return null;
  const octets: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const octet = Number(part);
    if (octet > 255) return null;
    octets.push(octet);
  }
  return [octets[0]!, octets[1]!, octets[2]!, octets[3]!];
}

function isPrivateIpv4([a, b, c]: [number, number, number, number]): boolean {
  if (a === 0 || a === 10 || a === 127) return true; // "this host", private, loopback
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT shared address space
  if (a === 169 && b === 254) return true; // link-local
  if (a === 172 && b >= 16 && b <= 31) return true; // private
  if (a === 192 && b === 168) return true; // private
  if (a === 192 && b === 0) return true; // IETF special-purpose + TEST-NET-1
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
  if (a === 198 && b === 51 && c === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // multicast, reserved, broadcast
  return false;
}

function expandIpv6(host: string): number[] | null {
  let value = host;
  const lastColon = value.lastIndexOf(':');
  const tail = value.slice(lastColon + 1);
  if (tail.includes('.')) {
    const ipv4 = parseIpv4(tail);
    if (!ipv4) return null;
    const high = ((ipv4[0] << 8) | ipv4[1]).toString(16);
    const low = ((ipv4[2] << 8) | ipv4[3]).toString(16);
    value = `${value.slice(0, lastColon)}:${high}:${low}`;
  }

  const halves = value.split('::');
  if (halves.length > 2) return null;
  const parseSide = (side: string): number[] | null => {
    if (!side) return [];
    const groups: number[] = [];
    for (const group of side.split(':')) {
      if (!/^[0-9a-f]{1,4}$/.test(group)) return null;
      groups.push(Number.parseInt(group, 16));
    }
    return groups;
  };

  const left = parseSide(halves[0] ?? '');
  const right = halves.length === 2 ? parseSide(halves[1] ?? '') : [];
  if (!left || !right) return null;
  if (halves.length === 1) return left.length === 8 ? left : null;
  const missing = 8 - left.length - right.length;
  if (missing < 1) return null;
  return [...left, ...Array.from({ length: missing }, () => 0), ...right];
}

function isPrivateIpv6(host: string): boolean {
  const groups = expandIpv6(host);
  if (!groups) return true; // Unparseable IP literal: fail closed.
  const [g0, g1, g2, g3, g4, g5, g6, g7] = groups as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const embeddedIpv4 = (high: number, low: number): boolean =>
    isPrivateIpv4([(high >> 8) & 0xff, high & 0xff, (low >> 8) & 0xff, low & 0xff]);

  if (groups.every((group) => group === 0)) return true; // :: unspecified
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0) {
    if (g5 === 0xffff) return embeddedIpv4(g6, g7); // ::ffff:a.b.c.d mapped
    if (g5 === 0) {
      if (g6 === 0 && g7 === 1) return true; // ::1 loopback
      return embeddedIpv4(g6, g7); // ::a.b.c.d compatible
    }
  }
  if (g0 === 0x0064 && g1 === 0xff9b && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) {
    return embeddedIpv4(g6, g7); // NAT64 well-known prefix
  }
  if (g0 === 0x0064 && g1 === 0xff9b && g2 === 0x0001) return embeddedIpv4(g6, g7); // NAT64 local-use
  if (g0 === 0x2002) return embeddedIpv4(g1, g2); // 6to4 embeds the IPv4 address
  if ((g0 & 0xffc0) === 0xfe80) return true; // link-local fe80::/10
  if ((g0 & 0xfe00) === 0xfc00) return true; // unique-local fc00::/7
  if ((g0 & 0xff00) === 0xff00) return true; // multicast ff00::/8
  if (g0 === 0x0100 && g1 === 0 && g2 === 0 && g3 === 0) return true; // discard 100::/64
  if (g0 === 0x2001 && g1 === 0x0db8) return true; // documentation 2001:db8::/32
  return false;
}

/**
 * True for hosts that must never be handed to a visitor's browser as an
 * auto-loaded resource (issue #74): loopback, private, link-local, CGNAT,
 * multicast, reserved, and documentation ranges, plus the special-use names
 * `localhost`, `*.local`, `*.internal`, and `home.arpa`. Feed URLs minted
 * against a Miniflux instance on a private address (media-proxy URLs) land
 * here and are dropped instead of republished.
 */
export function isPrivateHost(hostname: string): boolean {
  const host = hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.$/, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localdomain') ||
    host === 'home.arpa' ||
    host.endsWith('.home.arpa')
  ) {
    return true;
  }
  if (host.includes(':')) return isPrivateIpv6(host);
  const ipv4 = parseIpv4(host);
  if (ipv4) return isPrivateIpv4(ipv4);
  return false;
}

/** `safeHttpUrl` for auto-loaded resources: private/reserved hosts are dropped (#74). */
export function safeImageUrl(value: unknown, base = ''): string {
  const url = safeHttpUrl(value, base);
  if (!url) return '';
  try {
    return isPrivateHost(new URL(url).hostname) ? '' : url;
  } catch {
    return '';
  }
}

export function siteKeyOf(value: unknown): string {
  return String(value || '')
    .trim()
    .replace(/\/+$/, '')
    .toLowerCase();
}

export function hostOf(value: unknown): string {
  if (typeof value !== 'string') return '';
  try {
    return new URL(value).hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return '';
  }
}

/** Lowercase; any run of non-[a-z0-9] becomes '-'; '-' is trimmed from both ends. */
export function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export interface SiteIdentity {
  /** Lowercase hostname with a leading `www.` removed, as in `hostOf`. */
  host: string;
  /** Normalized path: '/' for the root, else '/seg/seg' with decoded segments. */
  path: string;
  /** Normalized site URL (`https://host/path`), the hash input for ID suffixes. */
  url: string;
  /** Grouping key: host + normalized path. */
  key: string;
  hostSlug: string;
  /** Slugified path segments joined with '-'; '' for the root or an unslugifiable path. */
  pathSlug: string;
}

const decodeSegment = (segment: string): string => {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
};

/**
 * The identity of a blog site: host + normalized path of its site URL
 * (issue #21). Normalization lowercases the host, collapses duplicate
 * slashes, drops the trailing slash (the root stays '/'), percent-decodes
 * segments, and ignores scheme, query, and fragment. Path case is kept:
 * '/Alice' and '/alice' are distinct sites whose slugs collide.
 */
export function siteIdentityOf(value: unknown): SiteIdentity | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  let parsed: URL;
  try {
    parsed = new URL(value.trim());
  } catch {
    return null;
  }
  const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
  if (!host) return null;

  const segments = parsed.pathname.split('/').filter(Boolean).map(decodeSegment);
  const path = segments.length ? `/${segments.join('/')}` : '/';

  return {
    host,
    path,
    url: `https://${host}${path}`,
    key: `${host}${path}`,
    hostSlug: slugify(host),
    pathSlug: segments.map(slugify).filter(Boolean).join('-'),
  };
}

export function urlKey(value: unknown, base = ''): string {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(value, base || undefined);
    return url.href;
  } catch {
    return value;
  }
}
