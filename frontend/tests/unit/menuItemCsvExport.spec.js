import { buildMenuItemCsvRows, menuItemRecipeLines, MENU_ITEM_CSV_HEADERS } from '@/utils/menuItemCsvExport'

const ctx = { kitchenLabel: () => 'Local', seasonName: (id) => ({ s1: 'Hiver', s2: 'Été' }[id] || '') }

const raw = {
  id: 'mi1', name: 'Burger', productType: { name: 'Food' }, productCategory: { name: 'Burgers' },
  brand: { name: 'B' }, displayName: { name: 'D' }, seasonIds: ['s1', 's2'],
  readyForSale: 'Yes', comboItem: 'No', numberOfPiecesRecipe: 2, storageType: ['Cold', 'Dry'], diet: ['Vegan'],
  allergens: ['Gluten', 'Lait'], inventoryPackagingType: 'Box', inventoryNumberOfUnits: 12, inventoryUnit: 'Pc',
  description: 'desc',
  ingredients: [{ ingredientId: 'i1', numberOfUnits: 2, unitCost: 1, totalCost: 2,
    ingredient: { id: 'i1', name: 'Steak', recipeUnit: 'kg', supplier: 'Alazard' } }],
  components: [{ componentId: 'c1', numberOfUnits: 1, unitCost: 3, totalCost: 3, component: { id: 'c1', name: 'Sauce', unit: 'L' } }],
  packagings: [{ packagingId: 'p1', numberOfUnits: 1, unitCost: 0.1, totalCost: 0.1,
    packaging: { id: 'p1', name: 'Boîte', recipeUnit: 'Pc', marketPrice: { supplier: 'Pack&Co' } } }],
  comboChildren: [{ childId: 'mi2', quantity: 1, cost: 4, child: { id: 'mi2', name: 'Frites' } }],
}
const row = { _raw: raw, price: 12, priceHt: 10.9, vatRate: 10, spaceNames: ['Stade', 'Arena'] }

describe('menuItemCsvExport', () => {
  it('toutes les lignes ont autant de colonnes que l en-tête', () => {
    const rows = buildMenuItemCsvRows([row, { _raw: { id: 'x', name: 'Vide' } }], ctx)
    for (const r of rows) expect(r).toHaveLength(MENU_ITEM_CSV_HEADERS.length)
  })

  it('porte les ID, l unité et le fournisseur de chaque ligne de recette', () => {
    const rows = buildMenuItemCsvRows([row], ctx)
    const h = rows[0]
    const col = (r, name) => r[h.indexOf(name)]
    expect(rows).toHaveLength(5)
    const [ing, comp, pack, combo] = rows.slice(1)
    expect([col(ing, 'Line Type'), col(ing, 'Line Item ID'), col(ing, 'Line Unit'), col(ing, 'Line Supplier')])
      .toEqual(['Ingredient', 'i1', 'kg', 'Alazard'])
    expect([col(comp, 'Line Item ID'), col(comp, 'Line Unit'), col(comp, 'Line Supplier')]).toEqual(['c1', 'L', ''])
    expect([col(pack, 'Line Item ID'), col(pack, 'Line Unit'), col(pack, 'Line Supplier')]).toEqual(['p1', 'Pc', 'Pack&Co'])
    expect([col(combo, 'Line Type'), col(combo, 'Line Item ID'), col(combo, 'Line Item Name')]).toEqual(['Menu Item', 'mi2', 'Frites'])
  })

  it('écrit les colonnes article : ID, saisons, allergènes, conditionnement', () => {
    const [h, first] = buildMenuItemCsvRows([row], ctx)
    const col = (name) => first[h.indexOf(name)]
    expect(col('Menu Item ID')).toBe('mi1')
    expect(col('Season')).toBe('Hiver; Été')
    expect(col('Allergens')).toBe('Gluten; Lait')
    expect(col('Space')).toBe('Stade; Arena')
    expect([col('Packaging Type'), col('Number of units'), col('Inventory Unit')]).toEqual(['Box', '12', 'Pc'])
  })

  it('garde une ligne pour un article sans recette', () => {
    expect(buildMenuItemCsvRows([{ _raw: { id: 'x', name: 'Vide' } }], ctx)).toHaveLength(2)
    expect(menuItemRecipeLines({})).toEqual([])
  })
})
