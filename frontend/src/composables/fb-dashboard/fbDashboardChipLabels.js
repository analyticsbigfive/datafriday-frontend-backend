// Préfixe de dimension des puces de filtre (clé de filtre -> clé i18n).
export const CHIP_PREFIX_KEYS = {
  eventCategoryIds: 'fbdChipEventCategory',
  eventTypeIds: 'fbdChipEventType',
  eventSubcategoryIds: 'fbdChipEventSubcategory',
  spaceIds: 'fbdChipSpace',
  spaceTypes: 'fbdChipSpaceType',
  articleTypes: 'fbdChipArticleType',
  articleCategories: 'fbdChipArticleCategory',
  brandIds: 'fbdChipBrand',
  industrialIds: 'fbdChipIndustrial',
  supplierIds: 'fbdChipSupplier',
}

/** Texte complet d'une puce : « Espace : Tribune Nord ». */
export function chipText(t, key, label) {
  const prefixKey = CHIP_PREFIX_KEYS[key]
  return prefixKey ? `${t(prefixKey)} ${label}` : String(label)
}
