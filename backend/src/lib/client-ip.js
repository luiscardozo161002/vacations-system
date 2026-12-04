const net = require('node:net');
const config = require('../config');

const { ipv4Mapped } = config.proxy;

const familyOf = (ip) => (net.isIPv6(ip) ? 'ipv6' : 'ipv4');

class ClientIp {
  constructor(trustedProxies) {
    this.trusted = new net.BlockList();
    trustedProxies.forEach((entry) => this.trust(entry));
  }

  trust(entry) {
    const [address, prefix] = entry.split('/');
    if (prefix === undefined) this.trusted.addAddress(address, familyOf(address));
    else this.trusted.addSubnet(address, Number(prefix), familyOf(address));
  }

  isTrusted(ip) {
    return net.isIP(ip) !== 0 && this.trusted.check(ip, familyOf(ip));
  }

  normalize(ip) {
    return ip?.startsWith(ipv4Mapped) ? ip.slice(ipv4Mapped.length) : ip;
  }

  resolve(request) {
    const remote = this.normalize(request.info.remoteAddress);
    if (!this.isTrusted(remote)) return remote;

    const chain = (request.headers['x-forwarded-for'] ?? '')
      .split(',')
      .map((ip) => this.normalize(ip.trim()))
      .filter(Boolean);
    const client = chain.findLast((ip) => !this.isTrusted(ip));
    return client ?? remote;
  }
}

module.exports = new ClientIp(config.proxy.trusted);
module.exports.ClientIp = ClientIp;
