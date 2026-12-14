import { MenuItemPricingService } from '../../shared/pricing/menu-item-pricing.service';
import { QUEUES } from '../../core/queue/queue.constants';
import { QueueService } from '../../core/queue/queue.service';
import { getQueueToken } from '@nestjs/bullmq';
import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { LogisticsElementScopeService } from '../logistics/services/logistics-element-scope.service';
import { StockItemIdentityService } from '../logistics/services/stock-item-identity.service';
import { RecipeExplosionService } from '../logistics/services/recipe-explosion.service';
import { StockReferentialService } from '../logistics/services/stock-referential.service';
import { StockLevelService } from '../logistics/services/stock-level.service';
import { StockReconciliationService } from '../logistics/services/stock-reconciliation.service';
import { PrismaService } from '../../core/database/prisma.service';
import { SpaceAccessService } from '../../core/auth/space-access.service';
import { InventoryBaselineService } from './services/inventory-baseline.service';
import { InventoryCountService } from './services/inventory-count.service';
import { InventoryLogisticPushService } from './services/inventory-logistic-push.service';
import { InventoryReconciliationService } from './services/inventory-reconciliation.service';
import { InventoryUnitResolverService } from './services/inventory-unit-resolver.service';

// ── Helpers ──────────────────────────────────────────────────────────────────

function makeSnapshot(overrides = {}) {
  return {
    id: 'snap-1',
    tenantId: 'tenant-1',
    spaceId: 'space-1',
    eventId: 'event-1',
    inventoryCounts: { 'shop-1': { 'item-1': { packedUnits: 2, looseUnits: 3 } } },
    createdBy: 'user-1',
    createdAt: new Date('2026-06-18T10:00:00Z'),
    updatedAt: new Date('2026-06-18T10:00:00Z'),
    ...overrides,
  };
}

function makeCount(overrides = {}) {
  return {
    id: 'cnt-1',
    tenantId: 'tenant-1',
    spaceId: 'space-1',
    eventId: 'event-1',
    shopId: 'shop-1',
    itemId: 'item-1',
    packedUnits: 4,
    looseUnits: 1,
    isCounted: true,
    storageLocation: 'Zone A',
    countingStatus: 'counted',
    discardedQuantity: 0,
    discardedReason: null,
    countedBy: 'user-1',
    createdAt: new Date('2026-06-18T12:00:00Z'),
    updatedAt: new Date('2026-06-18T12:00:00Z'),
    ...overrides,
  };
}

// ── Mock QueueService ─────────────────────────────────────────────────────────
// LogisticsService n'enfile un job que dans `scheduleAggregation` (:2040), jamais
// sur les chemins d'attendus exercés ici — un stub suffit.

const mockQueueService = {
  queueAggregationJob: jest.fn().mockResolvedValue(undefined),
};

// Job Scheduler BullMQ des runs d'auto-simulation QA (11_LIVE.md) — aucun chemin exercé
// ici ne le touche, un stub suffit (même raison que mockQueueService ci-dessus).
const mockSimulationQueue = {
  upsertJobScheduler: jest.fn().mockResolvedValue(undefined),
  removeJobScheduler: jest.fn().mockResolvedValue(true),
};

// ── Mock Prisma ───────────────────────────────────────────────────────────────

const mockPrisma = {
  // Clôture du post-event à la création de la réconciliation (règle Bertrand 2026-09-29).
  inventoryWindow: {
    findMany: jest.fn().mockResolvedValue([]),
    updateMany: jest.fn().mockResolvedValue({ count: 0 }),
  },
  inventorySnapshot: {
    findFirst: jest.fn(),
    create: jest.fn(),
  },
  inventoryCount: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  // getLatestBySpace dénormalise eventName via event.findFirst (ajout postérieur
  // à cette spec — son absence faisait jeter TypeError, 3 tests cassés).
  event: {
    findFirst: jest.fn().mockResolvedValue(null),
  },
  // Pre-event expected (BUG-232) : rejeu des mouvements + résolution unitsPerPack
  // (chaîne MarketPrice → MenuComponent → MenuItem, via LogisticsService réel).
  space: {
    findFirst: jest.fn().mockResolvedValue({ id: 'space-1' }),
  },
  stockMovement: {
    findMany: jest.fn().mockResolvedValue([]),
    // getExpectedStockIndex (état Logistic) : premier mouvement = ancre de
    // dérivation des ventes quand aucun reset n'existe. null = pas d'ancre.
    findFirst: jest.fn().mockResolvedValue(null),
  },
  // Attendus = état Logistic (décision JLH 2026-08-20) : niveaux du registre.
  stockLevel: {
    findMany: jest.fn().mockResolvedValue([]),
  },
  stockReconciliation: {
    create: jest.fn(),
    // Une feuille post-event par match : les précédentes sont supprimées.
    deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    findMany: jest.fn().mockResolvedValue([]),
    findFirst: jest.fn().mockResolvedValue(null),
    delete: jest.fn(),
    // createPreEventReconciliation archive le résultat du push sur le document.
    update: jest.fn().mockResolvedValue({}),
  },
  // markLogisticPushed (push incrémental) : SQL brut pour ne pas bumper updatedAt.
  $executeRaw: jest.fn().mockResolvedValue(1),
  spaceElement: {
    findMany: jest.fn().mockResolvedValue([]),
  },
  menuItem: {
    findMany: jest.fn().mockResolvedValue([]),
    findFirst: jest.fn().mockResolvedValue(null),
  },
  marketPrice: {
    findFirst: jest.fn().mockResolvedValue(null),
    // resolveInventoryUnitsPerPack (BUG-239) : conditionnement du référentiel
    // INVENTAIRE, résolu en lot par nom d'article.
    findMany: jest.fn().mockResolvedValue([]),
  },
  menuComponent: {
    findFirst: jest.fn().mockResolvedValue(null),
    findMany: jest.fn().mockResolvedValue([]),
  },
  // resolveItemKeysByIds (pushCountToLogistic) consulte aussi ces deux catalogues.
  ingredient: {
    findMany: jest.fn().mockResolvedValue([]),
  },
  packaging: {
    findMany: jest.fn().mockResolvedValue([]),
  },
};

// ── Suite ─────────────────────────────────────────────────────────────────────

const LOGISTICS_SERVICES = [
  LogisticsElementScopeService,
  StockItemIdentityService,
  RecipeExplosionService,
  StockReferentialService,
  StockLevelService,
  StockReconciliationService,
];

