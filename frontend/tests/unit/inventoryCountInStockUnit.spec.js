import { buildConsolidatedInventory, buildStorageInventory } from '@/utils/inventoryUtils'
import { isUnitMode } from '@/utils/inventoryUnitMode'

// Article « Biere » = lui-meme un Market Price (Step 0), menu item avec facteur paquet saisi.
const menuItem = { id: 'mp1', name: 'Biere', inventoryNumberOfUnits: 24, inventoryPackagingType: 'Carton', components: [] }
const baseMp = { id: 'mp1', itemName: 'Biere', unit: 'L', inventoryPackaging: 'Fut', packedUnits: 30 }

describe('buildConsolidatedInventory, compter en unite reelle', () => {
  it('Market Price coche : q = 1, pas de conditionnement, override menu item neutralise', () => {
    const inv = buildConsolidatedInventory([menuItem], [menuItem], [{ ...baseMp, countInStockUnit: true }], true, [])
    const row = inv.find((r) => r.name === 'Biere')
    expect(row.inventoryQuantityPackaged).toBe(1)
    expect(row.inventoryPackaging).toBeNull()
    expect(row.unit).toBe('L')
  })

  it('la ligne cochee prime sur une autre ligne du meme nom', () => {
    const other = { ...baseMp, id: 'mp2' }
    const inv = buildConsolidatedInventory([{ ...menuItem, id: 'x' }], [{ ...menuItem, id: 'x' }], [other, { ...baseMp, countInStockUnit: true }], true, [])
    const row = inv.find((r) => r.name === 'Biere')
    expect(row.inventoryQuantityPackaged).toBe(1)
    expect(row.inventoryPackaging).toBeNull()
  })

  it('non coche : comportement inchange (override menu item)', () => {
    const inv = buildConsolidatedInventory([menuItem], [menuItem], [baseMp], true, [])
    const row = inv.find((r) => r.name === 'Biere')
    expect(row.inventoryQuantityPackaged).toBe(24)
    expect(row.inventoryPackaging).toBe('Carton')
  })
})

describe('non-regression : article sans drapeau', () => {
  it('sans flag (q=1, sans conditionnement) : countInStockUnit false', () => {
    const mi = { id: 'mp9', name: 'Sel', components: [] }
    const mp = { id: 'mp9', itemName: 'Sel', unit: 'kg' }
    const inv = buildConsolidatedInventory([mi], [mi], [mp], true, [])
    const row = inv.find((r) => r.name === 'Sel')
    expect(row.countInStockUnit).toBe(false)
  })

  it('buildStorageInventory propage countInStockUnit dans l entree', () => {
    const mi = { id: 'mp1', name: 'Biere', components: [] }
    const mp = { ...baseMp, countInStockUnit: true }
    const fb = { id: 'fb1', name: 'Bar', availableMenuItems: [mi] }
    const out = buildStorageInventory([], [fb], [mi], [], [], [mp], [])
    const list = Array.isArray(out) ? out : Array.from(out?.values?.() ?? [])
    const entry = list.find((e) => e.name === 'Biere')
    expect(entry).toBeTruthy()
    expect(entry.countInStockUnit).toBe(true)
  })
})

describe('isUnitMode', () => {
  const unitItem = { countInStockUnit: true, inventoryQuantityPackaged: 1, inventoryPackaging: null }
  it('vrai si coche, q=1, sans conditionnement, sans comptage emballe', () => {
    expect(isUnitMode(unitItem, 0)).toBe(true)
    expect(isUnitMode(unitItem, undefined)).toBe(true)
  })
  it('faux sans drapeau, avec conditionnement ou q different de 1', () => {
    expect(isUnitMode({ ...unitItem, countInStockUnit: false }, 0)).toBe(false)
    expect(isUnitMode({ ...unitItem, inventoryPackaging: 'Fut' }, 0)).toBe(false)
    expect(isUnitMode({ ...unitItem, inventoryQuantityPackaged: 30 }, 0)).toBe(false)
  })
  it('faux si un comptage emballe historique existe', () => {
    expect(isUnitMode(unitItem, 3)).toBe(false)
  })
})
