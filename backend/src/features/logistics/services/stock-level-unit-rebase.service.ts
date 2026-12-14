import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../core/database/prisma.service';
import { marketPricePackSize, MarketPricePackFields } from '../../../shared/utils/market-price-pack-size';

export type RebasableMarketPrice = MarketPricePackFields & {
  id: string;
  tenantId: string;
  itemName: string;
  countInStockUnit?: boolean | null;
};

/**
 * Rebasage des StockLevel quand un Market Price passe de « compter en conditionnement » a
 * « compter en unite reelle » (MarketPrice.countInStockUnit) ou l'inverse. Le total en unites
 * de base est conserve, seule sa repartition packs / vrac change.
 */
@Injectable()
export class StockLevelUnitRebaseService {
  private readonly logger = new Logger(StockLevelUnitRebaseService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * A appeler dans la transaction qui a modifie le flag, avec le Market Price deja mis a jour.
   * Sans effet si une ligne homonyme (autre fournisseur) reste cochee : l'unite effective
   * du nom ne change alors pas. Retourne le nombre de niveaux convertis.
   */
  async rebaseForFlagChange(tx: Prisma.TransactionClient, mp: RebasableMarketPrice): Promise<number> {
    const toUnit = mp.countInStockUnit === true;
    const otherChecked = await tx.marketPrice.count({
      where: { tenantId: mp.tenantId, deletedAt: null, itemName: mp.itemName, countInStockUnit: true, id: { not: mp.id } },
    });
    if (otherChecked > 0) return 0;

    // Passage a faux : contenance du colis, hors effet du flag.
    const packSize = toUnit ? 1 : marketPricePackSize({ ...mp, countInStockUnit: false });
    if (!toUnit && (!packSize || packSize <= 1)) return 0;

    const levels = await tx.stockLevel.findMany({
      where: { tenantId: mp.tenantId, OR: [{ marketPriceId: mp.id }, { itemKey: mp.itemName }] },
      select: { id: true, packedUnits: true, looseUnits: true, unitsPerPack: true },
    });
    let converted = 0;
    for (const level of levels) {
      const next = toUnit
        ? this.toUnit(level.packedUnits, level.looseUnits, level.unitsPerPack)
        : this.toPacks(level.packedUnits, level.looseUnits, level.unitsPerPack, packSize as number);
      // eslint-disable-next-line no-await-in-loop -- valeurs distinctes par niveau, dans la transaction appelante
      await tx.stockLevel.update({
        where: { id: level.id },
        data: { packedUnits: next.packed, looseUnits: next.loose, unitsPerPack: next.unitsPerPack },
      });
      converted++;
    }
    this.logger.log(`Rebasage stock de « ${mp.itemName} » vers ${toUnit ? 'unite reelle' : 'conditionnement'} : ${converted} niveau(x)`);
    return converted;
  }

  /** total = packs x contenance + vrac ; tout en vrac, contenance 1. */
  private toUnit(packed: number, loose: number, upp: number | null) {
    const size = upp && upp > 0 ? upp : 1;
    const total = packed * size + loose;
    return { packed: 0, loose: Math.round(total * 100) / 100, unitsPerPack: 1 };
  }

  /** total reparti en packs entiers de `size` + reste en vrac. */
  private toPacks(packed: number, loose: number, upp: number | null, size: number) {
    const oldSize = upp && upp > 0 ? upp : 1;
    const total = packed * oldSize + loose;
    const packs = Math.floor(total / size + 1e-9);
    const rest = Math.max(0, total - packs * size);
    return { packed: packs, loose: Math.round(rest * 100) / 100, unitsPerPack: size };
  }
}
