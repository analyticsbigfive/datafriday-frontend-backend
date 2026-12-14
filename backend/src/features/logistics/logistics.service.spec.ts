import { Prisma } from '@prisma/client';
import { Test, TestingModule } from '@nestjs/testing';
import { getQueueToken } from '@nestjs/bullmq';
import { PrismaService } from '../../core/database/prisma.service';
import { QueueService } from '../../core/queue/queue.service';
import { QUEUES } from '../../core/queue/queue.constants';
import { MenuItemPricingService } from '../../shared/pricing/menu-item-pricing.service';
import { SpaceAccessService } from '../../core/auth/space-access.service';
import { spaceAccessStub } from '../../core/auth/space-access.testing';
import { LogisticsElementScopeService } from './services/logistics-element-scope.service';
import { StockItemIdentityService } from './services/stock-item-identity.service';
import { RecipeExplosionService } from './services/recipe-explosion.service';
import { StockReferentialService } from './services/stock-referential.service';
import { StockMovementService } from './services/stock-movement.service';
import { StockLossService } from './services/stock-loss.service';
import { StockLevelService } from './services/stock-level.service';
import { StockReconciliationService } from './services/stock-reconciliation.service';
import { SalesSimulationService } from './services/sales-simulation.service';

describe('LogisticsService — readyForSale display logic', () => {
  let recipeExplosionService: any; // any : la spec teste aussi des méthodes privées
  let stockReferentialService: any; // any : la spec teste aussi des méthodes privées
  let stockMovementService: any; // any : la spec teste aussi des méthodes privées
  let stockLevelService: any; // any : la spec teste aussi des méthodes privées
  let salesSimulationService: any; // any : la spec teste aussi des méthodes privées

  const mockPrisma: any = {
    menuItem: { findMany: jest.fn(), findFirst: jest.fn() },
    menuComponent: { findMany: jest.fn() },
    marketPrice: { findMany: jest.fn(), findFirst: jest.fn() },
    spaceElement: { findFirst: jest.fn() },
    stockLevel: { findUnique: jest.fn().mockResolvedValue(null) },
    $transaction: jest.fn(),
  };
  const mockPricingService: any = {
    getTenantDefaultVatRate: jest.fn().mockResolvedValue(null),
  };

  // itemRefsCache/componentRefsCache/perUnitCache : caches par requête ajoutés à
  // RecipeCtx après l'écriture de cette spec — sans eux, `ctx.itemRefsCache.get`
  // jetait TypeError (10 tests cassés).
  const emptyCtx = () => ({
    comboByName: new Map(),
    mpByName: new Map(),
    componentById: new Map(),
    itemRefsCache: new Map(),
    componentRefsCache: new Map(),
    perUnitCache: new Map(),
  });

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LogisticsElementScopeService,
        StockItemIdentityService,
        RecipeExplosionService,
        StockReferentialService,
        StockMovementService,
        StockLossService,
        StockLevelService,
        StockReconciliationService,
        SalesSimulationService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: QueueService, useValue: { queueAggregationJob: jest.fn() } },
        {
          provide: getQueueToken(QUEUES.SIMULATION),
          useValue: {
            upsertJobScheduler: jest.fn().mockResolvedValue(undefined),
            removeJobScheduler: jest.fn().mockResolvedValue(true),
          },
        },
        { provide: MenuItemPricingService, useValue: mockPricingService },
        { provide: SpaceAccessService, useValue: spaceAccessStub() },
      ],
    }).compile();
    recipeExplosionService = module.get<RecipeExplosionService>(RecipeExplosionService);
    stockReferentialService = module.get<StockReferentialService>(StockReferentialService);
    stockMovementService = module.get<StockMovementService>(StockMovementService);
    stockLevelService = module.get<StockLevelService>(StockLevelService);
    salesSimulationService = module.get<SalesSimulationService>(SalesSimulationService);
    jest.clearAllMocks();
  });

  describe('itemRefsForMenuItem — Gap 1 (MenuItem readyForSale=Yes counted as itself)', () => {
    it('uses the MenuItem own inventoryPackagingType/inventoryNumberOfUnits when it is not collapsed to a single ingredient', () => {
      const item = {
        id: 'mi-1',
        name: 'Coca-Cola CAN',
        picture: null,
        readyForSale: 'Yes',
        ingredients: [], // 0 ingredients -> no single-ingredient collapse
        components: [],
        packagings: [],
        inventoryPackagingType: 'Box',
        inventoryNumberOfUnits: 24,
      };

      const refs = recipeExplosionService.itemRefsForMenuItem(item, emptyCtx());

      expect(refs).toEqual([
        { key: 'Coca-Cola CAN', id: 'mi-1', kind: 'product', refKind: 'menuItem', unit: null, marketPriceId: null, unitsPerPack: 24, packagingType: 'Box', picture: null },
      ]);
    });

    it('uses the MenuItem own packaging on the degenerate fallback (no ingredients/components/packagings at all)', () => {
      const item = {
        id: 'mi-2', name: 'Empty Product', picture: null, readyForSale: 'No',
        ingredients: [], components: [], packagings: [],
        inventoryPackagingType: 'Bag', inventoryNumberOfUnits: 10,
      };

      const refs = recipeExplosionService.itemRefsForMenuItem(item, emptyCtx());

      expect(refs).toEqual([
        { key: 'Empty Product', id: 'mi-2', kind: 'product', refKind: 'menuItem', unit: null, marketPriceId: null, unitsPerPack: 10, packagingType: 'Bag', picture: null },
      ]);
    });
  });

  // Décision Q13 (Bertrand, 2026-08-04) + BUG-260-02 : un Component n'est plus jamais
  // décomposé (ni au stock-up, ni à l'inventaire, ni au réarmement). Il est suivi tel quel,
  // quel que soit son readyForSale, avec son propre conditionnement.
  describe('componentRefsForComponent — Q13 (un composant est suivi tel quel)', () => {
    const expectedLeaf = (comp: any) => ({
      key: comp.name, id: comp.id, kind: 'component', refKind: 'menuComponent', unit: comp.unit,
      marketPriceId: null, unitsPerPack: comp.packedUnits, packagingType: comp.inventoryPackaging, picture: null,
    });

    it('compte un composant comme lui-même, avec son packedUnits/inventoryPackaging', () => {
      const comp = {
        id: 'comp-1', name: 'Cheddar Tranche', unit: 'Pc', readyForSale: 'Yes',
        packedUnits: 12, inventoryPackaging: 'Sac', ingredients: [], children: [],
      };
      expect(recipeExplosionService.componentRefsForComponent(comp, emptyCtx())).toEqual([expectedLeaf(comp)]);
    });

    it('ne décompose pas un composant readyForSale=No en ses ingrédients', () => {
      const comp = {
        id: 'comp-2', name: 'Sauce Base', unit: 'L', readyForSale: 'No',
        packedUnits: null, inventoryPackaging: null,
        ingredients: [
          { quantity: 1, ingredient: { id: 'ing-1', name: 'Sugar', recipeUnit: 'g', marketPrice: { id: 'mp-1', itemName: 'Sugar', packedUnits: 5, inventoryPackaging: 'Bag' } } },
        ],
        children: [],
      };
      expect(recipeExplosionService.componentRefsForComponent(comp, emptyCtx())).toEqual([expectedLeaf(comp)]);
    });

    it('ne descend pas dans les sous-composants', () => {
      const parent = {
        id: 'comp-2', name: 'Parent Component', unit: 'Pc', readyForSale: 'No',
        packedUnits: null, inventoryPackaging: null, ingredients: [],
        children: [{ quantity: 1, child: { id: 'comp-3', name: 'Sub Component', unit: 'Pc' } }],
      };
      const ctx = emptyCtx();
      ctx.componentById.set('comp-3', { id: 'comp-3', name: 'Sub Component', unit: 'Pc', ingredients: [], children: [] });
      expect(recipeExplosionService.componentRefsForComponent(parent, ctx)).toEqual([expectedLeaf(parent)]);
    });

    it('termine sur un cycle ComponentComponent', () => {
      const compA: any = {
        id: 'comp-a', name: 'A', unit: 'Pc', readyForSale: 'No',
        packedUnits: 3, inventoryPackaging: 'Box', ingredients: [],
        children: [{ quantity: 1, child: { id: 'comp-b', name: 'B', unit: 'Pc' } }],
      };
      const ctx = emptyCtx();
      ctx.componentById.set('comp-a', compA);
      ctx.componentById.set('comp-b', { id: 'comp-b', name: 'B', unit: 'Pc', ingredients: [], children: [{ quantity: 1, child: { id: 'comp-a' } }] });
      expect(recipeExplosionService.componentRefsForComponent(compA, ctx)).toEqual([expectedLeaf(compA)]);
    });
  });

  describe('itemRefsForMenuItem — un MenuItem readyForSale=No référence ses composants tels quels', () => {
    it('émet le composant lui-même, pas ses ingrédients', () => {
      const fullComp = {
        id: 'comp-5', name: 'Bun - Burger', unit: 'Pc', readyForSale: 'No',
        packedUnits: null, inventoryPackaging: null,
        ingredients: [
          { quantity: 1, ingredient: { id: 'ing-2', name: 'Flour', recipeUnit: 'kg', marketPrice: { id: 'mp-2', itemName: 'Flour', packedUnits: 25, inventoryPackaging: 'Sac' } } },
        ],
        children: [],
      };
      const item = {
        id: 'mi-3', name: 'Burger Seul', picture: null, readyForSale: 'No',
        ingredients: [], packagings: [],
        components: [{ numberOfUnits: 1, component: { id: 'comp-5', name: 'Bun - Burger', unit: 'Pc' } }],
      };
      const ctx = emptyCtx();
      ctx.componentById.set('comp-5', fullComp);

      expect(recipeExplosionService.itemRefsForMenuItem(item, ctx)).toEqual([
        { key: 'Bun - Burger', id: 'comp-5', kind: 'component', refKind: 'menuComponent', unit: 'Pc', marketPriceId: null, unitsPerPack: null, packagingType: null, picture: null },
      ]);
    });
  });

  describe('itemRefsForMenuItem — BUG-002/Q18 (comboItem=Yes always explodes, independent of readyForSale)', () => {
    it('explodes a comboItem=Yes item into its ingredients even when readyForSale=Yes', () => {
      const combo = {
        id: 'mi-combo-1', name: 'Menu Burger', picture: null,
        comboItem: 'Yes', readyForSale: 'Yes',
        ingredients: [
          { numberOfUnits: 1, ingredient: { id: 'ing-3', name: 'Bun', recipeUnit: 'pc', marketPrice: { id: 'mp-3', itemName: 'Bun', packedUnits: 1, inventoryPackaging: null } } },
        ],
        components: [],
        packagings: [],
      };

      const refs = recipeExplosionService.itemRefsForMenuItem(combo, emptyCtx());

      expect(refs).toEqual([
        { key: 'Bun', id: 'mp-3', kind: 'ingredient', refKind: 'marketPrice', unit: 'pc', marketPriceId: 'mp-3', unitsPerPack: 1, packagingType: null, picture: null },
      ]);
      // Ne doit PLUS être compté comme son propre produit.
      expect(refs.some((r: any) => r.key === 'Menu Burger')).toBe(false);
    });
  });

  describe('itemRefsForMenuItem — combo composé de menu items (MenuItemCombo, retour Bertrand 2026-10-09)', () => {
    const coca = {
      id: 'mi-coca', name: 'Coca-Cola CAN 33cl', picture: null, readyForSale: 'No', comboItem: 'No',
      ingredients: [
        { numberOfUnits: 1, ingredient: { id: 'ing-coca', name: 'Coca-Cola Original - CAN 33CL', recipeUnit: 'Pc', marketPrice: { id: 'mp-coca', itemName: 'Coca-Cola Original - CAN 33CL', packedUnits: 24, inventoryPackaging: 'Pack' } } },
      ],
      components: [], packagings: [], comboChildren: [],
    };
    const chips = {
      id: 'mi-chips', name: 'Chips', picture: null, readyForSale: 'Yes', comboItem: 'No',
      ingredients: [], components: [], packagings: [], comboChildren: [],
      inventoryPackagingType: 'Carton', inventoryNumberOfUnits: 30,
    };
    const ctxWithChildren = () => ({ ...emptyCtx(), comboChildById: new Map<string, any>([['mi-coca', coca], ['mi-chips', chips]]) });

    it('remplace le combo par ses enfants, chacun selon sa propre règle', () => {
      const combo = {
        id: 'mi-combo', name: 'Combo Croque/Chips/Coca', picture: null, readyForSale: 'No', comboItem: 'No',
        ingredients: [], components: [], packagings: [],
        comboChildren: [{ childId: 'mi-coca' }, { childId: 'mi-chips' }],
      };
      const keys = recipeExplosionService.itemRefsForMenuItem(combo, ctxWithChildren()).map((r: any) => r.key);
      expect(keys).toEqual(['Coca-Cola Original - CAN 33CL', 'Chips']);
    });

    it('ouvre le combo même marqué readyForSale=Yes', () => {
      const combo = {
        id: 'mi-combo-yes', name: 'Combo Yes', picture: null, readyForSale: 'Yes', comboItem: 'No',
        ingredients: [], components: [], packagings: [], comboChildren: [{ childId: 'mi-coca' }],
      };
      const keys = recipeExplosionService.itemRefsForMenuItem(combo, ctxWithChildren()).map((r: any) => r.key);
      expect(keys).toEqual(['Coca-Cola Original - CAN 33CL']);
    });

    it('loadRecipeContext : un enfant déjà vendu dans le même PDV sert d’enfant au combo (cas réel Erdre 4)', async () => {
      const combo = {
        id: 'mi-combo', name: 'Combo Croque/Chips/Coca', picture: null, readyForSale: 'No', comboItem: 'No',
        ingredients: [], components: [], packagings: [], comboChildren: [{ childId: 'mi-coca' }, { childId: 'mi-chips' }],
      };
      mockPrisma.menuItem.findMany.mockResolvedValue([]);
      mockPrisma.marketPrice.findMany.mockResolvedValue([]);
      const ctx = await recipeExplosionService.loadRecipeContext([combo, coca, chips], 'tenant-1');
      // Enfants déjà en mémoire : aucune requête, et le combo est bien déplié.
      expect(mockPrisma.menuItem.findMany).not.toHaveBeenCalled();
      const keys = recipeExplosionService.itemRefsForMenuItem(combo, ctx).map((r: any) => r.key);
      expect(keys).toEqual(['Coca-Cola Original - CAN 33CL', 'Chips']);
    });

    it('enfant introuvable (supprimé) : le combo reste compté comme lui-même', () => {
      const combo = {
        id: 'mi-combo-orphan', name: 'Combo vide', picture: null, readyForSale: 'No', comboItem: 'No',
        ingredients: [], components: [], packagings: [], comboChildren: [{ childId: 'mi-absent' }],
      };
      const keys = recipeExplosionService.itemRefsForMenuItem(combo, ctxWithChildren()).map((r: any) => r.key);
      expect(keys).toEqual(['Combo vide']);
    });
  });

  describe('explodeSalesToConsumption — BUG-002/Q18 (comboItem=Yes always explodes)', () => {
    it('explodes a sold comboItem=Yes/readyForSale=Yes item into its constituents instead of counting it as itself', async () => {
      mockPrisma.menuItem.findMany.mockResolvedValueOnce([
        {
          id: 'mi-combo-2', name: 'Menu Burger', readyForSale: 'Yes', comboItem: 'Yes', numberOfPiecesRecipe: 1,
          ingredients: [{ numberOfUnits: 1, ingredient: { name: 'Bun' } }],
          components: [],
        },
      ]);
      // Pas de components -> aucun nom à widen pour les combos, pas de 2e appel findMany.
      mockPrisma.menuComponent.findMany.mockResolvedValue([]);

      const raw = [{ elementId: 'el-1', menuItemId: 'mi-combo-2', eventId: null, eventName: null, qty: 2, lastAt: new Date('2026-07-24') }];
      const consumption = await recipeExplosionService.explodeSalesToConsumption(raw, 'tenant-1');

      expect(consumption).toEqual([{ elementId: 'el-1', itemKey: 'Bun', quantity: 2 }]);
    });
  });

  describe('explodeSalesToConsumption : identité catalogue sur les lignes (BUG-378-02, ADR-0006)', () => {
    it('porte (itemKind, itemRefId) : marketPrice pour un ingrédient lié, ingredient sinon, menuItem pour un readyForSale=Yes', async () => {
      mockPrisma.menuItem.findMany.mockResolvedValueOnce([
        {
          id: 'mi-pinte', name: 'Pinte', readyForSale: 'No', comboItem: 'No', numberOfPiecesRecipe: 1,
          ingredients: [
            { numberOfUnits: 0.5, ingredient: { id: 'ing-fut', name: 'Fût 30L', marketPriceId: 'mp-fut' } },
            { numberOfUnits: 1, ingredient: { id: 'ing-gobelet', name: 'Gobelet', marketPriceId: null } },
          ],
          components: [],
        },
        {
          id: 'mi-coca', name: 'Coca 33cl', readyForSale: 'Yes', comboItem: 'No', numberOfPiecesRecipe: 1,
          ingredients: [], components: [],
        },
      ]);
      mockPrisma.menuComponent.findMany.mockResolvedValue([]);

      const raw = [
        { elementId: 'el-1', menuItemId: 'mi-pinte', eventId: null, eventName: null, qty: 2, lastAt: new Date('2026-09-05') },
        { elementId: 'el-1', menuItemId: 'mi-coca', eventId: null, eventName: null, qty: 3, lastAt: new Date('2026-09-05') },
      ];
      const consumption = await recipeExplosionService.explodeSalesToConsumption(raw, 'tenant-1');

      expect(consumption).toEqual(
        expect.arrayContaining([
          { elementId: 'el-1', itemKey: 'Fût 30L', quantity: 1, itemKind: 'marketPrice', itemRefId: 'mp-fut' },
          { elementId: 'el-1', itemKey: 'Gobelet', quantity: 2, itemKind: 'ingredient', itemRefId: 'ing-gobelet' },
          { elementId: 'el-1', itemKey: 'Coca 33cl', quantity: 3, itemKind: 'menuItem', itemRefId: 'mi-coca' },
        ]),
      );
      expect(consumption).toHaveLength(3);
    });

    it('identité inconnue (ingrédient sans id) → aucun champ ajouté, contrat itemKey/quantity inchangé', async () => {
      mockPrisma.menuItem.findMany.mockResolvedValueOnce([
        {
          id: 'mi-1', name: 'Plat', readyForSale: 'No', comboItem: 'No', numberOfPiecesRecipe: 1,
          ingredients: [{ numberOfUnits: 1, ingredient: { name: 'Sel' } }],
          components: [],
        },
      ]);
      mockPrisma.menuComponent.findMany.mockResolvedValue([]);
      const raw = [{ elementId: 'el-1', menuItemId: 'mi-1', eventId: null, eventName: null, qty: 1, lastAt: new Date('2026-09-05') }];
      const consumption = await recipeExplosionService.explodeSalesToConsumption(raw, 'tenant-1');
      expect(consumption).toEqual([{ elementId: 'el-1', itemKey: 'Sel', quantity: 1 }]);
      expect(Object.keys(consumption[0])).toEqual(['elementId', 'itemKey', 'quantity']);
    });
  });

  describe('explodeSalesToConsumption — Path B parity with Path A', () => {
    it('compte les ventes d’un composant comme le composant lui-même (Q13), avec son identité catalogue', async () => {
      mockPrisma.menuItem.findMany.mockResolvedValueOnce([
        {
          id: 'mi-4', name: 'Burger Seul', readyForSale: 'No', comboItem: 'No', numberOfPiecesRecipe: 1,
          ingredients: [],
          components: [{
            numberOfUnits: 1,
            component: {
              id: 'comp-6', name: 'Bun - Burger', readyForSale: 'No', numberOfUnitsRecipe: 1,
              ingredients: [{ quantity: 1, ingredient: { name: 'Flour', marketPrice: { itemName: 'Flour' } } }],
              children: [],
            },
          }],
        },
      ]);
      // No combo names referenced -> loop over components finds nothing new to widen for combos.
      mockPrisma.menuItem.findMany.mockResolvedValueOnce([]);
      // No cycle/grandchildren to widen for components.
      mockPrisma.menuComponent.findMany.mockResolvedValue([]);

      const raw = [{ elementId: 'el-1', menuItemId: 'mi-4', eventId: null, eventName: null, qty: 3, lastAt: new Date('2026-07-15') }];
      const consumption = await recipeExplosionService.explodeSalesToConsumption(raw, 'tenant-1');

      expect(consumption).toEqual([{ elementId: 'el-1', itemKey: 'Bun - Burger', quantity: 3, itemKind: 'menuComponent', itemRefId: 'comp-6' }]);
    });
  });

  // Onglet Inventaire live (tracker front #22, LIVE_API_GUIDE.md §3) : reformate getStock() en
  // arbre Shop→items + index inversé Item→shops. Pas de nouvelle source/formule — on spy sur
  // getStock (déjà réel en production, non testé unitairement ici faute de mocks Prisma pour ses
  // nombreuses dépendances) pour isoler la seule logique neuve : le reformatage.
  describe('getLiveInventory', () => {
    it('builds the shop→items tree, enriching each item with its StockLevel and derived consumption', async () => {
      jest.spyOn(stockLevelService, 'getStock').mockResolvedValue({
        elements: [
          {
            id: 'shop-1', name: 'Bar Nord', type: 'fnb_bar',
            items: [{ name: 'Heineken 33cl', id: 'mi-1', kind: 'product', unitsPerPack: 24, marketPriceId: 'mp-1' }],
          },
          {
            id: 'storage-1', name: 'Réserve', type: 'storage',
            items: [{ name: 'Heineken 33cl', id: 'mi-1', kind: 'product', unitsPerPack: 24, marketPriceId: 'mp-1' }],
          },
        ],
        levels: [{ elementId: 'shop-1', itemKey: 'Heineken 33cl', packedUnits: 5, looseUnits: 3, unitsPerPack: 24, marketPriceId: 'mp-1' }],
        consumption: [{ elementId: 'shop-1', itemKey: 'Heineken 33cl', quantity: 12 }],
      } as any);

      const result = await stockLevelService.getLiveInventory('space-1', 'tenant-1');

      // Storage exclu — l'onglet Live est scopé aux shops (11_LIVE.md §3 : "par Shop", pas storage).
      expect(result.shops).toEqual([
        {
          shopId: 'shop-1',
          shopName: 'Bar Nord',
          items: [{
            itemKey: 'Heineken 33cl',
            itemKind: null,
            itemRefId: 'mi-1',
            unit: null,
            packedUnits: 5,
            looseUnits: 3,
            unitsPerPack: 24,
            marketPriceId: 'mp-1',
            consumedLoose: 12,
          }],
        },
      ]);
    });

    it('defaults packedUnits/looseUnits/consumedLoose to 0 when no StockLevel/consumption row exists yet', async () => {
      jest.spyOn(stockLevelService, 'getStock').mockResolvedValue({
        elements: [
          { id: 'shop-1', name: 'Bar Nord', type: 'fnb_bar', items: [{ name: 'Nouveau Cocktail', id: 'mi-2', kind: 'product', unitsPerPack: null, marketPriceId: null }] },
        ],
        levels: [],
        consumption: [],
      } as any);

      const result = await stockLevelService.getLiveInventory('space-1', 'tenant-1');

      expect(result.shops[0].items[0]).toEqual({
        itemKey: 'Nouveau Cocktail',
        itemKind: null,
        itemRefId: 'mi-2',
        unit: null,
        packedUnits: 0,
        looseUnits: 0,
        unitsPerPack: null,
        marketPriceId: null,
        consumedLoose: 0,
      });
    });

    it('builds the inverted item→shops index from the same data, sorted by itemKey', async () => {
      jest.spyOn(stockLevelService, 'getStock').mockResolvedValue({
        elements: [
          { id: 'shop-1', name: 'Bar Nord', type: 'fnb_bar', items: [{ name: 'Heineken 33cl', id: 'mi-1', kind: 'product', unitsPerPack: 24, marketPriceId: 'mp-1' }] },
          { id: 'shop-2', name: 'Bar Sud', type: 'fnb_bar', items: [{ name: 'Heineken 33cl', id: 'mi-1', kind: 'product', unitsPerPack: 24, marketPriceId: 'mp-1' }, { name: 'Coca-Cola', id: 'mi-3', kind: 'product', unitsPerPack: null, marketPriceId: null }] },
        ],
        levels: [
          { elementId: 'shop-1', itemKey: 'Heineken 33cl', packedUnits: 5, looseUnits: 0, unitsPerPack: 24, marketPriceId: 'mp-1' },
          { elementId: 'shop-2', itemKey: 'Heineken 33cl', packedUnits: 2, looseUnits: 1, unitsPerPack: 24, marketPriceId: 'mp-1' },
        ],
        consumption: [],
      } as any);

      const result = await stockLevelService.getLiveInventory('space-1', 'tenant-1');

      expect(result.items).toEqual([
        { itemKey: 'Coca-Cola', itemKind: null, itemRefId: 'mi-3', unit: null, shops: [{ shopId: 'shop-2', shopName: 'Bar Sud', packedUnits: 0, looseUnits: 0, unitsPerPack: null, marketPriceId: null, consumedLoose: 0 }] },
        {
          itemKey: 'Heineken 33cl',
          itemKind: null,
          itemRefId: 'mi-1',
          unit: null,
          shops: [
            { shopId: 'shop-1', shopName: 'Bar Nord', packedUnits: 5, looseUnits: 0, unitsPerPack: 24, marketPriceId: 'mp-1', consumedLoose: 0 },
            { shopId: 'shop-2', shopName: 'Bar Sud', packedUnits: 2, looseUnits: 1, unitsPerPack: 24, marketPriceId: 'mp-1', consumedLoose: 0 },
          ],
        },
      ]);
    });
  });

  describe('createMovement — BUG-049 (marketPriceId must match itemKey)', () => {
    const validElement = {
      id: 'el-1',
      name: 'Bar Nord',
      floor: { config: { spaceId: 'space-1' } },
      forecourt: null,
      externalMerch: null,
      zone: null,
    };
    const baseDto = {
      spaceId: 'space-1',
      elementId: 'el-1',
      itemKey: 'Heineken 33cl',
      direction: 'add' as const,
      packed: 1,
      loose: 0,
      reason: 'DELIVERY' as const,
    };

    it('rejects a marketPriceId whose itemName does not match the itemKey', async () => {
      mockPrisma.spaceElement.findFirst.mockResolvedValueOnce(validElement);
      mockPrisma.marketPrice.findFirst.mockResolvedValueOnce({ packedUnits: 24, itemName: 'Coca 33cl' });

      await expect(
        stockMovementService.createMovement({ ...baseDto, marketPriceId: 'mp-mismatch' }, 'tenant-1'),
      ).rejects.toThrow('ne correspond pas');
    });

    it('accepts a marketPriceId whose itemName matches the itemKey (case/whitespace-insensitive)', async () => {
      mockPrisma.spaceElement.findFirst.mockResolvedValueOnce(validElement);
      // Résolution d'identité catalogue (ADR-0006) : aucun article homonyme trouvé.
      mockPrisma.marketPrice.findMany.mockResolvedValueOnce([]);
      mockPrisma.ingredient = { findMany: jest.fn().mockResolvedValue([]) };
      mockPrisma.packaging = { findMany: jest.fn().mockResolvedValue([]) };
      mockPrisma.menuComponent.findMany.mockResolvedValueOnce([]);
      mockPrisma.menuItem.findMany.mockResolvedValueOnce([]);
      mockPrisma.marketPrice.findFirst.mockResolvedValueOnce({ packedUnits: 24, itemName: '  heineken 33cl  ' });
      const tx = {
        stockLevel: {
          findUnique: jest.fn().mockResolvedValue(null),
          create: jest.fn().mockResolvedValue({ id: 'level-1' }),
        },
        stockMovement: { create: jest.fn().mockResolvedValue({ id: 'mv-1' }) },
      };
      mockPrisma.$transaction = jest.fn((cb: any) => cb(tx));

      await expect(
        stockMovementService.createMovement({ ...baseDto, marketPriceId: 'mp-ok' }, 'tenant-1'),
      ).resolves.toBeDefined();
    });
  });

  describe('dépôts « Ventilation » (réponse Bertrand 2026-10-08)', () => {
    const dto = {
      spaceId: 'space-1',
      elementId: 'el-1',
      itemKey: 'Heineken 33cl',
      direction: 'add' as const,
      packed: 1,
      loose: 0,
      reason: 'VENTILATION' as const,
      eventId: 'ev-1',
    };

    it('refuse un dépôt VENTILATION sans eventId', async () => {
      await expect(stockMovementService.createMovement({ ...dto, eventId: undefined }, 'tenant-1')).rejects.toThrow('eventId requis');
    });

    it('refuse un retrait VENTILATION', async () => {
      await expect(stockMovementService.createMovement({ ...dto, direction: 'remove' }, 'tenant-1')).rejects.toThrow('réservé aux ajouts');
    });

    it("refuse une seconde annulation d'un même mouvement (index unique)", async () => {
      mockPrisma.spaceElement.findFirst.mockResolvedValueOnce({
        id: 'el-1', name: 'Bar', floor: { config: { spaceId: 'space-1' } }, forecourt: null, externalMerch: null, zone: null,
      });
      mockPrisma.$transaction = jest.fn().mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x' }),
      );
      await expect(
        stockMovementService.writeReversal(
          { id: 'mv-1', tenantId: 'tenant-1', spaceId: 'space-1', elementId: 'el-1', itemKey: 'Coca', itemKind: null, itemRefId: null,
            menuItemId: null, marketPriceId: null, packedDelta: 2, looseDelta: 0, reason: 'VENTILATION', eventId: 'ev-1', note: null },
          'user-1',
        ),
      ).rejects.toThrow('déjà annulé');
    });
  });

  describe('deriveEventConsumption — ventes d’un event explosées (Q35 Option 1)', () => {
    // Le mock partagé du haut de fichier ne porte que menuItem/menuComponent/
    // marketPrice — on greffe ici les tables de la méthode (cast any : objet
    // littéral figé par l'inférence TS).
    const p = mockPrisma as any;
    const mockPrismaFull = () => {
      p.space = { findFirst: jest.fn().mockResolvedValue({ id: 'space-1' }) };
      p.event = {
        findFirst: jest.fn().mockResolvedValue({
          id: 'ev-1',
          name: 'Match test',
          eventDate: new Date('2026-07-30T00:00:00Z'),
          eventEndDate: null,
        }),
      };
      p.spaceElement = { findMany: jest.fn().mockResolvedValue([{ id: 'shop-1' }, { id: 'shop-2' }]) };
      // BUG-378-02 : findMany (un espace peut être alimenté par plusieurs intégrations).
      p.locationSpaceMapping = { findMany: jest.fn().mockResolvedValue([{ salesLocationId: 'integ-1' }]) };
      p.$queryRaw = jest.fn().mockResolvedValue([]);
    };

    beforeEach(() => mockPrismaFull());

    it('BUG-378-02 : espace alimenté par DEUX intégrations → les deux entrent dans la clause (Stade Jean Bouin PFC + SFP)', async () => {
      p.locationSpaceMapping.findMany.mockResolvedValueOnce([
        { salesLocationId: 'integ-pfc' },
        { salesLocationId: 'integ-sfp' },
      ]);
      jest.spyOn(recipeExplosionService, 'explodeSalesToConsumption').mockResolvedValue([]);
      await stockLevelService.deriveEventConsumption('space-1', 'ev-1', 'tenant-1');
      expect(p.$queryRaw).toHaveBeenCalledTimes(1);
      const sql = p.$queryRaw.mock.calls[0][0];
      expect(sql.values).toEqual(expect.arrayContaining(['integ-pfc', 'integ-sfp']));
      expect(sql.sql).toMatch(/"integrationId" IN \(/);
    });

    it('BUG-378-02 : aucune intégration mappée → mode dégradé sans clause intégration (PdV de l’espace seulement)', async () => {
      p.locationSpaceMapping.findMany.mockResolvedValueOnce([]);
      jest.spyOn(recipeExplosionService, 'explodeSalesToConsumption').mockResolvedValue([]);
      await stockLevelService.deriveEventConsumption('space-1', 'ev-1', 'tenant-1');
      const sql = p.$queryRaw.mock.calls[0][0];
      expect(sql.sql).not.toMatch(/"integrationId" IN/);
      expect(sql.sql).not.toMatch(/"spaceElementId" IS NULL/);
    });

    it('404 quand l’event n’appartient pas au space/tenant (pas de fenêtre arbitraire)', async () => {
      p.event.findFirst.mockResolvedValueOnce(null);
      await expect(stockLevelService.deriveEventConsumption('space-1', 'ev-x', 'tenant-1')).rejects.toThrow(
        'Event ev-x not found in space space-1',
      );
    });

    it('partitionne : ligne mappée → explosion ; PdV hors espace et produit non mappé → unjoined, jamais avalés', async () => {
      p.$queryRaw.mockResolvedValueOnce([
        { elementId: 'shop-1', menuItemId: 'mi-1', locationName: 'Buvette Nord', productName: 'PINTE', qty: 140 },
        { elementId: null, menuItemId: 'mi-1', locationName: 'POS fantôme', productName: 'PINTE', qty: 3 },
        { elementId: 'shop-1', menuItemId: null, locationName: 'Buvette Nord', productName: 'Produit inconnu', qty: 2 },
      ]);
      const explode = jest
        .spyOn(recipeExplosionService, 'explodeSalesToConsumption')
        .mockResolvedValue([{ elementId: 'shop-1', itemKey: 'Budweiser Fût', quantity: 7 }]);

      const result = await stockLevelService.deriveEventConsumption('space-1', 'ev-1', 'tenant-1');

      expect(explode).toHaveBeenCalledWith(
        [expect.objectContaining({ elementId: 'shop-1', menuItemId: 'mi-1', qty: 140 })],
        'tenant-1',
      );
      expect(result.lines).toEqual([{ elementId: 'shop-1', itemKey: 'Budweiser Fût', quantity: 7 }]);
      expect(result.unjoined).toEqual({
        shopNames: ['POS fantôme'],
        productNames: ['Produit inconnu'],
        units: 5,
      });
    });

    it('aucune vente → lines vides, unjoined null (le front distingue « 0 vente » de « échec réseau »)', async () => {
      const explode = jest.spyOn(recipeExplosionService, 'explodeSalesToConsumption').mockResolvedValue([]);
      const result = await stockLevelService.deriveEventConsumption('space-1', 'ev-1', 'tenant-1');
      expect(explode).toHaveBeenCalledWith([], 'tenant-1');
      expect(result).toEqual({ eventId: 'ev-1', eventName: 'Match test', lines: [], unjoined: null, elementNames: {} });
    });

    it('BUG-378-02 : renvoie le NOM des PdV vendeurs (un PdV non compté ne peut pas être nommé par le client)', async () => {
      jest.spyOn(recipeExplosionService, 'explodeSalesToConsumption').mockResolvedValue([
        { elementId: 'shop-1', itemKey: 'Coca', quantity: 3 },
        { elementId: 'shop-2', itemKey: 'Coca', quantity: 1 },
        { elementId: 'shop-1', itemKey: 'Bun', quantity: 2 },
      ]);
      p.spaceElement.findMany.mockResolvedValueOnce([{ id: 'shop-1' }, { id: 'shop-2' }]);
      p.spaceElement.findMany.mockResolvedValueOnce([
        { id: 'shop-1', name: 'Click & Collect' },
        { id: 'shop-2', name: 'Live Order' },
      ]);
      const result = await stockLevelService.deriveEventConsumption('space-1', 'ev-1', 'tenant-1');
      expect(result.elementNames).toEqual({ 'shop-1': 'Click & Collect', 'shop-2': 'Live Order' });
      // Dictionnaire, pas un champ par ligne : le même PdV revient sur des centaines de lignes.
      expect(result.lines[0]).not.toHaveProperty('elementName');
    });

    it('espace sans PdV → réponse vide sans requête ventes (pas de fenêtre tenant-wide)', async () => {
      p.spaceElement.findMany.mockResolvedValueOnce([]);
      const result = await stockLevelService.deriveEventConsumption('space-1', 'ev-1', 'tenant-1');
      expect(p.$queryRaw).not.toHaveBeenCalled();
      expect(result.lines).toEqual([]);
    });
  });

  describe('runs d’auto-simulation QA (11_LIVE.md — startSimulationRun/stopSimulationRun)', () => {
    const p = mockPrisma as any;
    let simulationQueue: { upsertJobScheduler: jest.Mock; removeJobScheduler: jest.Mock };

    beforeEach(() => {
      p.space = { findFirst: jest.fn().mockResolvedValue({ id: 'space-1' }) };
      p.simulationRun = {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      };
      simulationQueue = salesSimulationService['simulationQueue'];
    });

    it('startSimulationRun est idempotent : un run déjà actif est renvoyé tel quel, pas de doublon ni de nouveau scheduler', async () => {
      const existing = { id: 'run-1', status: 'active' };
      p.simulationRun.findFirst.mockResolvedValue(existing);

      const result = await salesSimulationService.startSimulationRun('space-1', 'tenant-1', 'user-1', { intervalMs: 10000 });

      expect(result).toBe(existing);
      expect(p.simulationRun.create).not.toHaveBeenCalled();
      expect(simulationQueue.upsertJobScheduler).not.toHaveBeenCalled();
    });

    it('startSimulationRun crée le run + programme le Job Scheduler quand aucun run actif n’existe', async () => {
      p.simulationRun.findFirst.mockResolvedValue(null);
      const created = { id: 'run-2', status: 'active' };
      p.simulationRun.create.mockResolvedValue(created);

      const result = await salesSimulationService.startSimulationRun('space-1', 'tenant-1', 'user-1', { intervalMs: 15000, realMode: false });

      expect(result).toBe(created);
      expect(p.simulationRun.create).toHaveBeenCalledWith({
        data: {
          tenantId: 'tenant-1',
          spaceId: 'space-1',
          intervalMs: 15000,
          realMode: false,
          configId: null,
          status: 'active',
          startedByUserId: 'user-1',
        },
      });
      expect(simulationQueue.upsertJobScheduler).toHaveBeenCalledWith(
        'run-2',
        { every: 15000 },
        { name: 'simulation-tick', data: { runId: 'run-2' } },
      );
    });

    it('stopSimulationRun sur un run déjà stoppé est un no-op (pas de removeJobScheduler ni update)', async () => {
      p.simulationRun.findFirst.mockResolvedValue({ id: 'run-3', status: 'stopped' });
      p.simulationRun.findUnique.mockResolvedValue({ id: 'run-3', status: 'stopped' });

      await salesSimulationService.stopSimulationRun('space-1', 'run-3', 'tenant-1', 'user-1');

      expect(simulationQueue.removeJobScheduler).not.toHaveBeenCalled();
      expect(p.simulationRun.update).not.toHaveBeenCalled();
    });

    it('stopSimulationRun sur un run actif retire le scheduler et marque stopped', async () => {
      p.simulationRun.findFirst.mockResolvedValue({ id: 'run-4', status: 'active' });
      p.simulationRun.findUnique.mockResolvedValue({ id: 'run-4', status: 'stopped' });

      await salesSimulationService.stopSimulationRun('space-1', 'run-4', 'tenant-1', 'user-1');

      expect(simulationQueue.removeJobScheduler).toHaveBeenCalledWith('run-4');
      expect(p.simulationRun.update).toHaveBeenCalledWith({
        where: { id: 'run-4' },
        data: expect.objectContaining({ status: 'stopped', stoppedByUserId: 'user-1' }),
      });
    });

    it('stopSimulationRun sur un run introuvable jette une 404', async () => {
      p.simulationRun.findFirst.mockResolvedValue(null);
      await expect(salesSimulationService.stopSimulationRun('space-1', 'run-x', 'tenant-1', 'user-1')).rejects.toThrow(
        'Run run-x introuvable',
      );
    });
  });

  describe('getSimulableShops — écarte les menu items à prix 0 (retour utilisateur 2026-08-03)', () => {
    const p = mockPrisma as any;

    // 2026-08-05 : l'éligibilité "simulable" lit désormais le prix catalogue
    // DataFriday de l'espace (SpaceMenuItem.priceTtc → MenuItem.basePrice), plus
    // SalesProduct.basePrice — même raison que simulateSale (menu item mappé à
    // plusieurs produits Weezevent, un doublon au prix incomplet ne doit plus
    // masquer un item au prix catalogue pourtant sain).
    it('ne retient que les menu items dont le prix catalogue DataFriday (espace) est > 0', async () => {
      jest.spyOn(stockReferentialService, 'getSpaceElementsWithItems').mockResolvedValue([
        {
          id: 'shop-1',
          name: 'Buvette',
          type: 'shop',
          provider: 'WEEZEVENT',
          items: [
            { usedIn: [{ id: 'mi-free', name: 'Sandwich' }, { id: 'mi-priced', name: 'Gaufre' }] },
          ],
        },
        { id: 'storage-1', name: 'Réserve', type: 'storage', items: [] },
        { id: 'shop-unmapped', name: 'Stand non mappé', type: 'shop', provider: null, items: [{ usedIn: [{ id: 'mi-orphan', name: 'X' }] }] },
      ]);
      p.productMapping = {
        findMany: jest.fn().mockResolvedValue([
          { menuItemId: 'mi-free' },
          { menuItemId: 'mi-priced' },
        ]),
      };
      p.menuItem.findMany.mockResolvedValue([
        { id: 'mi-free', basePrice: 0 },
        { id: 'mi-priced', basePrice: 6 },
      ]);
      p.spaceMenuItem = { findMany: jest.fn().mockResolvedValue([]) };

      const result = await stockReferentialService.getSimulableShops('space-1', 'tenant-1');

      expect(result).toEqual([{ id: 'shop-1', name: 'Buvette', menuItemIds: ['mi-priced'] }]);
      // storage exclu (type), shop non mappé exclu (provider null) — comportement déjà en place.
    });

    it('un override SpaceMenuItem.priceTtc prime sur MenuItem.basePrice', async () => {
      jest.spyOn(stockReferentialService, 'getSpaceElementsWithItems').mockResolvedValue([
        {
          id: 'shop-1',
          name: 'Buvette',
          type: 'shop',
          provider: 'WEEZEVENT',
          items: [{ usedIn: [{ id: 'mi-override', name: 'Bière' }] }],
        },
      ]);
      p.productMapping = { findMany: jest.fn().mockResolvedValue([{ menuItemId: 'mi-override' }]) };
      // Catalogue global à 0€ (article pas encore configuré) mais prix posé pour CET espace.
      p.menuItem.findMany.mockResolvedValue([{ id: 'mi-override', basePrice: 0 }]);
      p.spaceMenuItem = { findMany: jest.fn().mockResolvedValue([{ menuItemId: 'mi-override', priceTtc: 5.5 }]) };

      const result = await stockReferentialService.getSimulableShops('space-1', 'tenant-1');

      expect(result).toEqual([{ id: 'shop-1', name: 'Buvette', menuItemIds: ['mi-override'] }]);
    });
  });

  // ── getExpectedStockIndex — attendus inventaire = état Logistic ─────────────
  // (décision JLH 2026-08-20) : les écrans Pre/Post-event Inventory affichent
  // EXACTEMENT le chiffre de l'écran Logistic. Chemin partagé avec getStock
  // (getLevelsAndConsumption) : niveau − consommation dérivée, casse de pack,
  // clamp ≥ 0 — miroir serveur du getter front `logistics/expectedFor`.

  describe('getExpectedStockIndex — attendus inventaire = état Logistic', () => {
    const p = mockPrisma as any;

    function wireStockTables({ levels = [], elementIds = ['el-1'], anchor = null }: any) {
      p.stockLevel = { findMany: jest.fn().mockResolvedValue(levels) };
      p.stockReconciliation = { findFirst: jest.fn().mockResolvedValue(anchor) };
      p.stockMovement = { findFirst: jest.fn().mockResolvedValue(null) };
      p.spaceElement.findMany = jest.fn().mockResolvedValue(elementIds.map((id: string) => ({ id })));
    }

    it('niveau − consommation, avec casse de pack et clamp ≥ 0 (miroir de expectedFor)', async () => {
      wireStockTables({
        levels: [{ elementId: 'el-1', itemKey: 'Bière', packedUnits: 2, looseUnits: 1, unitsPerPack: 6 }],
        anchor: { id: 'reco-1', createdAt: new Date('2026-08-01T00:00:00Z'), eventId: null },
      });
      jest.spyOn(recipeExplosionService, 'deriveSalesRaw').mockResolvedValue([{ raw: true }]);
      jest.spyOn(recipeExplosionService, 'explodeSalesToConsumption').mockResolvedValue([
        { elementId: 'el-1', itemKey: 'Bière', quantity: 7 },
      ]);

      const { index } = await stockLevelService.getExpectedStockIndex('space-1', 'tenant-1');

      // loose 1 − 7 = −6 → casse d'1 pack (6/pack) → packed 1, loose 0.
      expect(index.get('el-1::Bière')).toMatchObject({ packed: 1, loose: 0, unitsPerPack: 6 });
    });

    it('vente sur un niveau jamais approvisionné : entrée à 0 (comme l’écran Logistic), pas absente', async () => {
      wireStockTables({
        levels: [],
        anchor: { id: 'reco-1', createdAt: new Date('2026-08-01T00:00:00Z'), eventId: null },
      });
      jest.spyOn(recipeExplosionService, 'deriveSalesRaw').mockResolvedValue([{ raw: true }]);
      jest.spyOn(recipeExplosionService, 'explodeSalesToConsumption').mockResolvedValue([
        { elementId: 'el-1', itemKey: 'Frites', quantity: 4 },
      ]);

      const { index } = await stockLevelService.getExpectedStockIndex('space-1', 'tenant-1');

      expect(index.get('el-1::Frites')).toMatchObject({ packed: 0, loose: 0 });
    });

    it('sans ancre (ni reset ni mouvement) : aucune dérivation de ventes, l’état = les niveaux', async () => {
      wireStockTables({
        levels: [{ elementId: 'el-1', itemKey: 'Bière', packedUnits: 3, looseUnits: 0, unitsPerPack: null }],
        anchor: null,
      });
      const derive = jest.spyOn(recipeExplosionService, 'deriveSalesRaw');

      const { index, anchorAt } = await stockLevelService.getExpectedStockIndex('space-1', 'tenant-1');

      expect(anchorAt).toBeNull();
      expect(derive).not.toHaveBeenCalled();
      expect(index.get('el-1::Bière')).toMatchObject({ packed: 3, loose: 0 });
    });
  });
});
