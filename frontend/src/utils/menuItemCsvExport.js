// Export CSV des Menu Items : une ligne par ligne de recette (ingrédient, composant, packaging,
// Menu Item d'un combo). Chaque entité est identifiée par son ID ET son nom : l'import écrase
// d'abord par ID, puis retombe sur le nom (voir MenuItemCsvImportDrawer).

export const MENU_ITEM_CSV_HEADERS = [
  'Menu Item ID', 'Name', 'Type', 'Category', 'Brand', 'Display Name Ref', 'Season',
  'Ready for Sale', 'Kitchen Type', 'Combo Item', 'Number of Pieces (Recipe)',
  'Price TTC', 'Price HT', 'VAT %', 'Discount Type', 'Discount Value',
  'Storage Type', 'Diet', 'Allergens', 'Space',
  'Packaging Type', 'Number of units', 'Inventory Unit', 'Description',
  'Line Type', 'Line Item ID', 'Line Item Name', 'Line Quantity', 'Line Unit', 'Line Supplier',
  'Line Unit Cost', 'Line Total Cost',
]

const list = (v) => (Array.isArray(v) ? v : [])
const text = (v) => String(v ?? '')

/** Lignes de recette d'un article brut (API) : Ingredient, Component, Packaging, Menu Item. */
export function menuItemRecipeLines(raw) {
  const r = raw || {}
  return [
    ...list(r.ingredients).map((l) => ({
      type: 'Ingredient',
      id: l.ingredientId || l.ingredient?.id,
      name: l.ingredient?.name,
      qty: l.numberOfUnits,
      unit: l.ingredient?.recipeUnit || l.ingredient?.marketPrice?.recipeUnit,
      supplier: l.ingredient?.supplier || l.ingredient?.marketPrice?.supplier,
      unitCost: l.unitCost,
      totalCost: l.totalCost,
    })),
    ...list(r.components).map((l) => ({
      type: 'Component',
      id: l.componentId || l.component?.id,
      name: l.component?.name,
      qty: l.numberOfUnits,
      unit: l.component?.unit,
      supplier: '',
      unitCost: l.unitCost,
      totalCost: l.totalCost,
    })),
    ...list(r.packagings).map((l) => ({
      type: 'Packaging',
      id: l.packagingId || l.packaging?.id,
      name: l.packaging?.name,
      qty: l.numberOfUnits,
      unit: l.packaging?.recipeUnit || l.packaging?.marketPrice?.recipeUnit,
      supplier: l.packaging?.supplier || l.packaging?.marketPrice?.supplier,
      unitCost: l.unitCost,
      totalCost: l.totalCost,
    })),
    ...list(r.comboChildren).map((l) => ({
      type: 'Menu Item',
      id: l.childId || l.child?.id,
      name: l.child?.name,
      qty: l.quantity,
      unit: l.unit,
      supplier: '',
      unitCost: '',
      totalCost: l.cost,
    })),
  ]
}

/**
 * @param {Array} rows articles mappés (mapItemToRow : price, priceHt, vatRate, spaceNames, _raw)
 * @param {{ kitchenLabel: (raw:Object)=>string, seasonName: (id:string)=>string }} ctx
 * @returns {Array<Array<string>>} en-tête inclus
 */
export function buildMenuItemCsvRows(rows, { kitchenLabel, seasonName }) {
  const out = [MENU_ITEM_CSV_HEADERS]
  for (const item of rows || []) {
    const raw = item._raw || {}
    const lines = menuItemRecipeLines(raw)
    // Un article sans ligne de recette garde UNE ligne (sinon il disparaîtrait du fichier).
    if (!lines.length) lines.push({})

    const itemColumns = [
      text(raw.id || item.menuItemId || item.id),
      text(raw.name || item.name),
      // item.type/item.category valent "-" sans type/catégorie (placeholder d'affichage) :
      // jamais en repli ici, sinon le réimport cherche un type nommé "-" (BUG-110).
      text(raw.productType?.name),
      text(raw.productCategory?.name),
      text(raw.brand?.name),
      text(raw.displayName?.name),
      list(raw.seasonIds).map((id) => seasonName(id)).filter(Boolean).join('; '),
      text(raw.readyForSale),
      kitchenLabel(raw),
      text(raw.comboItem),
      text(raw.numberOfPiecesRecipe),
      text(item.price),
      text(item.priceHt),
      text(item.vatRate),
      text(raw.discountType),
      text(raw.discountValue),
      list(raw.storageType).join('; '),
      list(raw.diet).join('; '),
      list(raw.allergens).join('; '),
      list(item.spaceNames).join('; '),
      text(raw.inventoryPackagingType),
      text(raw.inventoryNumberOfUnits),
      text(raw.inventoryUnit),
      text(raw.description),
    ]
    for (const l of lines) {
      out.push([
        ...itemColumns,
        text(l.type), text(l.id), text(l.name), text(l.qty), text(l.unit), text(l.supplier),
        text(l.unitCost), text(l.totalCost),
      ])
    }
  }
  return out
}
