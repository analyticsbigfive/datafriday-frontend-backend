import { buildUnitModeNames, isUnitModeItem, effectiveUnitsPerPack } from '@/utils/countInStockUnit'
import { depositPrefill } from '@/utils/restockDepositSheet'
import { resolveMarketPrice } from '@/utils/storageManualItem'
import { bufferPacksText, unitsToPacks, packsToUnits, hasPackaging, bufferDisplayText } from '@/utils/bufferPackaging'
import { packedLabel, compactQtyLabel } from '@/composables/useLogisticUnitLabels'

const t = (k) => ({ logiNumberOf: 'Nombre de', logiLooseShort: 'vrac', logiPackagingOf: 'de' }[k] || k)
const fmt = (n) => String(n)

describe('mode compter en unité réelle', () => {
  const fut = { id: 'a', itemName: 'Bière', unit: 'L', inventoryPackaging: 'Fût', packedUnits: 30, countInStockUnit: false }
  const litre = { id: 'b', itemName: 'Bière', unit: 'L', inventoryPackaging: 'Fût', packedUnits: 30, countInStockUnit: true }

  it('la ligne cochée prime à nom égal', () => {
    expect(buildUnitModeNames([fut, litre]).has('biere')).toBe(true)
    expect(buildUnitModeNames([fut]).has('biere')).toBe(false)
  })

  it('isUnitModeItem : catalogue ou référentiel (1 sans type)', () => {
    const names = buildUnitModeNames([litre])
    expect(isUnitModeItem({ name: 'Bière', unitsPerPack: 30, packagingType: 'Fût' }, names)).toBe(true)
    expect(isUnitModeItem({ name: 'X', unitsPerPack: 1, packagingType: null })).toBe(true)
    expect(isUnitModeItem({ name: 'X', unitsPerPack: 30, packagingType: 'Fût' })).toBe(false)
  })

  it('effectiveUnitsPerPack : 1 en mode unité, sinon premier positif', () => {
    expect(effectiveUnitsPerPack(true, 30)).toBe(1)
    expect(effectiveUnitsPerPack(false, null, 30)).toBe(30)
    expect(effectiveUnitsPerPack(false, null)).toBeNull()
  })

  it('depositPrefill en mode unité ignore la taille de pack Logistic', () => {
    expect(depositPrefill({ quantity: 90, packs: 3 }, 30, 30, true)).toEqual({ packs: 90, unitsPerPack: 1 })
    expect(depositPrefill({ quantity: 90, packs: 3 }, 30, 30)).toEqual({ packs: 3, unitsPerPack: 30 })
  })

  it('resolveMarketPrice : la ligne cochée prime sur l id', () => {
    expect(resolveMarketPrice({ name: 'Bière', marketPriceId: 'a' }, [fut, litre]).id).toBe('b')
    expect(resolveMarketPrice({ name: 'Bière', marketPriceId: 'a' }, [fut]).id).toBe('a')
  })

  it('tampon : 1 unité par pack et texte sans conditionnement', () => {
    expect(unitsToPacks(300, litre)).toBe(300)
    expect(packsToUnits(300, litre)).toBe(300)
    expect(hasPackaging(litre)).toBe(false)
    expect(bufferPacksText(300, litre, t, 'fr')).toBe('300 L')
    expect(bufferDisplayText(300, litre, t, 'fr', '300 L')).toBe('300 L')
  })

  it('libellés Logistique : N L, jamais fût/colis', () => {
    const item = { unit: 'L', packagingType: 'Fût' }
    expect(packedLabel({ unit: 'L', packagingType: null }, 1, t, 'fr')).toBe('Nombre de L')
    expect(packedLabel({ ...item, countInStockUnit: true }, 1, t, 'fr')).toBe('Nombre de L')
    expect(compactQtyLabel(300, 0, { ...item, countInStockUnit: true }, 1, t, 'fr', fmt)).toBe('300 L')
  })
})
