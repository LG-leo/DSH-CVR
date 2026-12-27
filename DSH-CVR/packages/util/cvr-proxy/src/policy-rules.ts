/**
 * Pure destination policy and self-loop protection helpers for the DSH-CVR egress gateway.
 *
 * @module @deepseek-ai/dsh-cvr-proxy/policy-rules
 */

/** Result of checking one destination host/port against DSH-CVR policy rules. */
export type DestinationDecision =
  | { readonly allowed: true }
  | { readonly allowed: false; readonly reason: string }

/** Normalize a hostname by removing IPv6 brackets, trailing dot, and lowercasing. */
export function normalizeHost(hostname: string): string {
  return hostname.trim().replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase()
}

/** Check whether a host rule entry matches a normalized hostname. */
export function matchesHostPattern(hostname: string, pattern: string): boolean {
  const host = normalizeHost(hostname)
  const raw = pattern.trim().toLowerCase()
  if (raw === '') return false
  if (raw === '*') return true
  const candidate = raw.replace(/^\*?\./, '').replace(/\.$/, '')
  if (candidate === '') return false
  return host === candidate || host.endsWith(`.${candidate}`)
}

/**
 * Evaluate whether a destination host is permitted by the configured allowlist and denylist.
 * Blocked rules always take precedence over allow rules.
 *
 * @param hostname - destination hostname.
 * @param allowedHosts - optional allowlist; empty permits every non-blocked host.
 * @param blockedHosts - optional denylist.
 * @returns allowance decision with a short operator-facing reason when rejected.
 */
export function evaluateDestination(
  hostname: string,
  allowedHosts: readonly string[],
  blockedHosts: readonly string[],
): DestinationDecision {
  const host = normalizeHost(hostname)
  if (host === '') return { allowed: false, reason: 'empty destination host' }
  for (const rule of blockedHosts) {
    if (matchesHostPattern(host, rule)) {
      return { allowed: false, reason: `blocked by rule "${rule.trim()}"` }
    }
  }
  const activeAllow = allowedHosts.map(entry => entry.trim()).filter(entry => entry !== '')
  if (activeAllow.length > 0 && !activeAllow.some(rule => matchesHostPattern(host, rule))) {
    return { allowed: false, reason: 'not matched by allowedHosts policy' }
  }
  return { allowed: true }
}

/** Check whether a hostname refers to this machine's loopback interface. */
export function isLoopbackHostname(hostname: string): boolean {
  const host = normalizeHost(hostname)
  if (host === 'localhost' || host.endsWith('.localhost')) return true
  if (host === '::1' || host === '::' || host === '0.0.0.0') return true
  const mappedHigh = /^::ffff:([0-9a-f]{1,4}):[0-9a-f]{1,4}$/.exec(host)?.[1]
  if (mappedHigh !== undefined) return Number.parseInt(mappedHigh, 16) >>> 8 === 127
  const ipv4Candidate = host.startsWith('::ffff:') ? host.slice('::ffff:'.length) : host
  return /^127\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/.test(ipv4Candidate)
}

/**
 * Reject requests targeting the gateway itself or the sidecar's private controller/mixed ports
 * to prevent infinite routing loops or unauthorized local API access through the proxy.
 *
 * @param hostname - destination hostname.
 * @param port - destination port number.
 * @param reservedPorts - local loopback ports owned by the gateway or sidecar.
 * @returns true when forwarding would hit a reserved local endpoint.
 */
export function isSelfLoopTarget(hostname: string, port: number, reservedPorts: ReadonlySet<number>): boolean {
  return isLoopbackHostname(hostname) && reservedPorts.has(port)
}
