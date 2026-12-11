import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service';
import { SpaceAccessService } from '../../core/auth/space-access.service';
import { CurrentUserData } from '../../core/auth/decorators/current-user.decorator';
import { FbSpaceDto } from './dto/fb-dashboard.response.dto';

type ScopeUser = Pick<CurrentUserData, 'id' | 'isSuperAdmin' | 'isOwner' | 'allSpacesAccess'>;

/**
 * Resout les espaces visibles dans le dashboard F&B : espaces du tenant accessibles a l'utilisateur,
 * puis intersection avec les spaceIds / spaceTypes demandes. Jamais d'espace hors perimetre.
 */
@Injectable()
export class FbDashboardScopeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly spaceAccess: SpaceAccessService,
  ) {}

  async resolveSpaces(
    tenantId: string,
    user: ScopeUser,
    requested: { spaceIds?: string[]; spaceTypes?: string[] } = {},
  ): Promise<FbSpaceDto[]> {
    const accessible = await this.spaceAccess.getAccessibleSpaceIds(user);
    if (accessible !== 'ALL' && accessible.length === 0) return [];

    const ids = this.intersect(accessible, requested.spaceIds);
    if (ids !== 'ALL' && ids.length === 0) return [];

    const rows = await this.prisma.space.findMany({
      where: {
        tenantId,
        ...(ids !== 'ALL' ? { id: { in: ids } } : {}),
        ...(requested.spaceTypes?.length ? { spaceType: { in: requested.spaceTypes } } : {}),
      },
      select: { id: true, name: true, spaceType: true },
      orderBy: { name: 'asc' },
    });
    return rows.map((r) => ({ id: r.id, name: r.name, type: r.spaceType ?? null }));
  }

  private intersect(accessible: 'ALL' | string[], requested?: string[]): 'ALL' | string[] {
    if (!requested?.length) return accessible;
    if (accessible === 'ALL') return requested;
    const allowed = new Set(accessible);
    return requested.filter((id) => allowed.has(id));
  }
}
