// Libellés des valeurs de filtre du Dashboard F&B (pour les puces). Mémorise les libellés
// déjà vus : une valeur filtrée peut disparaître des facettes de la réponse suivante.
import { shallowReactive, watch } from 'vue'

const FACET_SOURCE = {
  eventCategoryIds: 'eventCategories',
  eventTypeIds: 'eventTypes',
  eventSubcategoryIds: 'eventSubcategories',
  spaceTypes: 'spaceTypes',
}
const DISTRIBUTION_SOURCE = {
  articleTypes: 'articleType',
  articleCategories: 'articleCategory',
  brandIds: 'brand',
  industrialIds: 'industrial',
  supplierIds: 'supplierCost',
}

export function useFbFilterLabels(dataRef) {
  // Réactif : après un rechargement de page, les puces (déjà affichées avec l'id) se corrigent à l'arrivée des données.
  const seen = shallowReactive(new Map())
  const remember = (key, id, label) => { if (id != null && label) seen.set(`${key}:${id}`, label) }

  watch(dataRef, (d) => {
    if (!d) return
    for (const [key, src] of Object.entries(FACET_SOURCE)) {
      for (const f of d.facets?.[src] || []) remember(key, f.id, f.label)
    }
    for (const [key, src] of Object.entries(DISTRIBUTION_SOURCE)) {
      for (const x of d.distributions?.[src] || []) remember(key, x.key, x.label)
    }
    for (const s of d.spaces || []) remember('spaceIds', s.id, s.name)
  }, { immediate: true })

  return (key, value) => seen.get(`${key}:${value}`) ?? String(value)
}
