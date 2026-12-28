import dns from 'node:dns';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { Agent } from 'undici';
import { SanitizedIntegrationError } from '../infrastructure/sanitized-failure.ts';

// Exclude special-use networks, including link-local metadata, shared address
// space, documentation ranges, multicast and the Azure platform virtual IP.
const blocked = new BlockList();
for (const [network, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 3],
] as const) blocked.addSubnet(network, bits);
blocked.addAddress('168.63.129.16');

// Permit global unicast only, excluding protocol assignments, 6to4 and
// documentation. This also excludes mapped IPv4, NAT64 and unique-local IPv6.
const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');
blocked.addSubnet('2001::', 23, 'ipv6');
blocked.addSubnet('2001:db8::', 32, 'ipv6');
blocked.addSubnet('2002::', 16, 'ipv6');
blocked.addSubnet('3fff::', 20, 'ipv6');

function isPublicAddress(address: string): boolean {
  if (isIP(address) === 4) return !blocked.check(address);
  return isIP(address) === 6 && globalV6.check(address, 'ipv6') && !blocked.check(address, 'ipv6');
}

export function isSafeOpenWebUrl(value: string): boolean {
  let url: URL;
  try { url = new URL(value); } catch { return false; }
  if (url.protocol !== 'https:' || url.username || url.password) return false;
  const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (isIP(host)) return isPublicAddress(host);
  return host.includes('.') && !/(^|\.)(localhost|local|internal|home\.arpa)$/i.test(host)
    && host.split('.').every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label));
}

// Validate at socket connection time so the TLS connection uses precisely the
// checked DNS answers. A separate lookup before fetch would allow rebinding.
const lookup: LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, []);
    const first = addresses[0];
    if (!first || addresses.some(({ address }) => !isPublicAddress(address))) {
      return callback(new SanitizedIntegrationError('disallowed_host'), []);
    }
    if (options.all) return callback(null, addresses);
    callback(null, first.address, first.family);
  });
};

const dispatcher = new Agent({ connect: { lookup } });

export async function safeOpenWebFetch(url: string, init: RequestInit, fetchPage: typeof fetch): Promise<Response> {
  // Literal IPs bypass Node's DNS lookup. Validate these on every redirect too.
  if (!isSafeOpenWebUrl(url)) throw new SanitizedIntegrationError('disallowed_host');
  const options: RequestInit & { dispatcher: Agent } = { ...init, dispatcher, redirect: 'manual', cache: 'no-store' };
  try {
    return await fetchPage(url, options);
  } catch (error) {
    if (error instanceof Error && error.cause instanceof SanitizedIntegrationError) throw error.cause;
    throw error;
  }
}
