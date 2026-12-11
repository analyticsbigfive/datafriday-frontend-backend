import { createHash } from 'crypto';
import { FbDashboardFilters } from './fb-dashboard.ports';

const hash = (value: unknown) => createHash('sha1').update(JSON.stringify(value)).digest('hex').slice(0, 20);

/** Cle de cache : tenant + hash des espaces autorises (tries) + hash des filtres (listes triees). */
export function buildFbDashboardCacheKey(tenantId: string, spaceIds: string[], filters: FbDashboardFilters): string {
  const normalized = Object.fromEntries(
    Object.entries(filters)
      .filter(([, v]) => v != null)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => [k, Array.isArray(v) ? [...v].sort() : v]),
  );
  return `fb-dashboard:v2:${tenantId}:${hash([...spaceIds].sort())}:${hash(normalized)}`;
}
