import type { FbFacetDto, FbSpaceDto } from './dto/fb-dashboard.response.dto';

/** Facette des types d'espace (Space.spaceType) avec le nombre d'espaces autorises. Sans type : omis. */
export function spaceTypeFacets(spaces: FbSpaceDto[]): FbFacetDto[] {
  const counts = new Map<string, number>();
  for (const s of spaces) if (s.type) counts.set(s.type, (counts.get(s.type) ?? 0) + 1);
  return [...counts.entries()]
    .map(([type, count]) => ({ id: type, label: type, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}
