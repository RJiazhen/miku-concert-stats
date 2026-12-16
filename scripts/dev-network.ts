import { networkInterfaces } from 'node:os'
import type { AddressInfo } from 'node:net'
import { renderUnicodeCompact } from 'uqr'

/** Prefer the Mac's primary physical interface and ignore VPNs and container bridges. */
export const lanAddress = (): string | undefined => {
  const interfaces = networkInterfaces()
  const names = Object.keys(interfaces).filter(name => /^(en|eth|wl|wi-fi|ethernet)/i.test(name))
  for (const name of new Set(['en0', ...names])) {
    for (const { family, internal, address } of interfaces[name] ?? []) {
      if (internal || family !== 'IPv4') continue
      if (/^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(address)) return address
    }
  }
}

/** Keep loopback available for local tools and stay local when offline. */
export const devHost = (): string => {
  return lanAddress() ? '0.0.0.0' : '127.0.0.1'
}

/** Use the actual bound port, including when a second worktree takes the next port. */
export const printDevAccess = (address: AddressInfo | string | null, https = false, path = '/'): void => {
  if (!address || typeof address === 'string') return
  const host = ['0.0.0.0', '::'].includes(address.address) ? lanAddress() : address.address
  if (!host || host === '::1' || host.startsWith('127.')) return
  const url = `${https ? 'https' : 'http'}://${host.includes(':') ? '[' + host + ']' : host}:${address.port}${path}`
  console.log(`\n  LAN: ${url}\n\n${renderUnicodeCompact(url)}\n`)
}