describe('InventoryService', () => {
  let inventoryUnitResolverService: any;
  let inventoryCountService: any;
  let inventoryBaselineService: any;
  let inventoryLogisticPushService: any;
  let inventoryReconciliationService: any;
  let logistics: StockReconciliationService;

  beforeEach(async () => {
    jest.clearAllMocks();
    // jest.clearAllMocks() efface aussi les mockResolvedValue par défaut — on
    // les repose pour les mocks « toujours vides ».
    mockPrisma.event.findFirst.mockResolvedValue(null);
    mockPrisma.space.findFirst.mockResolvedValue({ id: 'space-1' });
    mockPrisma.stockMovement.findMany.mockResolvedValue([]);
    mockPrisma.stockMovement.findFirst.mockResolvedValue(null);
    mockPrisma.stockLevel.findMany.mockResolvedValue([]);
    mockPrisma.spaceElement.findMany.mockResolvedValue([]);
    mockPrisma.menuItem.findMany.mockResolvedValue([]);
    mockPrisma.menuItem.findFirst.mockResolvedValue(null);
    mockPrisma.marketPrice.findFirst.mockResolvedValue(null);
    mockPrisma.marketPrice.findMany.mockResolvedValue([]);
    mockPrisma.menuComponent.findFirst.mockResolvedValue(null);
    mockPrisma.menuComponent.findMany.mockResolvedValue([]);
    mockPrisma.ingredient.findMany.mockResolvedValue([]);
    mockPrisma.packaging.findMany.mockResolvedValue([]);
    mockPrisma.stockReconciliation.findMany.mockResolvedValue([]);
    mockPrisma.stockReconciliation.findFirst.mockResolvedValue(null);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InventoryUnitResolverService, InventoryCountService, InventoryBaselineService, InventoryLogisticPushService, InventoryReconciliationService, 
        // Services logistiques RÉELS (normalizeLevel + resolveUnitsPerPackForItemKey) :
        // c'est précisément leur sémantique de casse de pack qu'on veut rejouer.
        // QueueService stubé : aucun chemin exercé ici n'enfile de job.
        ...LOGISTICS_SERVICES,
        { provide: QueueService, useValue: mockQueueService },
        { provide: getQueueToken(QUEUES.SIMULATION), useValue: mockSimulationQueue },
        { provide: MenuItemPricingService, useValue: {} },
        { provide: PrismaService, useValue: mockPrisma },
        // Vrai contrôle d'accès espace, branché sur le Prisma simulé du test.
        { provide: SpaceAccessService, useFactory: (p: any) => new SpaceAccessService(p), inject: [PrismaService] },
      ],
    }).compile();
    inventoryUnitResolverService = module.get(InventoryUnitResolverService);
    inventoryCountService = module.get(InventoryCountService);
    inventoryBaselineService = module.get(InventoryBaselineService);
    inventoryLogisticPushService = module.get(InventoryLogisticPushService);
    inventoryReconciliationService = module.get(InventoryReconciliationService);
    logistics = module.get(StockReconciliationService);
  });

  it('should be defined', () => {
    expect(inventoryUnitResolverService).toBeDefined(); expect(inventoryCountService).toBeDefined(); expect(inventoryBaselineService).toBeDefined(); expect(inventoryLogisticPushService).toBeDefined(); expect(inventoryReconciliationService).toBeDefined();
  });

  // ── getBySpaceAndEvent ──────────────────────────────────────────────────────

  describe('getBySpaceAndEvent', () => {
    it('prioritise InventoryCount rows over snapshot when both exist', async () => {
      const snap = makeSnapshot();
      const count = makeCount();
      mockPrisma.inventorySnapshot.findFirst.mockResolvedValue(snap);
      mockPrisma.inventoryCount.findMany.mockResolvedValue([count]);

      const result = await inventoryCountService.getBySpaceAndEvent('space-1', 'event-1', 'tenant-1');

      // Le résultat doit être construit depuis les counts, pas le blob snapshot
      expect(result.inventoryCounts).toEqual({
        'shop-1': {
          'item-1': {
            itemId: 'item-1',
            packedUnits: 4,
            looseUnits: 1,
            isCounted: true,
            storageLocation: 'Zone A',
            countingStatus: 'counted',
          },
        },
      });
      expect(result.spaceId).toBe('space-1');
      expect(result.eventId).toBe('event-1');
    });

    it('falls back to snapshot when no InventoryCount rows exist', async () => {
      const snap = makeSnapshot();
      mockPrisma.inventorySnapshot.findFirst.mockResolvedValue(snap);
      mockPrisma.inventoryCount.findMany.mockResolvedValue([]);

      const result = await inventoryCountService.getBySpaceAndEvent('space-1', 'event-1', 'tenant-1');

      expect(result).toEqual(snap);
    });

    it('returns empty state (not 404) when neither snapshot nor counts exist', async () => {
      mockPrisma.inventorySnapshot.findFirst.mockResolvedValue(null);
      mockPrisma.inventoryCount.findMany.mockResolvedValue([]);

      const result = await inventoryCountService.getBySpaceAndEvent('space-1', 'event-1', 'tenant-1');

      expect(result.id).toBeNull();
      expect(result.inventoryCounts).toEqual({});
      expect(result.spaceId).toBe('space-1');
      expect(result.eventId).toBe('event-1');
    });

    it('skips counts with null shopId in buildInventoryCounts', async () => {
      const countNoShop = makeCount({ shopId: null });
      mockPrisma.inventorySnapshot.findFirst.mockResolvedValue(null);
      mockPrisma.inventoryCount.findMany.mockResolvedValue([countNoShop]);

      const result = await inventoryCountService.getBySpaceAndEvent('space-1', 'event-1', 'tenant-1');

      // counts sans shopId ne peuvent pas être adressés par le front — on les ignore
      expect(result.inventoryCounts).toEqual({});
    });

    it('falls back to the snapshot when ALL counts have null shopId (fix 2026-07-18)', async () => {
      // Avant le fix : l'early-return « counts.length > 0 » servait
      // inventoryCounts: {} en ignorant un snapshot pourtant présent →
      // inventaire affiché vide malgré des données sauvegardées.
      const snapshot = makeSnapshot();
      mockPrisma.inventorySnapshot.findFirst.mockResolvedValue(snapshot);
      mockPrisma.inventoryCount.findMany.mockResolvedValue([
        makeCount({ id: 'c1', shopId: null }),
        makeCount({ id: 'c2', shopId: null, itemId: 'item-2' }),
      ]);

      const result = await inventoryCountService.getBySpaceAndEvent('space-1', 'event-1', 'tenant-1');

      expect(result).toEqual(snapshot);
    });

    it('groups multiple counts by shopId correctly', async () => {
      const c1 = makeCount({ id: 'c1', shopId: 'shop-A', itemId: 'item-1', packedUnits: 2, looseUnits: 0 });
      const c2 = makeCount({ id: 'c2', shopId: 'shop-A', itemId: 'item-2', packedUnits: 0, looseUnits: 5 });
      const c3 = makeCount({ id: 'c3', shopId: 'shop-B', itemId: 'item-1', packedUnits: 1, looseUnits: 1 });
      mockPrisma.inventorySnapshot.findFirst.mockResolvedValue(null);
      mockPrisma.inventoryCount.findMany.mockResolvedValue([c1, c2, c3]);

      const result = await inventoryCountService.getBySpaceAndEvent('space-1', 'event-1', 'tenant-1');

      expect(Object.keys(result.inventoryCounts)).toHaveLength(2);
      expect(result.inventoryCounts['shop-A']['item-1'].packedUnits).toBe(2);
      expect(result.inventoryCounts['shop-A']['item-2'].looseUnits).toBe(5);
      expect(result.inventoryCounts['shop-B']['item-1'].packedUnits).toBe(1);
    });
  });

  // ── getLatestBySpace ────────────────────────────────────────────────────────

  describe('getLatestBySpace', () => {
    it('returns null when no data exists', async () => {
      mockPrisma.inventoryCount.findFirst.mockResolvedValue(null);
      mockPrisma.inventorySnapshot.findFirst.mockResolvedValue(null);

      const result = await inventoryCountService.getLatestBySpace('space-1', 'tenant-1');
      expect(result).toBeNull();
    });

    it('returns snapshot when no counts exist', async () => {
      const snap = makeSnapshot();
      mockPrisma.inventoryCount.findFirst.mockResolvedValue(null);
      mockPrisma.inventorySnapshot.findFirst.mockResolvedValue(snap);

      const result = await inventoryCountService.getLatestBySpace('space-1', 'tenant-1');
      // eventName : dénormalisation additive (event.findFirst mocké → null ici).
      expect(result).toEqual({ ...snap, eventName: null });
    });

    it('returns counts-based response when count is newer than snapshot', async () => {
      const snap = makeSnapshot({ createdAt: new Date('2026-06-18T10:00:00Z') });
      const latestCount = makeCount({ updatedAt: new Date('2026-06-18T12:00:00Z') });
      const allCounts = [latestCount];

      mockPrisma.inventoryCount.findFirst.mockResolvedValue(latestCount);
      mockPrisma.inventorySnapshot.findFirst.mockResolvedValue(snap);
      mockPrisma.inventoryCount.findMany.mockResolvedValue(allCounts);

      const result = await inventoryCountService.getLatestBySpace('space-1', 'tenant-1');

      expect(result.eventId).toBe(latestCount.eventId);
      expect(result.inventoryCounts['shop-1']).toBeDefined();
    });

    it('returns snapshot when snapshot is newer than counts', async () => {
      const snap = makeSnapshot({ createdAt: new Date('2026-06-18T14:00:00Z') });
      const latestCount = makeCount({ updatedAt: new Date('2026-06-18T10:00:00Z') });

      mockPrisma.inventoryCount.findFirst.mockResolvedValue(latestCount);
      mockPrisma.inventorySnapshot.findFirst.mockResolvedValue(snap);

      const result = await inventoryCountService.getLatestBySpace('space-1', 'tenant-1');
      // eventName : dénormalisation additive (event.findFirst mocké → null ici).
      expect(result).toEqual({ ...snap, eventName: null });
    });
  });

  // ── upsertInventory ─────────────────────────────────────────────────────────

  describe('upsertInventory', () => {
    it('creates a new InventorySnapshot (append-only)', async () => {
      const snap = makeSnapshot();
      mockPrisma.inventorySnapshot.create.mockResolvedValue(snap);

      const dto = {
        spaceId: 'space-1',
        eventId: 'event-1',
        inventoryCounts: { 'shop-1': { 'item-1': { packedUnits: 2, looseUnits: 0 } } },
      };
      const result = await inventoryCountService.upsertInventory(dto, 'tenant-1', 'user-1');

      expect(mockPrisma.inventorySnapshot.create).toHaveBeenCalledWith({
        data: {
          tenantId: 'tenant-1',
          spaceId: 'space-1',
          eventId: 'event-1',
          inventoryCounts: dto.inventoryCounts,
          createdBy: 'user-1',
          kind: null, // dto sans kind → null (discrimination pre/post-event, commit 6491562)
        },
      });
      expect(result).toEqual(snap);
    });

    it('handles null eventId gracefully', async () => {
      const snap = makeSnapshot({ eventId: null });
      mockPrisma.inventorySnapshot.create.mockResolvedValue(snap);

      await inventoryCountService.upsertInventory({ spaceId: 'space-1', inventoryCounts: {} }, 'tenant-1');

      expect(mockPrisma.inventorySnapshot.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ eventId: null }) }),
      );
    });
  });

  // ── saveInventoryCounts ─────────────────────────────────────────────────────

  describe('saveInventoryCounts', () => {
    const dto = {
      spaceId: 'space-1',
      eventId: 'event-1',
      shopId: 'shop-1',
      itemId: 'item-1',
      packedUnits: 3,
      looseUnits: 1,
      isCounted: false,
      storageLocation: null,
      countingStatus: 'pending',
    };

    it('creates a new row when no existing count found', async () => {
      mockPrisma.inventoryCount.findFirst.mockResolvedValue(null);
      const created = makeCount({ packedUnits: 3, looseUnits: 1 });
      mockPrisma.inventoryCount.create.mockResolvedValue(created);

      const result = await inventoryCountService.saveInventoryCounts(dto, 'tenant-1', 'user-1');

      expect(mockPrisma.inventoryCount.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tenantId: 'tenant-1',
          spaceId: 'space-1',
          eventId: 'event-1',
          shopId: 'shop-1',
          itemId: 'item-1',
          packedUnits: 3,
          looseUnits: 1,
          isCounted: false,
          countingStatus: 'pending',
          countedBy: 'user-1',
        }),
      });
      expect(mockPrisma.inventoryCount.update).not.toHaveBeenCalled();
      expect(result).toEqual(created);
    });

    it('updates existing row when count already exists', async () => {
      const existing = makeCount({ id: 'cnt-existing' });
      mockPrisma.inventoryCount.findFirst.mockResolvedValue(existing);
      const updated = { ...existing, packedUnits: 3, looseUnits: 1, isCounted: false };
      mockPrisma.inventoryCount.update.mockResolvedValue(updated);

      const result = await inventoryCountService.saveInventoryCounts(dto, 'tenant-1', 'user-1');

      expect(mockPrisma.inventoryCount.update).toHaveBeenCalledWith({
        where: { id: 'cnt-existing' },
        data: expect.objectContaining({ packedUnits: 3, looseUnits: 1, isCounted: false }),
      });
      expect(mockPrisma.inventoryCount.create).not.toHaveBeenCalled();
      expect(result).toEqual(updated);
    });

    it('handles null eventId and shopId in findFirst lookup', async () => {
      mockPrisma.inventoryCount.findFirst.mockResolvedValue(null);
      mockPrisma.inventoryCount.create.mockResolvedValue(makeCount());

      await inventoryCountService.saveInventoryCounts(
        { spaceId: 'space-1', itemId: 'item-1', packedUnits: 0, looseUnits: 0, isCounted: false },
        'tenant-1',
      );

      expect(mockPrisma.inventoryCount.findFirst).toHaveBeenCalledWith({
        where: expect.objectContaining({ eventId: null, shopId: null }),
      });
    });

    it('defaults countingStatus to "pending" when not provided', async () => {
      mockPrisma.inventoryCount.findFirst.mockResolvedValue(null);
      mockPrisma.inventoryCount.create.mockResolvedValue(makeCount());

      await inventoryCountService.saveInventoryCounts(
        { spaceId: 'space-1', itemId: 'item-1', packedUnits: 0, looseUnits: 0, isCounted: false },
        'tenant-1',
      );

      expect(mockPrisma.inventoryCount.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ countingStatus: 'pending' }),
        }),
      );
    });

    it('TOCTOU : rattrape P2002 (save concurrent) et met à jour la ligne gagnante (fix 2026-07-18)', async () => {
      // Deux saves concurrents : les deux voient existing=null. Le nôtre perd la
      // course au create → violation d'unicité P2002 (index unique NULLS NOT
      // DISTINCT, cf. prisma/sql/2026-07-18_...) → fallback update de la ligne créée
      // par le gagnant, au lieu de propager une 500 (ou, avant l'index, de créer
      // un DOUBLON silencieux).
      const winner = makeCount({ id: 'cnt-winner' });
      mockPrisma.inventoryCount.findFirst
        .mockResolvedValueOnce(null)        // lookup initial : rien
        .mockResolvedValueOnce(winner);     // re-lookup après P2002 : ligne du gagnant
      const p2002 = Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
      mockPrisma.inventoryCount.create.mockRejectedValue(p2002);
      const updated = { ...winner, packedUnits: 3 };
      mockPrisma.inventoryCount.update.mockResolvedValue(updated);

      const result = await inventoryCountService.saveInventoryCounts(dto, 'tenant-1', 'user-1');

      expect(mockPrisma.inventoryCount.update).toHaveBeenCalledWith({
        where: { id: 'cnt-winner' },
        data: expect.objectContaining({ packedUnits: 3 }),
      });
      expect(result).toEqual(updated);
    });

    it('propage toute erreur de create qui n\'est pas P2002', async () => {
      mockPrisma.inventoryCount.findFirst.mockResolvedValue(null);
      mockPrisma.inventoryCount.create.mockRejectedValue(new Error('db down'));

      await expect(inventoryCountService.saveInventoryCounts(dto, 'tenant-1')).rejects.toThrow('db down');
      expect(mockPrisma.inventoryCount.update).not.toHaveBeenCalled();
    });
  });

  // ── Pre-event expected : rejeu normalisé (BUG-232) ──────────────────────────

  // ── Attendus = état Logistic « en l'état » (décision JLH 2026-08-20) ────────
  // L'attendu des deux écrans = ce que l'écran Logistic affiche au chargement
  // (StockLevel − ventes dérivées, clamp ≥ 0), re-découpé dans la taille de
  // paquet de l'INVENTAIRE (BUG-239). Dans ces tests : pas de reset ni de premier
  // mouvement → ancre de ventes nulle → l'état Logistic = les niveaux bruts.

  describe('getPreEventBaseline (attendus = état Logistic)', () => {
    const targetEvent = { id: 'event-next' };

    function wireEvent() {
      mockPrisma.event.findFirst.mockImplementation(({ where }: any) =>
        Promise.resolve(where?.id ? targetEvent : null),
      );
    }

    /** spaceElement.findMany sert 2 lookups : getSpaceElementIds (where.OR) et la
     *  dénormalisation des noms de la réconciliation. Dispatch par forme du where. */
    function wireElements(ids: string[], named: Array<{ id: string; name: string }> = []) {
      mockPrisma.spaceElement.findMany.mockImplementation(({ where }: any) =>
        Promise.resolve(where?.OR ? ids.map((id) => ({ id })) : named),
      );
    }

    /** menuItem.findMany sert 2 lookups : menuItemIdByNormName (sans where.id) et
     *  resolveInventoryUnitsPerPack (where.id.in). Dispatch par forme du where. */
    function wireCatalog(items: Array<{ id: string; name: string; inventoryNumberOfUnits?: number }>) {
      mockPrisma.menuItem.findMany.mockImplementation(({ where }: any) =>
        Promise.resolve(
          where?.id
            ? items.map(({ id, name, inventoryNumberOfUnits }) => ({
                id,
                name,
                inventoryNumberOfUnits: inventoryNumberOfUnits ?? 1,
              }))
            : items.map(({ id, name }) => ({ id, name })),
        ),
      );
    }

    it("re-découpe l'état Logistic dans la taille de paquet de l'INVENTAIRE (BUG-239)", async () => {
      wireEvent();
      wireElements(['shop-1']);
      wireCatalog([{ id: 'item-beer', name: 'Biere', inventoryNumberOfUnits: 24 }]);
      // Registre Logistic : 2 packs de 12 — l'écran d'inventaire compte en packs de 24.
      mockPrisma.stockLevel.findMany.mockResolvedValue([
        { elementId: 'shop-1', itemKey: 'Biere', packedUnits: 2, looseUnits: 0, unitsPerPack: 12 },
      ]);

      const result = await inventoryBaselineService.getPreEventBaseline('space-1', 'event-next', 'tenant-1');

      expect(result.source).toBe('logistic-live');
      expect(result.expected['shop-1']['item-beer']).toEqual({ packed: 1, loose: 0, units: 24, unitsPerPack: 24 });
      // Compat ancien front : la clé `baseline` reste truthy (gate `baseline?.baseline`).
      expect(result.baseline).toEqual({});
      expect(result.previousEvent).toBeNull();
    });


    it("conditionnement d'inventaire inconnu : canaux packed/loose conservés, pas de total fabriqué", async () => {
      wireEvent();
      wireElements(['shop-1']);
      wireCatalog([{ id: 'item-fut', name: 'Fût 30L' }]); // inventoryNumberOfUnits 1 ≡ pas de facteur paquet
      mockPrisma.stockLevel.findMany.mockResolvedValue([
        { elementId: 'shop-1', itemKey: 'Fût 30L', packedUnits: 3, looseUnits: 0.5, unitsPerPack: null },
      ]);

      const result = await inventoryBaselineService.getPreEventBaseline('space-1', 'event-next', 'tenant-1');

      expect(result.expected['shop-1']['item-fut']).toEqual({ packed: 3, loose: 0.5, units: null, unitsPerPack: null });
    });

    it('niveau Logistic non joignable au référentiel compté : ignoré mais SURFACÉ', async () => {
      wireEvent();
      wireElements(['shop-1']);
      wireCatalog([{ id: 'item-beer', name: 'Biere' }]);
      mockPrisma.stockLevel.findMany.mockResolvedValue([
        { elementId: 'shop-1', itemKey: 'Nom Inconnu Total', packedUnits: 9, looseUnits: 0, unitsPerPack: null },
      ]);

      const result = await inventoryBaselineService.getPreEventBaseline('space-1', 'event-next', 'tenant-1');

      expect(result.expected).toEqual({});
      expect(result.unjoinedItemKeys).toEqual(['Nom Inconnu Total']);
    });

    it("niveaux d'éléments disparus (delete+recreate config) : exclus, comme sur l'écran Logistic", async () => {
      wireEvent();
      wireElements(['shop-1']);
      wireCatalog([{ id: 'item-beer', name: 'Biere' }]);
      mockPrisma.stockLevel.findMany.mockResolvedValue([
        { elementId: 'shop-fantome', itemKey: 'Biere', packedUnits: 4, looseUnits: 0, unitsPerPack: null },
      ]);

      const result = await inventoryBaselineService.getPreEventBaseline('space-1', 'event-next', 'tenant-1');

      expect(result.expected).toEqual({});
    });

    it('createPreEventReconciliation : mêmes attendus que le GET, article hors registre → « — »', async () => {
      mockPrisma.event.findFirst.mockImplementation(({ where }: any) =>
        Promise.resolve(where?.id ? { id: 'event-next', name: 'Prochain match' } : null),
      );
      wireElements(['shop-1'], [{ id: 'shop-1', name: 'Buvette 1' }]);
      wireCatalog([
        { id: 'item-choco', name: 'Barre chocolatée', inventoryNumberOfUnits: 5 },
        { id: 'item-ghost', name: 'Carotte râpée' },
      ]);
      mockPrisma.stockLevel.findMany.mockResolvedValue([
        { elementId: 'shop-1', itemKey: 'Barre chocolatée', packedUnits: 2, looseUnits: 4, unitsPerPack: 5 },
      ]);
      // Compté : le chocolat suivi par la Logistique, la carotte jamais approvisionnée.
      mockPrisma.inventoryCount.findMany.mockResolvedValue([
        makeCount({ eventId: 'event-next', shopId: 'shop-1', itemId: 'item-choco', packedUnits: 2, looseUnits: 3 }),
        makeCount({ id: 'cnt-2', eventId: 'event-next', shopId: 'shop-1', itemId: 'item-ghost', packedUnits: 1, looseUnits: 0 }),
      ]);
      mockPrisma.stockReconciliation.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'reco-1', ...data }),
      );

      const reco = await inventoryReconciliationService.createPreEventReconciliation('space-1', 'event-next', 'tenant-1', 'user-1');

      const choco = (reco.lines as any[]).find((l: any) => l.itemKey === 'item-choco');
      expect(choco.expectedPacked).toBe(2);
      expect(choco.expectedLoose).toBe(4);
      expect(choco.expectedUnits).toBe(14);
      expect(choco.deltaPacked).toBe(0);
      expect(choco.deltaLoose).toBe(-1);
      // Jamais suivi par la Logistique : « — » (null), jamais 0 fabriqué.
      const ghost = (reco.lines as any[]).find((l: any) => l.itemKey === 'item-ghost');
      expect(ghost.expectedPacked).toBeNull();
      expect(ghost.deltaPacked).toBeNull();
      expect(ghost.countedPacked).toBe(1);
      expect(choco.countedSource).toBe('count');
      expect(ghost.countedSource).toBe('count');
      expect((reco.meta as any).baseline).toEqual({ source: 'logistic-live', asOf: expect.any(Date) });
    });

    // BUG-383-02 (critère Doors Open) : ce qui n'est pas compté prend la valeur actuelle de
    // Logistic dans le document, marqué « (L) », écart 0 : document et registre ne peuvent
    // plus se contredire. Une saisie non validée (isCounted=false) n'est pas un comptage.
    it("createPreEventReconciliation : ligne non comptée = valeur Logistic, countedSource 'logistic', écart 0", async () => {
      mockPrisma.event.findFirst.mockImplementation(({ where }: any) =>
        Promise.resolve(where?.id ? { id: 'event-next', name: 'Prochain match' } : null),
      );
      wireElements(['shop-1'], [{ id: 'shop-1', name: 'Buvette 1' }]);
      wireCatalog([
        { id: 'item-choco', name: 'Barre chocolatée', inventoryNumberOfUnits: 5 },
        { id: 'item-beer', name: 'Bière', inventoryNumberOfUnits: 6 },
        { id: 'item-ghost', name: 'Carotte râpée' },
      ]);
      mockPrisma.stockLevel.findMany.mockResolvedValue([
        { elementId: 'shop-1', itemKey: 'Barre chocolatée', packedUnits: 2, looseUnits: 4, unitsPerPack: 5 },
        { elementId: 'shop-1', itemKey: 'Bière', packedUnits: 3, looseUnits: 1, unitsPerPack: 6 },
      ]);
      mockPrisma.inventoryCount.findMany.mockResolvedValue([
        // Saisie mais pas cochée « compté » : ne compte pas.
        makeCount({ eventId: 'event-next', shopId: 'shop-1', itemId: 'item-beer', packedUnits: 9, looseUnits: 9, isCounted: false }),
        // Jamais suivi par Logistic ET non validé : 0, source none.
        makeCount({ id: 'cnt-2', eventId: 'event-next', shopId: 'shop-1', itemId: 'item-ghost', packedUnits: 1, looseUnits: 0, isCounted: false }),
      ]);
      mockPrisma.stockReconciliation.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'reco-1', ...data }),
      );

      const reco = await inventoryReconciliationService.createPreEventReconciliation('space-1', 'event-next', 'tenant-1', 'user-1');
      const byKey = (k: string) => (reco.lines as any[]).find((l: any) => l.itemKey === k);

      // Jamais saisi : Logistic (L), écart 0.
      expect(byKey('item-choco')).toMatchObject({ countedSource: 'logistic', countedPacked: 2, countedLoose: 4, countedUnits: 14, deltaUnits: 0 });
      // Saisi sans validation : idem, la saisie 9/9 est ignorée.
      expect(byKey('item-beer')).toMatchObject({ countedSource: 'logistic', countedPacked: 3, countedLoose: 1, deltaPacked: 0, deltaLoose: 0 });
      expect(byKey('item-ghost')).toMatchObject({ countedSource: 'none', countedPacked: 0, countedLoose: 0, expectedPacked: null });
    });

    // PDF 2026-08-21 + précision JLH : « idéalement reset sur pre ou post event
    // inventory quand ils sont terminés et que la réconciliation est faite ».
    it('recale le stock Logistic depuis le comptage, marqué comme issu d’un inventaire', async () => {
      const resetSpy = jest.spyOn(logistics, 'reset').mockResolvedValue({} as any);
      mockPrisma.event.findFirst.mockImplementation(({ where }: any) =>
        Promise.resolve(where?.id ? { id: 'event-next', name: 'Prochain match' } : null),
      );
      wireElements(['shop-1'], [{ id: 'shop-1', name: 'Buvette 1' }]);
      wireCatalog([{ id: 'item-choco', name: 'Barre chocolatée', inventoryNumberOfUnits: 5 }]);
      mockPrisma.stockLevel.findMany.mockResolvedValue([]);
      mockPrisma.inventoryCount.findMany.mockResolvedValue([
        makeCount({ eventId: 'event-next', shopId: 'shop-1', itemId: 'item-choco', packedUnits: 2, looseUnits: 3 }),
      ]);
      mockPrisma.stockReconciliation.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'reco-1', ...data }),
      );

      await inventoryReconciliationService.createPreEventReconciliation('space-1', 'event-next', 'tenant-1', 'user-1');

      expect(resetSpy).toHaveBeenCalledTimes(1);
      const [, dto, , actor, meta] = resetSpy.mock.calls[0];
      // Comptage poussé en canaux BRUTS (le conditionnement est un référentiel
      // d'affichage — le registre le résout de son côté).
      expect(dto.lines).toEqual([
        {
          elementId: 'shop-1',
          itemKey: 'Barre chocolatée',
          itemKind: 'menuItem',
          itemRefId: 'item-choco',
          countedPacked: 2,
          countedLoose: 3,
        },
      ]);
      expect(actor).toBe('user-1');
      // Ce marqueur est ce qui évitera le double comptage au prochain écran.
      expect(meta).toMatchObject({ source: 'inventory-count', phase: 'pre-event' });
      resetSpy.mockRestore();
    });

    // BUG-383-02 (règle Bertrand 2026-09-15) : seul ce qui a été compté met à jour Logistic,
    // le reste garde sa valeur. Une proposition reportée du pre-event (isCounted=false) ou une
    // saisie non validée ne doit jamais devenir un reset de stock.
    it("ne pousse vers Logistic que les lignes validées (isCounted), jamais les propositions", async () => {
      const resetSpy = jest.spyOn(logistics, 'reset').mockResolvedValue({} as any);
      mockPrisma.event.findFirst.mockImplementation(({ where }: any) =>
        Promise.resolve(where?.id ? { id: 'event-next', name: 'Prochain match' } : null),
      );
      wireElements(['shop-1'], [{ id: 'shop-1', name: 'Buvette 1' }]);
      wireCatalog([
        { id: 'item-choco', name: 'Barre chocolatée', inventoryNumberOfUnits: 5 },
        { id: 'item-beer', name: 'Bière', inventoryNumberOfUnits: 6 },
      ]);
      mockPrisma.stockLevel.findMany.mockResolvedValue([]);
      mockPrisma.inventoryCount.findMany.mockResolvedValue([
        makeCount({ eventId: 'event-next', shopId: 'shop-1', itemId: 'item-choco', packedUnits: 2, looseUnits: 3, isCounted: true }),
        makeCount({ eventId: 'event-next', shopId: 'shop-1', itemId: 'item-beer', packedUnits: 9, looseUnits: 9, isCounted: false }),
      ]);
      mockPrisma.stockReconciliation.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'reco-1', ...data }),
      );

      await inventoryReconciliationService.createPreEventReconciliation('space-1', 'event-next', 'tenant-1', 'user-1');

      const [, dto] = resetSpy.mock.calls[0];
      expect(dto.lines.map((l: any) => l.itemRefId)).toEqual(['item-choco']);
      resetSpy.mockRestore();
    });

    it('aucune ligne validée : aucun recalage Logistic', async () => {
      const resetSpy = jest.spyOn(logistics, 'reset').mockResolvedValue({} as any);
      mockPrisma.event.findFirst.mockImplementation(({ where }: any) =>
        Promise.resolve(where?.id ? { id: 'event-next', name: 'Prochain match' } : null),
      );
      wireElements(['shop-1'], [{ id: 'shop-1', name: 'Buvette 1' }]);
      wireCatalog([{ id: 'item-choco', name: 'Barre chocolatée', inventoryNumberOfUnits: 5 }]);
      mockPrisma.stockLevel.findMany.mockResolvedValue([]);
      mockPrisma.inventoryCount.findMany.mockResolvedValue([
        makeCount({ eventId: 'event-next', shopId: 'shop-1', itemId: 'item-choco', packedUnits: 2, looseUnits: 3, isCounted: false }),
      ]);
      mockPrisma.stockReconciliation.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'reco-1', ...data }),
      );

      await inventoryReconciliationService.createPreEventReconciliation('space-1', 'event-next', 'tenant-1', 'user-1');

      expect(resetSpy).not.toHaveBeenCalled();
      resetSpy.mockRestore();
    });

    // Push INCRÉMENTAL (fix/pre-event-flow-robust, 2026-09-17) : une ligne validée déjà
    // poussée et inchangée depuis n'est pas repoussée (un reset remettrait StockLevel à la
    // valeur comptée et effacerait ventes et mouvements survenus depuis).
    it("ne repousse pas une ligne déjà poussée et inchangée ; marque les lignes poussées sans toucher updatedAt", async () => {
      const resetSpy = jest.spyOn(logistics, 'reset').mockResolvedValue({} as any);
      mockPrisma.event.findFirst.mockImplementation(({ where }: any) =>
        Promise.resolve(where?.id ? { id: 'event-next', name: 'Prochain match' } : null),
      );
      wireElements(['shop-1'], [{ id: 'shop-1', name: 'Buvette 1' }]);
      wireCatalog([
        { id: 'item-choco', name: 'Barre chocolatée', inventoryNumberOfUnits: 5 },
        { id: 'item-beer', name: 'Bière', inventoryNumberOfUnits: 6 },
        { id: 'item-water', name: 'Eau', inventoryNumberOfUnits: 6 },
      ]);
      mockPrisma.stockLevel.findMany.mockResolvedValue([]);
      const t0 = new Date('2026-09-17T10:00:00Z');
      const t1 = new Date('2026-09-17T11:00:00Z');
      mockPrisma.inventoryCount.findMany.mockResolvedValue([
        // Poussée à t1, modifiée à t0 : inchangée depuis le push → pas repoussée.
        makeCount({ id: 'c-choco', eventId: 'event-next', shopId: 'shop-1', itemId: 'item-choco', isCounted: true, updatedAt: t0, logisticPushedAt: t1 }),
        // Poussée à t0, modifiée à t1 : à repousser.
        makeCount({ id: 'c-beer', eventId: 'event-next', shopId: 'shop-1', itemId: 'item-beer', isCounted: true, updatedAt: t1, logisticPushedAt: t0 }),
        // Jamais poussée : à pousser.
        makeCount({ id: 'c-water', eventId: 'event-next', shopId: 'shop-1', itemId: 'item-water', isCounted: true, updatedAt: t0, logisticPushedAt: null }),
      ]);
      mockPrisma.stockReconciliation.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'reco-1', ...data }),
      );

      const reco = await inventoryReconciliationService.createPreEventReconciliation('space-1', 'event-next', 'tenant-1', 'user-1');

      const [, dto] = resetSpy.mock.calls[0];
      expect(dto.lines.map((l: any) => l.itemRefId).sort()).toEqual(['item-beer', 'item-water']);
      // Seules les lignes poussées sont marquées, en SQL brut (pas d'update() Prisma).
      expect(mockPrisma.$executeRaw).toHaveBeenCalledTimes(1);
      const [strings, ids, versions, tenantId] = mockPrisma.$executeRaw.mock.calls[0];
      // Seule la version envoyée est marquée : une ligne modifiée pendant l'envoi garde un
      // `updatedAt` différent et repart au tick suivant (Nantes-Reims 10/10).
      expect(strings.join('?')).toContain('"logisticPushedAt" = ic."updatedAt"');
      expect(strings.join('?')).toContain('ic."updatedAt" = v.version');
      expect(tenantId).toBe('tenant-1');
      const marked = Object.fromEntries(ids.map((id: string, i: number) => [id, versions[i]]));
      expect(marked).toEqual({ 'c-beer': t1.toISOString(), 'c-water': t0.toISOString() });
      expect(mockPrisma.inventoryCount.update).not.toHaveBeenCalled();
      // Résultat du push archivé sur le document.
      expect((reco as any).meta.logisticPush).toEqual({ ok: true, reason: null, lineCount: 2 });
      resetSpy.mockRestore();
    });

    it('toutes les lignes validées déjà poussées et inchangées : aucun reset, nothing-new archivé', async () => {
      const resetSpy = jest.spyOn(logistics, 'reset').mockResolvedValue({} as any);
      mockPrisma.event.findFirst.mockImplementation(({ where }: any) =>
        Promise.resolve(where?.id ? { id: 'event-next', name: 'Prochain match' } : null),
      );
      wireElements(['shop-1'], [{ id: 'shop-1', name: 'Buvette 1' }]);
      wireCatalog([{ id: 'item-choco', name: 'Barre chocolatée', inventoryNumberOfUnits: 5 }]);
      mockPrisma.stockLevel.findMany.mockResolvedValue([]);
      mockPrisma.inventoryCount.findMany.mockResolvedValue([
        makeCount({ eventId: 'event-next', shopId: 'shop-1', itemId: 'item-choco', isCounted: true, updatedAt: new Date('2026-09-17T10:00:00Z'), logisticPushedAt: new Date('2026-09-17T10:00:00Z') }),
      ]);
      mockPrisma.stockReconciliation.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'reco-1', ...data }),
      );

      const reco = await inventoryReconciliationService.createPreEventReconciliation('space-1', 'event-next', 'tenant-1', 'user-1');

      expect(resetSpy).not.toHaveBeenCalled();
      expect((reco as any).meta.logisticPush).toEqual({ ok: false, reason: 'nothing-new', lineCount: 0 });
      resetSpy.mockRestore();
    });

    // Une feuille par match, régénérée : la ligne déjà poussée est REPRISE de la feuille
    // précédente (écart figé au moment du comptage). La recalculer relirait un attendu
    // Logistic qui contient déjà ce comptage → écart 0 à chaque régénération.
    it("régénération : une ligne déjà poussée et inchangée est reprise telle quelle de la feuille précédente", async () => {
      const resetSpy = jest.spyOn(logistics, 'reset').mockResolvedValue({} as any);
      mockPrisma.event.findFirst.mockImplementation(({ where }: any) =>
        Promise.resolve(where?.id ? { id: 'event-next', name: 'Prochain match' } : null),
      );
      wireElements(['shop-1'], [{ id: 'shop-1', name: 'Buvette 1' }]);
      wireCatalog([
        { id: 'item-choco', name: 'Barre chocolatée', inventoryNumberOfUnits: 5 },
        { id: 'item-beer', name: 'Bière', inventoryNumberOfUnits: 6 },
      ]);
      // Registre Logistic : contient déjà le comptage choco (2/3 poussés), et 3/1 de bière.
      mockPrisma.stockLevel.findMany.mockResolvedValue([
        { id: 'lv-1', elementId: 'shop-1', itemKey: 'Barre chocolatée', packedUnits: 2, looseUnits: 3, unitsPerPack: 5 },
        { id: 'lv-2', elementId: 'shop-1', itemKey: 'Bière', packedUnits: 3, looseUnits: 1, unitsPerPack: 6 },
      ]);
      const t0 = new Date('2026-09-17T10:00:00Z');
      const t1 = new Date('2026-09-17T11:00:00Z');
      mockPrisma.inventoryCount.findMany.mockResolvedValue([
        makeCount({ id: 'c-choco', eventId: 'event-next', shopId: 'shop-1', itemId: 'item-choco', packedUnits: 2, looseUnits: 3, isCounted: true, updatedAt: t0, logisticPushedAt: t1 }),
        makeCount({ id: 'c-beer', eventId: 'event-next', shopId: 'shop-1', itemId: 'item-beer', packedUnits: 4, looseUnits: 0, isCounted: true, updatedAt: t1, logisticPushedAt: null }),
      ]);
      mockPrisma.stockReconciliation.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'reco-2', ...data }),
      );
      const previousLines = [
        // Écart d'origine du choco : attendu 1/0, compté 2/3 (figé lors du premier push).
        { elementId: 'shop-1', elementName: 'Buvette 1', itemKey: 'item-choco', itemName: 'Barre chocolatée', unitsPerPack: 5, expectedPacked: 1, expectedLoose: 0, expectedUnits: 5, countedPacked: 2, countedLoose: 3, countedUnits: 13, countedSource: 'count', deltaPacked: 1, deltaLoose: 3, deltaUnits: 8, predictedUnits: 20, deltaVsPredicted: -7 },
      ];

      const reco = await inventoryReconciliationService.createPreEventReconciliation(
        'space-1', 'event-next', 'tenant-1', 'user-1', true, { 'shop-1': { 'item-choco': 30 } }, {}, previousLines,
      );
      const byKey = (k: string) => (reco.lines as any[]).find((l: any) => l.itemKey === k);

      // Reprise : écart d'origine conservé, besoin prédit rafraîchi.
      expect(byKey('item-choco')).toMatchObject({ expectedPacked: 1, deltaUnits: 8, countedSource: 'count', predictedUnits: 30, deltaVsPredicted: -17 });
      // Nouvelle ligne : calculée contre l'état Logistic courant (3/1), écart réel.
      expect(byKey('item-beer')).toMatchObject({ expectedPacked: 3, expectedLoose: 1, countedPacked: 4, countedLoose: 0, deltaPacked: 1, deltaLoose: -1 });
      expect((reco as any).meta.carriedLines).toBe(1);
      // Seule la bière part vers Logistic.
      const [, dto] = resetSpy.mock.calls[0];
      expect(dto.lines.map((l: any) => l.itemRefId)).toEqual(['item-beer']);
      resetSpy.mockRestore();
    });

    it('recalage Logistic en échec : le document de réconciliation est CONSERVÉ', async () => {
      const resetSpy = jest
        .spyOn(logistics, 'reset')
        .mockRejectedValue(new Error('element hors espace'));
      mockPrisma.event.findFirst.mockImplementation(({ where }: any) =>
        Promise.resolve(where?.id ? { id: 'event-next', name: 'Prochain match' } : null),
      );
      wireElements(['shop-1'], [{ id: 'shop-1', name: 'Buvette 1' }]);
      wireCatalog([{ id: 'item-choco', name: 'Barre chocolatée', inventoryNumberOfUnits: 5 }]);
      mockPrisma.stockLevel.findMany.mockResolvedValue([]);
      mockPrisma.inventoryCount.findMany.mockResolvedValue([
        makeCount({ eventId: 'event-next', shopId: 'shop-1', itemId: 'item-choco', packedUnits: 1, looseUnits: 0 }),
      ]);
      mockPrisma.stockReconciliation.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'reco-1', ...data }),
      );

      const reco = await inventoryReconciliationService.createPreEventReconciliation('space-1', 'event-next', 'tenant-1', 'user-1');

      expect(reco).toMatchObject({ id: 'reco-1', kind: 'pre-event' });
      resetSpy.mockRestore();
    });
  });

  describe('getPostEventBaseline (état Logistic + movementUnits de la fenêtre du match)', () => {
    const targetEvent = {
      id: 'event-1',
      name: 'Match A',
      eventDate: new Date('2026-07-10T18:00:00Z'),
      eventEndDate: new Date('2026-07-10T23:00:00Z'),
    };

    beforeEach(() => {
      mockPrisma.event.findFirst.mockImplementation(({ where }: any) =>
        Promise.resolve(where?.id ? targetEvent : null),
      );
      mockPrisma.spaceElement.findMany.mockImplementation(({ where }: any) =>
        Promise.resolve(where?.OR ? [{ id: 'shop-1' }] : []),
      );
      mockPrisma.menuItem.findMany.mockImplementation(({ where }: any) =>
        Promise.resolve(
          where?.id
            ? [{ id: 'item-beer', name: 'Biere', inventoryNumberOfUnits: 1 }]
            : [{ id: 'item-beer', name: 'Biere' }],
        ),
      );
    });

    /** Comptage pre-event de CE match : borne basse de la fenêtre movementUnits. */
    function wirePreEventSnapshot(at: Date | null) {
      mockPrisma.inventorySnapshot.findFirst.mockImplementation(({ where }: any) =>
        Promise.resolve(
          where?.kind === 'pre-event' && at
            ? makeSnapshot({ eventId: targetEvent.id, kind: 'pre-event', createdAt: at })
            : null,
        ),
      );
    }

    it('attendu = état Logistic (ventes déjà déduites, clamp ≥ 0) ; movementUnits = net de la fenêtre', async () => {
      wirePreEventSnapshot(new Date('2026-07-09T10:00:00Z'));
      mockPrisma.stockLevel.findMany.mockResolvedValue([
        { elementId: 'shop-1', itemKey: 'Biere', packedUnits: 7, looseUnits: 0, unitsPerPack: null },
      ]);
      mockPrisma.stockMovement.findMany.mockResolvedValue([
        { elementId: 'shop-1', itemKey: 'Biere', menuItemId: 'item-beer', packedDelta: 2, looseDelta: 0 },
      ]);

      const result = await inventoryBaselineService.getPostEventBaseline('space-1', 'event-1', 'tenant-1');

      expect(result.source).toBe('logistic-live');
      expect(result.expectedUnits['shop-1']['item-beer']).toBe(7);
      expect(result.movementUnits['shop-1']['item-beer']).toBe(2);
      expect(result.anchorEvent).toBeNull();
      expect(result.salesUnjoined).toBeNull();
      // BUG-378-02 : aucun recalage depuis un comptage post-event de cet event
      // → l'attendu Logistic est un stock de départ exploitable.
      expect(result.holdsPostEventCount).toBe(false);
    });

    it("BUG-378-02 : registre déjà recalé depuis le comptage POST-event de cet event → holdsPostEventCount=true", async () => {
      wirePreEventSnapshot(null);
      mockPrisma.stockLevel.findMany.mockResolvedValue([]);
      mockPrisma.stockMovement.findMany.mockResolvedValue([]);
      // L'ancre Logistic (`lastReco`) passe par le même findFirst : on répond
      // sur la forme de la requête, pas sur l'ordre des appels.
      mockPrisma.stockReconciliation.findFirst.mockImplementation(({ where }: any) =>
        Promise.resolve(where?.eventId === 'event-1' && where?.kind === null ? { id: 'reset-1' } : null),
      );

      const result = await inventoryBaselineService.getPostEventBaseline('space-1', 'event-1', 'tenant-1');

      expect(result.holdsPostEventCount).toBe(true);
      const call = mockPrisma.stockReconciliation.findFirst.mock.calls.find(
        ([arg]: any[]) => arg?.where?.eventId === 'event-1',
      );
      expect(call[0].where).toMatchObject({ spaceId: 'space-1', kind: null });
      expect(call[0].where.AND).toEqual([
        { meta: { path: ['source'], equals: 'inventory-count' } },
        { meta: { path: ['phase'], equals: 'post-event' } },
      ]);
      mockPrisma.stockReconciliation.findFirst.mockReset();
      mockPrisma.stockReconciliation.findFirst.mockResolvedValue(null);
    });

    it('fenêtre movementUnits : du comptage pre-event à eventEndDate + 1 j, SALE et INVENTORY_RESET exclus', async () => {
      const preAt = new Date('2026-07-09T10:00:00Z');
      wirePreEventSnapshot(preAt);
      mockPrisma.stockLevel.findMany.mockResolvedValue([]);
      mockPrisma.stockMovement.findMany.mockResolvedValue([]);

      await inventoryBaselineService.getPostEventBaseline('space-1', 'event-1', 'tenant-1');

      const { where } = mockPrisma.stockMovement.findMany.mock.calls[0][0];
      expect(where.createdAt).toEqual({ gt: preAt, lt: new Date('2026-07-11T23:00:00Z') });
      // INVENTORY_RESET : recalages depuis le comptage pendant le match (D1, 2026-10-06), pas des mouvements.
      expect(where.reason).toEqual({ notIn: ['SALE', 'INVENTORY_RESET'] });
    });

    it("sans comptage pre-event : la fenêtre démarre à eventDate — et l'attendu, lui, existe toujours", async () => {
      wirePreEventSnapshot(null);
      mockPrisma.stockLevel.findMany.mockResolvedValue([]);
      mockPrisma.stockMovement.findMany.mockResolvedValue([]);

      const result = await inventoryBaselineService.getPostEventBaseline('space-1', 'event-1', 'tenant-1');

      const { where } = mockPrisma.stockMovement.findMany.mock.calls[0][0];
      expect(where.createdAt.gt).toEqual(targetEvent.eventDate);
      // Plus de « — » faute d'ancre : l'état Logistic est la référence.
      expect(result.expected).toEqual({});
    });

    it('event hors espace/tenant : 404', async () => {
      mockPrisma.event.findFirst.mockResolvedValue(null);

      await expect(
        inventoryBaselineService.getPostEventBaseline('space-1', 'event-autre', 'tenant-1'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('getPreEventInventory — repli match précédent (BUG-241)', () => {
    it('exclut les événements simulés du repli (décision JLH 2026-08-20)', async () => {
      mockPrisma.event.findFirst.mockImplementation(({ where }: any) => {
        if (where?.id) return Promise.resolve({ id: 'event-next', eventDate: new Date('2026-08-29T00:00:00Z') });
        if (where?.eventDate) return Promise.resolve({ id: 'event-real', name: 'Vrai match' });
        return Promise.resolve(null);
      });
      mockPrisma.inventorySnapshot.findFirst.mockImplementation(({ where }: any) =>
        Promise.resolve(
          where?.kind === 'post-event' && where?.eventId === 'event-real'
            ? makeSnapshot({ eventId: 'event-real', kind: 'post-event' })
            : null,
        ),
      );

      const result = await inventoryBaselineService.getPreEventInventory('space-1', 'event-next', 'tenant-1');

      expect(result.source).toBe('previous-post-event');
      // Le lookup du match précédent porte le filtre : un « [Simulé] » (outil QA)
      // ne peut plus capter le repli du pré-remplissage.
      const prevCall = mockPrisma.event.findFirst.mock.calls.find(([arg]: any) => arg?.where?.eventDate);
      expect(prevCall[0].where.isSimulated).toBe(false);
    });
  });

  // ── BUG-233 : expurgation des attendus pour les non-porteurs ────────────────

  describe('expurgation des attendus (BUG-233, canSeeExpected=false)', () => {
    const preDoc = {
      id: 'reco-pre',
      eventId: 'event-1',
      eventName: 'Match A',
      kind: 'pre-event',
      createdAt: new Date('2026-07-01T10:00:00Z'),
      createdBy: 'user-1',
      lines: [
        {
          elementId: 'shop-1',
          elementName: 'Buvette 1',
          itemKey: 'item-1',
          itemName: 'Coca',
          expectedPacked: 19,
          expectedLoose: 14,
          countedPacked: 19,
          countedLoose: 12,
          deltaPacked: 0,
          deltaLoose: -2,
        },
      ],
    };
    const postDoc = {
      id: 'reco-post',
      eventId: 'event-0',
      eventName: 'Match B',
      kind: 'post-event',
      createdAt: new Date('2026-06-01T10:00:00Z'),
      createdBy: 'user-1',
      lines: [{ elementId: 'shop-1', itemKey: 'item-1', soldUnits: 380, countedUnits: 85, missingUnits: 3 }],
    };

    it('listInventoryReconciliations : lignes pre-event expurgées (expected ET delta), post-event intactes', async () => {
      mockPrisma.stockReconciliation.findMany.mockResolvedValue([preDoc, postDoc]);

      const docs = await inventoryReconciliationService.listInventoryReconciliations('space-1', 'tenant-1', false);

      const pre = docs.find((d: any) => d.id === 'reco-pre');
      // Attendus ET deltas retirés (delta seul suffirait à reconstruire :
      // expected = counted − delta). Le compté et les identités restent.
      expect(pre.lines[0]).toEqual({
        elementId: 'shop-1',
        elementName: 'Buvette 1',
        itemKey: 'item-1',
        itemName: 'Coca',
        countedPacked: 19,
        countedLoose: 12,
      });
      // Post-event : lignes fournies par le client, aucune donnée cachée → intactes.
      const post = docs.find((d: any) => d.id === 'reco-post');
      expect(post.lines).toEqual(postDoc.lines);
    });

    it('listInventoryReconciliations : porteur de la permission → documents complets', async () => {
      mockPrisma.stockReconciliation.findMany.mockResolvedValue([preDoc]);

      const docs = await inventoryReconciliationService.listInventoryReconciliations('space-1', 'tenant-1', true);

      expect(docs[0].lines[0].expectedPacked).toBe(19);
      expect(docs[0].lines[0].deltaLoose).toBe(-2);
    });

    it('createPreEventReconciliation : réponse expurgée mais document PERSISTÉ complet', async () => {
      mockPrisma.event.findFirst.mockImplementation(({ where }: any) =>
        Promise.resolve(where?.id ? { id: 'event-next', name: 'Prochain match' } : null),
      );
      // Attendus = état Logistic (décision JLH 2026-08-20) : le registre porte
      // 3 packs + 2 vrac — les lignes persistées doivent les refléter.
      mockPrisma.stockLevel.findMany.mockResolvedValue([
        { elementId: 'shop-1', itemKey: 'Barre chocolatée', packedUnits: 3, looseUnits: 2, unitsPerPack: null },
      ]);
      mockPrisma.inventoryCount.findMany.mockResolvedValue([
        makeCount({ eventId: 'event-next', shopId: 'shop-1', itemId: 'item-choco', packedUnits: 2, looseUnits: 3 }),
      ]);
      mockPrisma.menuItem.findMany.mockResolvedValue([{ id: 'item-choco', name: 'Barre chocolatée' }]);
      // Dispatch spaceElement : ids d'espace (where.OR) vs dénormalisation des noms.
      mockPrisma.spaceElement.findMany.mockImplementation(({ where }: any) =>
        Promise.resolve(where?.OR ? [{ id: 'shop-1' }] : [{ id: 'shop-1', name: 'Buvette 1' }]),
      );
      mockPrisma.stockReconciliation.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'reco-1', ...data }),
      );

      const reco = await inventoryReconciliationService.createPreEventReconciliation(
        'space-1',
        'event-next',
        'tenant-1',
        'user-1',
        false, // appelant SANS front.fb.preInventoryExpected
      );

      // Réponse : ni attendus ni deltas, compté conservé.
      const line = (reco.lines as any[])[0];
      expect(line.expectedPacked).toBeUndefined();
      expect(line.expectedLoose).toBeUndefined();
      expect(line.deltaPacked).toBeUndefined();
      expect(line.deltaLoose).toBeUndefined();
      expect(line.countedPacked).toBe(2);
      // Base : le document créé porte les lignes COMPLÈTES (l'expurgation ne
      // concerne que la réponse).
      const persisted = mockPrisma.stockReconciliation.create.mock.calls[0][0].data;
      expect((persisted.lines as any[])[0].expectedPacked).toBe(3);
    });
  });

  // ── Suppression d'un document (repartir de zéro) ────────────────────────────

  // ── Identité article « à 1 cran » (fix 2026-09-17, retour Bertrand sur Auxerre 6A) ──
  // L'inventaire compte un ingrédient sous son id MarketPrice (componentIngredientId) et
  // dédoublonne par NOM : « Coca-Cola CAN 33cl » en recette est compté sous son id
  // MarketPrice même si un MenuItem homonyme existe. La feuille ne résolvait que MenuItem :
  // ligne comptée exclue (« orpheline »), remplacée par la valeur Logistic « (L) » sous
  // l'id MenuItem, et aucun hint « Attendu » à l'écran. 70 % des lignes comptées en base.
  describe('identité article multi-catalogue (MenuItem / MarketPrice / MenuComponent)', () => {
    const byIdOrName = <T extends Record<string, any>>(rows: T[], nameField: string) =>
      ({ where }: any = {}) =>
        Promise.resolve(
          rows.filter((r) => {
            if (where?.id?.in && !where.id.in.includes(r.id)) return false;
            if (where?.[nameField]?.in && !where[nameField].in.includes(r[nameField])) return false;
            return true;
          }),
        );

    function wireCatalogs({
      menuItems = [] as Array<{ id: string; name: string; inventoryNumberOfUnits?: number }>,
      marketPrices = [] as Array<{ id: string; itemName: string; packedUnits?: number | null; unitsPerPurchase?: number | null; inventoryPackaging?: string | null; purchasePackaging?: string | null }>,
      components = [] as Array<{ id: string; name: string; packedUnits?: number | null }>,
    }) {
      mockPrisma.menuItem.findMany.mockImplementation(
        byIdOrName(menuItems.map((m) => ({ inventoryNumberOfUnits: 1, ...m })), 'name'),
      );
      mockPrisma.marketPrice.findMany.mockImplementation(
        byIdOrName(marketPrices.map((m) => ({ packedUnits: null, ...m })), 'itemName'),
      );
      mockPrisma.menuComponent.findMany.mockImplementation(
        byIdOrName(components.map((c) => ({ packedUnits: null, ...c })), 'name'),
      );
    }

    const catalogs = {
      menuItems: [
        { id: 'mi-coca', name: 'Coca-Cola CAN 33cl' },
        { id: 'mi-choco', name: 'Barre chocolatée' },
        { id: 'mi-beer', name: 'Bière' },
      ],
      marketPrices: [
        { id: 'mp-coca', itemName: 'Coca-Cola CAN 33cl', packedUnits: 24 },
        { id: 'mp-frites', itemName: 'Frites', packedUnits: 10 },
        { id: 'mp-beer', itemName: 'Bière' },
      ],
      components: [{ id: 'comp-sauce', name: 'Sauce pickle' }],
    };

    beforeEach(() => {
      mockPrisma.event.findFirst.mockImplementation(({ where }: any) =>
        Promise.resolve(where?.id ? { id: 'event-next', name: 'AJA-Brest' } : null),
      );
      mockPrisma.spaceElement.findMany.mockImplementation(({ where }: any) =>
        Promise.resolve(where?.OR ? [{ id: '6A' }] : [{ id: '6A', name: '6A' }]),
      );
      wireCatalogs(catalogs);
      mockPrisma.stockLevel.findMany.mockResolvedValue([
        { elementId: '6A', itemKey: 'Coca-Cola CAN 33cl', packedUnits: 0, looseUnits: 10, unitsPerPack: null },
        { elementId: '6A', itemKey: 'Frites', packedUnits: 0, looseUnits: 20, unitsPerPack: null },
        { elementId: '6A', itemKey: 'Bière', packedUnits: 0, looseUnits: 5, unitsPerPack: null },
      ]);
      mockPrisma.stockReconciliation.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'reco-1', ...data }),
      );
      jest.spyOn(logistics, 'reset').mockResolvedValue({} as any);
    });

    it('feuille pre-event : une ligne comptée sous un id MarketPrice / MenuComponent est conservée, avec son attendu Logistic et son conditionnement', async () => {
      mockPrisma.inventoryCount.findMany.mockResolvedValue([
        makeCount({ id: 'c1', eventId: 'event-next', shopId: '6A', itemId: 'mp-coca', packedUnits: 0, looseUnits: 7, isCounted: true }),
        makeCount({ id: 'c2', eventId: 'event-next', shopId: '6A', itemId: 'mp-frites', packedUnits: 1, looseUnits: 2, isCounted: true }),
        makeCount({ id: 'c3', eventId: 'event-next', shopId: '6A', itemId: 'comp-sauce', packedUnits: 0, looseUnits: 3, isCounted: true }),
        makeCount({ id: 'c4', eventId: 'event-next', shopId: '6A', itemId: 'mi-choco', packedUnits: 0, looseUnits: 4, isCounted: true }),
      ]);

      const reco = await inventoryReconciliationService.createPreEventReconciliation('6A-space', 'event-next', 'tenant-1', 'user-1');
      const lines = reco.lines as any[];
      const byKey = (k: string) => lines.find((l) => l.itemKey === k);

      // Coca : UNE ligne, sous l'id compté (MarketPrice), attendu joint par nom, pas de doublon (L) sous mi-coca.
      expect(lines.filter((l) => l.itemName === 'Coca-Cola CAN 33cl')).toHaveLength(1);
      expect(byKey('mp-coca')).toMatchObject({
        itemName: 'Coca-Cola CAN 33cl',
        itemKind: 'marketPrice',
        countedSource: 'count',
        countedLoose: 7,
        expectedLoose: 10,
        deltaLoose: -3,
        unitsPerPack: 24,
        countedUnits: 7,
        expectedUnits: 10,
        deltaUnits: -3,
      });
      expect(byKey('mi-coca')).toBeUndefined();
      // Frites : MarketPrice seul (aucun MenuItem homonyme), conditionnement MarketPrice.
      expect(byKey('mp-frites')).toMatchObject({ itemName: 'Frites', countedSource: 'count', unitsPerPack: 10, countedUnits: 12, expectedUnits: 20, deltaUnits: -8 });
      // Composant compté, absent du registre : attendu « — », jamais 0 fabriqué.
      expect(byKey('comp-sauce')).toMatchObject({ itemName: 'Sauce pickle', itemKind: 'menuComponent', countedSource: 'count', countedLoose: 3, expectedLoose: null, deltaLoose: null });
      expect(byKey('mi-choco')).toMatchObject({ itemKind: 'menuItem', countedSource: 'count', countedLoose: 4 });
      // Bière : Logistic seule, deux ids homonymes → UNE ligne (L) sous l'id principal (MenuItem).
      expect(lines.filter((l) => l.itemName === 'Bière')).toHaveLength(1);
      expect(byKey('mi-beer')).toMatchObject({ countedSource: 'logistic', countedLoose: 5 });
      expect(byKey('mp-beer')).toBeUndefined();
      expect((reco as any).meta.orphanLinesExcluded).toBe(0);
      // Le push Logistic couvre les 4 lignes comptées (inchangé).
      const [, dto] = (logistics.reset as jest.Mock).mock.calls[0];
      expect(dto.lines.map((l: any) => l.itemRefId).sort()).toEqual(['comp-sauce', 'mi-choco', 'mp-coca', 'mp-frites']);
    });

    it("feuille pre-event : un id qui ne résout dans aucun catalogue reste exclu (vrai orphelin)", async () => {
      mockPrisma.inventoryCount.findMany.mockResolvedValue([
        makeCount({ id: 'c1', eventId: 'event-next', shopId: '6A', itemId: 'id-supprime', packedUnits: 0, looseUnits: 7, isCounted: true }),
      ]);
      const reco = await inventoryReconciliationService.createPreEventReconciliation('6A-space', 'event-next', 'tenant-1', 'user-1');
      expect((reco.lines as any[]).find((l) => l.itemKey === 'id-supprime')).toBeUndefined();
      expect((reco as any).meta.orphanLinesExcluded).toBe(1);
    });

    it("attendus à l'écran (pre-event-baseline) : exposés sous TOUS les ids homonymes, dans le conditionnement de chaque id", async () => {
      const result = await inventoryBaselineService.getPreEventBaseline('6A-space', 'event-next', 'tenant-1');
      // Coca : sous l'id MenuItem ET l'id MarketPrice ; le pack de 24 du MarketPrice vaut
      // pour les deux (repli par nom, parité front `mpByName.get(name)`).
      expect(result.expected['6A']['mi-coca']).toEqual({ packed: 0, loose: 10, units: 10, unitsPerPack: 24 });
      expect(result.expected['6A']['mp-coca']).toEqual({ packed: 0, loose: 10, units: 10, unitsPerPack: 24 });
      // Frites : aucun MenuItem homonyme, ne doit plus être « non joignable ».
      expect(result.expected['6A']['mp-frites']).toEqual({ packed: 2, loose: 0, units: 20, unitsPerPack: 10 });
      expect(result.unjoinedItemKeys).toEqual([]);
    });

    it('conditionnement : MenuItem (intention) > MarketPrice par id ou nom > MenuComponent, sinon 1', async () => {
      wireCatalogs({
        menuItems: [
          { id: 'mi-x', name: 'X', inventoryNumberOfUnits: 6 },
          { id: 'mi-y', name: 'Y' },
        ],
        marketPrices: [
          { id: 'mp-x', itemName: 'X', packedUnits: 24 },
          { id: 'mp-y', itemName: 'Y', packedUnits: 12 },
        ],
        components: [{ id: 'comp-z', name: 'Z', packedUnits: 8 }],
      });
      const upp = await (inventoryUnitResolverService as any).resolveInventoryUnitsPerPack(['mi-x', 'mp-x', 'mi-y', 'mp-y', 'comp-z', 'inconnu'], 'tenant-1');
      expect(upp.get('mi-x')).toBe(6); // intention du menu item
      expect(upp.get('mp-x')).toBe(6); // même nom : le menu item prime aussi sur l'id MarketPrice (parité front)
      expect(upp.get('mi-y')).toBe(12); // 1 = défaut, repli MarketPrice par nom
      expect(upp.get('mp-y')).toBe(12);
      expect(upp.get('comp-z')).toBe(8);
      expect(upp.get('inconnu')).toBe(1);
    });

    it('conditionnement : une variante MarketPrice à packedUnits 0 garde son unitsPerPurchase, sans emprunter celui d\'un autre fournisseur du même nom', async () => {
      wireCatalogs({
        menuItems: [],
        marketPrices: [
          { id: 'mp-defacto', itemName: 'Barquette Hot dog', packedUnits: 1200, unitsPerPurchase: 1200, inventoryPackaging: 'Carton', purchasePackaging: 'Carton' },
          { id: 'mp-0000000', itemName: 'Barquette Hot dog', packedUnits: 0, unitsPerPurchase: 100, inventoryPackaging: 'Carton', purchasePackaging: 'Carton' },
        ],
        components: [],
      });
      const upp = await (inventoryUnitResolverService as any).resolveInventoryUnitsPerPack(['mp-0000000', 'mp-defacto'], 'tenant-1');
      expect(upp.get('mp-0000000')).toBe(100);
      expect(upp.get('mp-defacto')).toBe(1200);
    });

    it('conditionnement : Coca Carton/Carton, packedUnits 1 et unitsPerPurchase 24 donne 24 ; types differents ne donnent pas la contenance d\'achat', async () => {
      wireCatalogs({
        menuItems: [],
        marketPrices: [
          { id: 'mp-coca', itemName: 'Coca SS', packedUnits: 1, unitsPerPurchase: 24, inventoryPackaging: 'Carton', purchasePackaging: 'Carton' },
          { id: 'mp-mix', itemName: 'Sachet mixte', packedUnits: null, unitsPerPurchase: 12, inventoryPackaging: 'Sachet', purchasePackaging: 'Box' },
        ],
        components: [],
      });
      const upp = await (inventoryUnitResolverService as any).resolveInventoryUnitsPerPack(['mp-coca', 'mp-mix'], 'tenant-1');
      expect(upp.get('mp-coca')).toBe(24);
      expect(upp.get('mp-mix')).toBe(1);
    });
  });

  describe('deleteInventoryReconciliation', () => {
    it('supprime un document pre/post-event du space', async () => {
      mockPrisma.stockReconciliation.findFirst.mockResolvedValue({ id: 'reco-1', kind: 'post-event' });
      mockPrisma.stockReconciliation.delete.mockResolvedValue({ id: 'reco-1' });

      const result = await inventoryReconciliationService.deleteInventoryReconciliation('space-1', 'reco-1', 'tenant-1');

      expect(mockPrisma.stockReconciliation.findFirst).toHaveBeenCalledWith({
        where: { id: 'reco-1', tenantId: 'tenant-1', spaceId: 'space-1', kind: { in: ['post-event', 'pre-event'] } },
        select: { id: true },
      });
      expect(mockPrisma.stockReconciliation.delete).toHaveBeenCalledWith({ where: { id: 'reco-1' } });
      expect(result).toEqual({ id: 'reco-1', deleted: true });
    });

    it('404 sur un document inconnu ou hors périmètre (reset logistique kind null protégé)', async () => {
      mockPrisma.stockReconciliation.findFirst.mockResolvedValue(null);

      await expect(
        inventoryReconciliationService.deleteInventoryReconciliation('space-1', 'reco-logistic', 'tenant-1'),
      ).rejects.toThrow('not found');
      expect(mockPrisma.stockReconciliation.delete).not.toHaveBeenCalled();
    });
  });
  // ── Phase de comptage pre/post (BUG-237) ────────────────────────────────────

  describe('getBySpaceAndEvent — phase de comptage (BUG-237)', () => {
    const preSnapshotAt = new Date('2026-07-24T10:00:00Z');

    /** Snapshot pre-event présent = comptage d'avant-match clôturé. */
    function wirePreSnapshot() {
      mockPrisma.inventorySnapshot.findFirst.mockImplementation(({ where }: any) =>
        Promise.resolve(
          where?.kind === 'pre-event' ? { createdAt: preSnapshotAt, kind: 'pre-event' } : null,
        ),
      );
    }

    it('phase post : une ligne figée AVANT la clôture du pre-event redevient « à compter »', async () => {
      wirePreSnapshot();
      mockPrisma.inventoryCount.findMany.mockResolvedValue([
        makeCount({
          updatedAt: new Date('2026-07-24T09:00:00Z'),
          isCounted: true,
          countingStatus: 'counted',
        }),
      ]);

      const result = await inventoryCountService.getBySpaceAndEvent('space-1', 'event-1', 'tenant-1', 'post-event');
      const line = result.inventoryCounts['shop-1']['item-1'];

      // Valeurs conservées (proposition utile au recomptage)…
      expect(line.packedUnits).toBe(4);
      expect(line.looseUnits).toBe(1);
      // …mais PAS la validation : sinon l'écran s'ouvre « 100 % compté » et un
      // seul clic archive un post-event égal au comptage d'avant-match.
      expect(line.isCounted).toBe(false);
      expect(line.countingStatus).toBe('pending');
      expect(line.carriedFromPreEvent).toBe(true);
    });

    it('phase post : une ligne modifiée APRÈS la clôture du pre-event reste comptée', async () => {
      wirePreSnapshot();
      mockPrisma.inventoryCount.findMany.mockResolvedValue([
        makeCount({
          updatedAt: new Date('2026-07-24T12:00:00Z'),
          isCounted: true,
          countingStatus: 'counted',
        }),
      ]);

      const line = (await inventoryCountService.getBySpaceAndEvent('space-1', 'event-1', 'tenant-1', 'post-event'))
        .inventoryCounts['shop-1']['item-1'];

      expect(line.isCounted).toBe(true);
      expect(line.countingStatus).toBe('counted');
      expect(line.carriedFromPreEvent).toBeUndefined();
    });

    it('sans phase (appelants historiques) : comportement inchangé', async () => {
      wirePreSnapshot();
      mockPrisma.inventoryCount.findMany.mockResolvedValue([
        makeCount({ updatedAt: new Date('2026-07-24T09:00:00Z'), isCounted: true }),
      ]);

      const line = (await inventoryCountService.getBySpaceAndEvent('space-1', 'event-1', 'tenant-1'))
        .inventoryCounts['shop-1']['item-1'];

      expect(line.isCounted).toBe(true);
      expect(line.carriedFromPreEvent).toBeUndefined();
    });

    it('phase post sans snapshot pre-event : rien à requalifier', async () => {
      mockPrisma.inventorySnapshot.findFirst.mockResolvedValue(null);
      mockPrisma.inventoryCount.findMany.mockResolvedValue([
        makeCount({ updatedAt: new Date('2026-07-24T09:00:00Z'), isCounted: true }),
      ]);

      const line = (await inventoryCountService.getBySpaceAndEvent('space-1', 'event-1', 'tenant-1', 'post-event'))
        .inventoryCounts['shop-1']['item-1'];

      expect(line.isCounted).toBe(true);
    });
  });

  // ── Taille de paquet unique de bout en bout (BUG-239) ───────────────────────

  describe('computeLogisticExpected — conditionnement inventaire vs logistique (BUG-239)', () => {
    beforeEach(() => {
      mockPrisma.event.findFirst.mockImplementation(({ where }: any) =>
        Promise.resolve(where?.id ? { id: 'event-next', name: 'Match cible' } : null),
      );
      mockPrisma.spaceElement.findMany.mockImplementation(({ where }: any) =>
        Promise.resolve(where?.OR ? [{ id: 'shop-1' }] : [{ id: 'shop-1', name: 'Buvette' }]),
      );
      // Référentiel INVENTAIRE : carton de 24 (fiche menu item). Le registre
      // Logistic, lui, est tenu en packs de 12 (unitsPerPack du niveau).
      mockPrisma.menuItem.findMany.mockImplementation(({ where }: any) =>
        Promise.resolve(
          where?.id
            ? [{ id: 'item-coke', name: 'Coca-Cola CAN 33cl', inventoryNumberOfUnits: 24 }]
            : [{ id: 'item-coke', name: 'Coca-Cola CAN 33cl' }],
        ),
      );
    });

    it("un niveau tenu en packs de 12 se re-découpe en cartons de 24 à l'écran", async () => {
      mockPrisma.stockLevel.findMany.mockResolvedValue([
        { elementId: 'shop-1', itemKey: 'Coca-Cola CAN 33cl', packedUnits: 11, looseUnits: 0, unitsPerPack: 12 },
      ]);

      const result = await inventoryBaselineService.getPreEventBaseline('space-1', 'event-next', 'tenant-1');

      // 11 × 12 = 132 unités, re-découpées dans l'unité de l'ÉCRAN (24) :
      // 5 cartons + 12 en vrac. Additionner des packs de tailles différentes
      // donnait 11 « packs » légendés « cartons de 24 » (bug d'origine).
      expect(result.expected['shop-1']['item-coke']).toEqual({
        packed: 5,
        loose: 12,
        units: 132,
        unitsPerPack: 24,
      });
    });

    it('le vrac du registre est reporté dans le total en unités avant re-découpage', async () => {
      mockPrisma.stockLevel.findMany.mockResolvedValue([
        { elementId: 'shop-1', itemKey: 'Coca-Cola CAN 33cl', packedUnits: 9, looseUnits: 6, unitsPerPack: 12 },
      ]);

      const result = await inventoryBaselineService.getPreEventBaseline('space-1', 'event-next', 'tenant-1');

      // 9 × 12 + 6 = 114 = 4 cartons de 24 + 18.
      expect(result.expected['shop-1']['item-coke']).toEqual({
        packed: 4,
        loose: 18,
        units: 114,
        unitsPerPack: 24,
      });
    });

    it('les lignes de réconciliation pre-event portent le conditionnement du calcul', async () => {
      mockPrisma.stockLevel.findMany.mockResolvedValue([
        { elementId: 'shop-1', itemKey: 'Coca-Cola CAN 33cl', packedUnits: 10, looseUnits: 0, unitsPerPack: 12 },
      ]);
      mockPrisma.inventoryCount.findMany.mockResolvedValue([]);
      // Comptage pre-event en cours (fusion `getBySpaceAndEvent`) : snapshot non kindé.
      mockPrisma.inventorySnapshot.findFirst.mockImplementation(({ where }: any) =>
        Promise.resolve(
          where?.eventId === 'event-next' && !where?.kind
            ? makeSnapshot({
                eventId: 'event-next',
                // isCounted : sans validation, la ligne prendrait la valeur Logistic (BUG-383-02).
                inventoryCounts: { 'shop-1': { 'item-coke': { packedUnits: 4, looseUnits: 20, isCounted: true } } },
              })
            : null,
        ),
      );
      mockPrisma.stockReconciliation.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'reco-1', ...data }),
      );

      const doc: any = await inventoryReconciliationService.createPreEventReconciliation('space-1', 'event-next', 'tenant-1');
      const line = doc.lines[0];

      expect(line.unitsPerPack).toBe(24);
      expect(line.expectedUnits).toBe(120); // 10 packs de 12 = 120 unités
      expect(line.countedUnits).toBe(116); // 4 × 24 + 20
      expect(line.deltaUnits).toBe(-4); // compté − attendu
    });

    describe('mode « compter en unite » (MarketPrice.countInStockUnit)', () => {
      beforeEach(() => {
        // Ligne cochee pour le meme nom : elle prime sur la fiche menu item (carton de 24).
        mockPrisma.marketPrice.findMany.mockImplementation(({ where }: any) =>
          Promise.resolve(
            where?.itemName
              ? [{ itemName: 'Coca-Cola CAN 33cl', packedUnits: 30, unitsPerPurchase: null, inventoryPackaging: 'Fut', purchasePackaging: 'Fut', countInStockUnit: true }]
              : [],
          ),
        );
      });

      it('un niveau encore tenu en futs de 30 est converti en unites, jamais additionne tel quel', async () => {
        mockPrisma.stockLevel.findMany.mockResolvedValue([
          { elementId: 'shop-1', itemKey: 'Coca-Cola CAN 33cl', packedUnits: 2, looseUnits: 5, unitsPerPack: 30 },
        ]);

        const result = await inventoryBaselineService.getPreEventBaseline('space-1', 'event-next', 'tenant-1');

        // 2 x 30 + 5 = 65 unites, contenance 1 (pas de re-decoupage en cartons de 24).
        expect(result.expected['shop-1']['item-coke']).toEqual({ packed: 65, loose: 0, units: 65, unitsPerPack: 1 });
      });

      it('un niveau deja rebase en unites reste inchange', async () => {
        mockPrisma.stockLevel.findMany.mockResolvedValue([
          { elementId: 'shop-1', itemKey: 'Coca-Cola CAN 33cl', packedUnits: 0, looseUnits: 65.5, unitsPerPack: 1 },
        ]);

        const result = await inventoryBaselineService.getPreEventBaseline('space-1', 'event-next', 'tenant-1');

        expect(result.expected['shop-1']['item-coke']).toEqual({ packed: 65, loose: 0.5, units: 65.5, unitsPerPack: 1 });
      });

      it('la reconciliation compte packed + loose en unites (contenance 1 explicite)', async () => {
        mockPrisma.stockLevel.findMany.mockResolvedValue([
          { elementId: 'shop-1', itemKey: 'Coca-Cola CAN 33cl', packedUnits: 0, looseUnits: 70, unitsPerPack: 1 },
        ]);
        mockPrisma.inventoryCount.findMany.mockResolvedValue([]);
        mockPrisma.inventorySnapshot.findFirst.mockImplementation(({ where }: any) =>
          Promise.resolve(
            where?.eventId === 'event-next' && !where?.kind
              ? makeSnapshot({
                  eventId: 'event-next',
                  inventoryCounts: { 'shop-1': { 'item-coke': { packedUnits: 60, looseUnits: 4, isCounted: true } } },
                })
              : null,
          ),
        );
        mockPrisma.stockReconciliation.create.mockImplementation(({ data }: any) =>
          Promise.resolve({ id: 'reco-1', ...data }),
        );

        const doc: any = await inventoryReconciliationService.createPreEventReconciliation('space-1', 'event-next', 'tenant-1');
        const line = doc.lines[0];

        expect(line.unitsPerPack).toBe(1);
        expect(line.expectedUnits).toBe(70);
        expect(line.countedUnits).toBe(64);
        expect(line.deltaUnits).toBe(-6);
      });
    });
  });



  // ── Stock de départ du post-event : repli scopé et tracé (BUG-241) ──────────

  describe('getPreEventInventory — provenance du stock de départ (BUG-241)', () => {
    const target = { id: 'event-N', eventDate: new Date('2026-07-20T18:00:00Z') };

    it("comptage d'avant-match du MÊME event : source 'pre-event'", async () => {
      mockPrisma.event.findFirst.mockImplementation(({ where }: any) =>
        Promise.resolve(where?.id ? target : null),
      );
      mockPrisma.inventorySnapshot.findFirst.mockImplementation(({ where }: any) =>
        Promise.resolve(
          where?.kind === 'pre-event'
            ? makeSnapshot({ id: 'snap-pre', eventId: 'event-N', kind: 'pre-event' })
            : null,
        ),
      );

      const result: any = await inventoryBaselineService.getPreEventInventory('space-1', 'event-N', 'tenant-1');

      expect(result.source).toBe('pre-event');
      expect(result.id).toBe('snap-pre');
    });

    it('sans pre-event : repli sur le post-event du match PRÉCÉDENT, tracé', async () => {
      mockPrisma.event.findFirst.mockImplementation(({ where }: any) => {
        if (where?.id) return Promise.resolve(target);
        if (where?.eventDate?.lt) return Promise.resolve({ id: 'event-N-1', name: 'Match précédent' });
        return Promise.resolve(null);
      });
      mockPrisma.inventorySnapshot.findFirst.mockImplementation(({ where }: any) =>
        Promise.resolve(
          where?.kind === 'post-event' && where?.eventId === 'event-N-1'
            ? makeSnapshot({ id: 'snap-prev', eventId: 'event-N-1', kind: 'post-event' })
            : null,
        ),
      );

      const result: any = await inventoryBaselineService.getPreEventInventory('space-1', 'event-N', 'tenant-1');

      expect(result.source).toBe('previous-post-event');
      expect(result.id).toBe('snap-prev');
      expect(result.previousEvent).toEqual({ id: 'event-N-1', name: 'Match précédent' });
    });

    it('ne pioche PLUS un snapshot quelconque du space (bascule silencieuse interdite)', async () => {
      mockPrisma.event.findFirst.mockImplementation(({ where }: any) =>
        Promise.resolve(where?.id ? target : null),
      );
      // Ni pre-event de N, ni post-event du match précédent → null, et surtout
      // pas « le dernier snapshot du space avant le jour du match ».
      mockPrisma.inventorySnapshot.findFirst.mockResolvedValue(null);

      expect(await inventoryBaselineService.getPreEventInventory('space-1', 'event-N', 'tenant-1')).toBeNull();
    });
  });

  // ── Contexte de fabrication archivé (BUG-238) ───────────────────────────────

  describe('createPostEventReconciliation — meta', () => {
    it('archive la provenance du stock de départ et les ventes non rattachées', async () => {
      mockPrisma.event.findFirst.mockResolvedValue({ id: 'event-1', name: 'Match' });
      mockPrisma.stockReconciliation.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'reco-1', ...data }),
      );

      await inventoryReconciliationService.createPostEventReconciliation(
        'space-1',
        {
          eventId: 'event-1',
          lines: [],
          preEventSource: 'previous-post-event',
          salesUnjoined: { shopNames: ['Buvette Nord'], itemNames: [], units: 42 },
          countedProgress: [80, 128],
        } as any,
        'tenant-1',
      );

      const { data } = mockPrisma.stockReconciliation.create.mock.calls[0][0];
      expect(data.meta).toEqual({
        baseline: { source: 'previous-post-event', fallback: null, uncoveredElements: null },
        salesUnjoined: { shopNames: ['Buvette Nord'], itemNames: [], units: 42 },
        countedProgress: [80, 128],
        // Q35/explosion des ventes (develop 4e0c5fa) : provenance des ventes
        // archivée — null quand le client ne l'a pas fournie.
        salesSource: null,
        // BUG-378-02 : contexte prédit / périmètre, null quand non fourni.
        predictedSource: null,
        predictedUnjoined: null,
        perimeterExcluded: null,
        // Feuille finale (« Générer la réconciliation ») : pas un brouillon.
        draft: false,
      });
    });
  });
});
