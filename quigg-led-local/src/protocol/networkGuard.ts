export interface NetworkCheckResult {
  allowed: boolean;
  normalizedHost: string;
  reason: string;
}

const PRIVATE_V4_CIDRS: Array<(octets: number[]) => boolean> = [
  // 127.0.0.0/8 Loopback
  (o) => o[0] === 127,
  // 10.0.0.0/8 Private RFC1918
  (o) => o[0] === 10,
  // 172.16.0.0/12 Private RFC1918
  (o) => o[0] === 172 && o[1] >= 16 && o[1] <= 31,
  // 192.168.0.0/16 Private RFC1918
  (o) => o[0] === 192 && o[1] === 168,
  // 169.254.0.0/16 Link-local
  (o) => o[0] === 169 && o[1] === 254,
  // 255.255.255.255 Broadcast (LAN discovery only)
  (o) => o[0] === 255 && o[1] === 255 && o[2] === 255 && o[3] === 255
];

function parseIpv4(host: string): number[] | null {
  const parts = host.split('.');
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    nums.push(n);
  }
  return nums;
}

export function extractHostFromInput(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  if (trimmed.includes('://')) {
    try {
      const parsed = new URL(trimmed);
      return parsed.hostname.toLowerCase();
    } catch {
      return '';
    }
  }
  // Handle host:port
  const colonIdx = trimmed.indexOf(':');
  if (colonIdx !== -1 && !trimmed.includes(']')) {
    return trimmed.slice(0, colonIdx).toLowerCase();
  }
  return trimmed.toLowerCase();
}

/**
 * Guardia estricto de red local (RFC1918 / loopback / mDNS .local).
 * Bloquea cualquier IP pública o dominio externo (p. ej. servidores Tuya/China).
 */
export function isAllowedLocalTarget(rawHostOrUrl: string): NetworkCheckResult {
  const host = extractHostFromInput(rawHostOrUrl);
  if (!host) {
    return {
      allowed: false,
      normalizedHost: '',
      reason: 'Dirección vacía o con formato inválido.'
    };
  }

  if (host === 'localhost' || host === '::1') {
    return {
      allowed: true,
      normalizedHost: host,
      reason: 'Loopback local permitido.'
    };
  }

  if (host.endsWith('.local') && /^[a-z0-9-]+\.local$/.test(host)) {
    return {
      allowed: true,
      normalizedHost: host,
      reason: 'Nombre mDNS local (.local) permitido.'
    };
  }

  const ipv4 = parseIpv4(host);
  if (ipv4) {
    const isPrivate = PRIVATE_V4_CIDRS.some((fn) => fn(ipv4));
    if (isPrivate) {
      return {
        allowed: true,
        normalizedHost: host,
        reason: 'IP privada LAN (RFC1918 / link-local) permitida.'
      };
    }
    return {
      allowed: false,
      normalizedHost: host,
      reason: `BLOQUEADO: La IP ${host} es pública (externa a tu red local).`
    };
  }

  return {
    allowed: false,
    normalizedHost: host,
    reason: `BLOQUEADO: El dominio "${host}" apunta fuera de la red local.`
  };
}
