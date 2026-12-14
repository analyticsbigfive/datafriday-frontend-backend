import { marketPricePackSize, packagingTypeOf, pickMarketPriceForName } from './market-price-pack-size';

describe('marketPricePackSize', () => {
  it('Coca-Cola reel : Carton/Carton, packedUnits=1, unitsPerPurchase=24 donne 24', () => {
    expect(
      marketPricePackSize({ inventoryPackaging: 'Carton', purchasePackaging: 'Carton', packedUnits: 1, unitsPerPurchase: 24 }),
    ).toBe(24);
  });

  it('packedUnits=30 prime sur unitsPerPurchase=20 meme type', () => {
    expect(
      marketPricePackSize({ inventoryPackaging: 'Box', purchasePackaging: 'Box', packedUnits: 30, unitsPerPurchase: 20 }),
    ).toBe(30);
  });

  it('types differents (Sachet/Box) sans packedUnits donne null', () => {
    expect(
      marketPricePackSize({ inventoryPackaging: 'Sachet', purchasePackaging: 'Box', packedUnits: null, unitsPerPurchase: 12 }),
    ).toBeNull();
  });

  it('packedUnits=1 sans unitsPerPurchase donne 1', () => {
    expect(marketPricePackSize({ packedUnits: 1 })).toBe(1);
  });

  it('tout vide ou 0 donne null', () => {
    expect(marketPricePackSize({})).toBeNull();
    expect(marketPricePackSize({ packedUnits: 0, unitsPerPurchase: 0 })).toBeNull();
    expect(marketPricePackSize(null)).toBeNull();
  });

  it('ignore la casse et les espaces des types', () => {
    expect(
      marketPricePackSize({ inventoryPackaging: ' Carton ', purchasePackaging: 'carton', packedUnits: 0, unitsPerPurchase: 6 }),
    ).toBe(6);
  });

  it('types vides ne comptent pas comme identiques', () => {
    expect(marketPricePackSize({ inventoryPackaging: '', purchasePackaging: '', packedUnits: null, unitsPerPurchase: 6 })).toBeNull();
  });
});

describe('countInStockUnit', () => {
  it('flag vrai : contenance 1 meme avec colis de 24', () => {
    expect(
      marketPricePackSize({ inventoryPackaging: 'Carton', purchasePackaging: 'Carton', packedUnits: 24, countInStockUnit: true }),
    ).toBe(1);
  });

  it('flag faux ou absent : comportement inchange', () => {
    expect(marketPricePackSize({ packedUnits: 24, countInStockUnit: false })).toBe(24);
    expect(marketPricePackSize({ packedUnits: 24 })).toBe(24);
  });

  it('packagingTypeOf : null si flag, sinon inventoryPackaging', () => {
    expect(packagingTypeOf({ inventoryPackaging: 'Fut', countInStockUnit: true })).toBeNull();
    expect(packagingTypeOf({ inventoryPackaging: 'Fut', countInStockUnit: false })).toBe('Fut');
    expect(packagingTypeOf({})).toBeNull();
    expect(packagingTypeOf(null)).toBeNull();
  });

  it('pickMarketPriceForName : cochee d abord, sinon premiere', () => {
    const a: { id: string; countInStockUnit?: boolean } = { id: 'a', countInStockUnit: false };
    const b: { id: string; countInStockUnit?: boolean } = { id: 'b', countInStockUnit: true };
    const c: { id: string; countInStockUnit?: boolean } = { id: 'c' };
    expect(pickMarketPriceForName([a, b])).toBe(b);
    expect(pickMarketPriceForName([c, a])).toBe(c);
    expect(pickMarketPriceForName([])).toBeNull();
    expect(pickMarketPriceForName(null)).toBeNull();
  });
});
