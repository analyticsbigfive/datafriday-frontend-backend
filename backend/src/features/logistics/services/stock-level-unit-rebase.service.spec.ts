import { StockLevelUnitRebaseService } from './stock-level-unit-rebase.service';

describe('StockLevelUnitRebaseService', () => {
  const make = (levels: any[], otherChecked = 0) => {
    const tx = {
      marketPrice: { count: jest.fn().mockResolvedValue(otherChecked) },
      stockLevel: { findMany: jest.fn().mockResolvedValue(levels), update: jest.fn().mockResolvedValue({}) },
    };
    return { tx, service: new StockLevelUnitRebaseService({} as any) };
  };
  const mp = { id: 'mp1', tenantId: 't1', itemName: 'Biere', packedUnits: 30, inventoryPackaging: 'Fut' };

  it('passage a vrai : total = packs x contenance + vrac, tout en vrac, contenance 1', async () => {
    const { tx, service } = make([{ id: 'l1', packedUnits: 2, looseUnits: 5, unitsPerPack: 30 }]);
    const n = await service.rebaseForFlagChange(tx as any, { ...mp, countInStockUnit: true });
    expect(n).toBe(1);
    expect(tx.stockLevel.update).toHaveBeenCalledWith({
      where: { id: 'l1' },
      data: { packedUnits: 0, looseUnits: 65, unitsPerPack: 1 },
    });
  });

  it('passage a faux : packs entiers du colis et reste en vrac', async () => {
    const { tx, service } = make([{ id: 'l1', packedUnits: 0, looseUnits: 65, unitsPerPack: 1 }]);
    await service.rebaseForFlagChange(tx as any, { ...mp, countInStockUnit: false });
    expect(tx.stockLevel.update).toHaveBeenCalledWith({
      where: { id: 'l1' },
      data: { packedUnits: 2, looseUnits: 5, unitsPerPack: 30 },
    });
  });

  it('passage a faux sans contenance connue : rien n est modifie', async () => {
    const { tx, service } = make([{ id: 'l1', packedUnits: 0, looseUnits: 65, unitsPerPack: 1 }]);
    const n = await service.rebaseForFlagChange(tx as any, { id: 'mp1', tenantId: 't1', itemName: 'Biere', countInStockUnit: false });
    expect(n).toBe(0);
    expect(tx.stockLevel.update).not.toHaveBeenCalled();
  });

  it('une ligne homonyme restee cochee : unite effective inchangee, aucun rebasage', async () => {
    const { tx, service } = make([{ id: 'l1', packedUnits: 2, looseUnits: 0, unitsPerPack: 30 }], 1);
    expect(await service.rebaseForFlagChange(tx as any, { ...mp, countInStockUnit: false })).toBe(0);
    expect(tx.stockLevel.findMany).not.toHaveBeenCalled();
  });

  it('contenance de niveau absente : traitee comme 1', async () => {
    const { tx, service } = make([{ id: 'l1', packedUnits: 3, looseUnits: 0, unitsPerPack: null }]);
    await service.rebaseForFlagChange(tx as any, { ...mp, countInStockUnit: true });
    expect(tx.stockLevel.update).toHaveBeenCalledWith({ where: { id: 'l1' }, data: { packedUnits: 0, looseUnits: 3, unitsPerPack: 1 } });
  });
});
