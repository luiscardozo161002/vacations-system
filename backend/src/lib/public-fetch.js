const dns = require('node:dns/promises');
const net = require('node:net');

const PRIVATE_RANGES = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
];
const PRIVATE_RANGES_V6 = [
  ['::', 128],
  ['::1', 128],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
];
const MAPPED_IPV4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i;
const INTERNAL_NAMES = /(^localhost$)|\.(localhost|local|internal|lan|home|corp)$/i;

const blocked = new net.BlockList();
PRIVATE_RANGES.forEach(([address, prefix]) => blocked.addSubnet(address, prefix, 'ipv4'));
PRIVATE_RANGES_V6.forEach(([address, prefix]) => blocked.addSubnet(address, prefix, 'ipv6'));

class PublicFetch {
  isPrivateAddress(address) {
    const mapped = MAPPED_IPV4.exec(address);
    if (mapped) return this.isPrivateAddress(mapped[1]);
    return blocked.check(address, net.isIPv6(address) ? 'ipv6' : 'ipv4');
  }

  isPublicHostname(hostname) {
    const host = hostname.replace(/^\[|\]$/g, '');
    if (net.isIP(host)) return !this.isPrivateAddress(host);
    return host.includes('.') && !INTERNAL_NAMES.test(host);
  }

  isPublicUrl(value) {
    try {
      const url = new URL(value);
      return ['http:', 'https:'].includes(url.protocol) && this.isPublicHostname(url.hostname);
    } catch {
      return false;
    }
  }

  async resolvesToPublicAddresses(hostname) {
    const addresses = await dns.lookup(hostname, { all: true });
    return addresses.length > 0 && addresses.every(({ address }) => !this.isPrivateAddress(address));
  }

  async image(value, { timeoutMs, maxBytes }) {
    if (!this.isPublicUrl(value)) return null;
    const { hostname } = new URL(value);
    if (!net.isIP(hostname.replace(/^\[|\]$/g, '')) && !(await this.resolvesToPublicAddresses(hostname))) return null;

    const response = await fetch(value, { redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) return null;
    if (Number(response.headers.get('content-length')) > maxBytes) return null;

    const bytes = Buffer.from(await response.arrayBuffer());
    return bytes.length <= maxBytes ? bytes : null;
  }
}

module.exports = new PublicFetch();
module.exports.PublicFetch = PublicFetch;
