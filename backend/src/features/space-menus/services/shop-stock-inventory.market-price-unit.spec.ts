import { ShopStockInventoryService } from './shop-stock-inventory.service';

/**
 * Resolution du conditionnement d'une ligne de stockage : parmi les lignes MarketPrice de
 * meme nom, la ligne cochee « compter en unite » prime sur la ligne liee a l'ingredient.
 */

const mpRow = (over: any) => ({
  id: 'mp-1', itemName: 'Biere', packedUnits: 24, unitsPerPurchase: 24,
  inventoryPackaging: 'Caisse', purchasePackaging: 'Caisse', countInStockUnit: false, ...over,
});

function build(marketPriceRows: { linked: any[]; homonyms: any[] }) {
  const marketPrice = {
    findMany: jest.fn(async (args: any) =>
      args.where.id ? marketPriceRows.linked : marketPriceRows.homonyms,
    ),
  };
  const prisma: any = {
    marketPrice,
    storageType: { findMany: jest.fn(async () => []) },
    menuItem: {
      findMany: jest.fn(async () => [
        {
          id: 'mi-1', name: 'Pinte', picture: null,
          inventoryPackagingType: null, inventoryNumberOfUnits: null,
          ingredients: [
            { ingredient: { id: 'ing-1', name: 'Biere', recipeUnit: 'L', storageType: null, deletedAt: null, marketPriceId: 'mp-1' } },
          ],
          packagings: [],
          components: [],
        },
      ]),
    },
    spaceElement: {
      findMany: jest.fn(async () => [
        {
          id: 'shop-1', name: 'Bar', type: 'shop',
          floor: null, forecourt: null, externalMerch: null, zone: null,
          configurationElements: [{ configId: 'cfg-a' }],
          menuAssignments: [{ menuItemId: 'mi-1', enabled: true, configId: 'cfg-a' }],
        },
      ]),
    },
  };
  const spaceAccess: any = { hasFullAccess: () => true, getAccessibleSpaceIds: async () => 'ALL' };
  const scope: any = {
    resolveShopSpaceId: () => 'space-1',
    resolveShopConfigId: () => 'cfg-a',
    spaceAssociationWhere: () => ({}),
    tenantShopOwnershipWhere: () => ({}),
  };
  return { service: new ShopStockInventoryService(prisma, spaceAccess, scope), prisma };
}

describe('ShopStockInventoryService.getStorageInventory, countInStockUnit', () => {
  it('sans ligne cochee, garde le conditionnement de la ligne liee', async () => {
    const { service } = build({ linked: [mpRow({})], homonyms: [mpRow({}), mpRow({ id: 'mp-2', packedUnits: 12 })] });
    const res = await service.getStorageInventory(['shop-1'], 't1', 'cfg-a');
    expect(res.items[0].unitsPerPack).toBe(24);
    expect(res.items[0].packagingType).toBe('Caisse');
  });

  it('une ligne homonyme cochee prime sur la ligne liee', async () => {
    const { service } = build({
      linked: [mpRow({})],
      homonyms: [mpRow({}), mpRow({ id: 'mp-2', itemName: 'Biere', countInStockUnit: true })],
    });
    const res = await service.getStorageInventory(['shop-1'], 't1', 'cfg-a');
    expect(res.items[0].unitsPerPack).toBe(1);
    expect(res.items[0].packagingType).toBeNull();
  });

  it('la ligne liee cochee donne aussi unite reelle', async () => {
    const row = mpRow({ countInStockUnit: true });
    const { service } = build({ linked: [row], homonyms: [row] });
    const res = await service.getStorageInventory(['shop-1'], 't1', 'cfg-a');
    expect(res.items[0].unitsPerPack).toBe(1);
    expect(res.items[0].packagingType).toBeNull();
  });
});
