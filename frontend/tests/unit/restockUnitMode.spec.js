import { computePackagingForQuantity } from '@/utils/stockPlanning'
import { isUnitModeReference, anyUnitModeReference } from '@/utils/restockUnitMode'

describe('restockUnitMode', () => {
  it('detecte le drapeau a plat ou via le Market Price imbrique', () => {
    expect(isUnitModeReference({ countInStockUnit: true })).toBe(true)
    expect(isUnitModeReference({ marketPrice: { countInStockUnit: true } })).toBe(true)
    expect(isUnitModeReference({ marketPrice: {} })).toBe(false)
    expect(isUnitModeReference(null)).toBe(false)
    expect(anyUnitModeReference([{}, { countInStockUnit: true }])).toBe(true)
  })

  const mp = { id: 'mp1', itemName: 'Biere', unit: 'L', inventoryPackaging: 'Fut', packedUnits: 30 }
  const item = { itemId: 'mp1', itemName: 'Biere', unit: 'L' }

  it('sans drapeau : conditionnement en futs inchange', () => {
    const p = computePackagingForQuantity(item, 300, [], [], [], [mp])
    expect(p).toBeTruthy()
    expect(p.packedCount).toBe(10)
    expect(p.packagingUnitNumber).toBe(30)
  })

  it('avec drapeau : pas de colis, la quantite reste en unite reelle', () => {
    expect(computePackagingForQuantity(item, 300, [], [], [], [{ ...mp, countInStockUnit: true }])).toBeNull()
  })

  it('ingredient avec Market Price imbrique coche : pas de colis', () => {
    const ing = { id: 'i1', name: 'Biere', unit: 'L', marketPrice: { ...mp, countInStockUnit: true } }
    expect(computePackagingForQuantity({ itemId: 'i1', itemName: 'Biere', unit: 'L' }, 300, [ing], [], [], [])).toBeNull()
  })
})
