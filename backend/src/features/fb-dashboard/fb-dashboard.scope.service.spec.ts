import { FbDashboardScopeService } from './fb-dashboard.scope.service';
import { SpaceAccessService } from '../../core/auth/space-access.service';

const ALL_SPACES = [
  { id: 's1', name: 'A', spaceType: 'Stadium', tenantId: 't1' },
  { id: 's2', name: 'B', spaceType: 'Arena', tenantId: 't1' },
  { id: 's3', name: 'C', spaceType: 'Stadium', tenantId: 't1' },
];

function build(accessible: 'ALL' | string[]) {
  const findMany = jest.fn(async ({ where }: any) =>
    ALL_SPACES.filter(
      (s) =>
        s.tenantId === where.tenantId &&
        (!where.id || where.id.in.includes(s.id)) &&
        (!where.spaceType || where.spaceType.in.includes(s.spaceType)),
    ),
  );
  const prisma: any = { space: { findMany } };
  const access = { getAccessibleSpaceIds: jest.fn(async () => accessible) } as unknown as SpaceAccessService;
  return { service: new FbDashboardScopeService(prisma, access), findMany };
}

const user: any = { id: 'u1', isSuperAdmin: false, isOwner: false, allSpacesAccess: false };

describe('FbDashboardScopeService', () => {
  it('accès total : tous les espaces du tenant', async () => {
    const { service, findMany } = build('ALL');
    const res = await service.resolveSpaces('t1', user);
    expect(res.map((s) => s.id)).toEqual(['s1', 's2', 's3']);
    expect(findMany.mock.calls[0][0].where).toEqual({ tenantId: 't1' });
  });

  it("accès limité : jamais d'espace hors de ses espaces", async () => {
    const { service } = build(['s1', 's2']);
    const res = await service.resolveSpaces('t1', user);
    expect(res.map((s) => s.id)).toEqual(['s1', 's2']);
  });

  it('accès limité : un spaceId demandé hors périmètre est ignoré', async () => {
    const { service } = build(['s1']);
    const res = await service.resolveSpaces('t1', user, { spaceIds: ['s1', 's3'] });
    expect(res.map((s) => s.id)).toEqual(['s1']);
  });

  it('intersection vide : aucun espace et aucune requête', async () => {
    const { service, findMany } = build(['s1']);
    const res = await service.resolveSpaces('t1', user, { spaceIds: ['s3'] });
    expect(res).toEqual([]);
    expect(findMany).not.toHaveBeenCalled();
  });

  it('aucun espace accordé : liste vide', async () => {
    const { service, findMany } = build([]);
    expect(await service.resolveSpaces('t1', user)).toEqual([]);
    expect(findMany).not.toHaveBeenCalled();
  });

  it('spaceTypes en intersection avec le périmètre', async () => {
    const { service } = build(['s1', 's2']);
    const res = await service.resolveSpaces('t1', user, { spaceTypes: ['Stadium'] });
    expect(res.map((s) => s.id)).toEqual(['s1']);
  });

  it('accès total : spaceIds demandés respectés', async () => {
    const { service } = build('ALL');
    const res = await service.resolveSpaces('t1', user, { spaceIds: ['s2'] });
    expect(res).toEqual([{ id: 's2', name: 'B', type: 'Arena' }]);
  });
});
