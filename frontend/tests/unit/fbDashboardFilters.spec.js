/**
 * Filtres du Dashboard F&B : cross-filtering (toggle), mapping donut, reset, URL et paramètres d'API.
 */
import { nextTick, ref } from 'vue'
import { useFbFilterLabels } from '@/composables/fb-dashboard/useFbFilterLabels'
import { useFbKnownItems } from '@/composables/fb-dashboard/useFbKnownItems'
import { chipText, CHIP_PREFIX_KEYS } from '@/composables/fb-dashboard/fbDashboardChipLabels'
import { useFbDashboardFilters } from '@/composables/fb-dashboard/useFbDashboardFilters'
import {
  emptyFilters, fromUrlQuery, LIST_KEYS, toApiParams, toUrlQuery,
} from '@/composables/fb-dashboard/fbDashboardFilterModel'

describe('useFbDashboardFilters', () => {
  it('ajoute puis retire une valeur au second clic', () => {
    const f = useFbDashboardFilters()
    f.toggleSpace('s1')
    f.toggleSpace('s2')
    expect(f.filters.spaceIds).toEqual(['s1', 's2'])
    f.toggleSpace('s1')
    expect(f.filters.spaceIds).toEqual(['s2'])
  })

  it('route un clic de donut vers la bonne clé de filtre', () => {
    const f = useFbDashboardFilters()
    f.toggleDonut({ dimension: 'supplierCost', key: 'metro' })
    f.toggleDonut({ dimension: 'industrial', key: 'ind1' })
    f.toggleDonut({ dimension: 'inconnue', key: 'x' })
    expect(f.filters.supplierIds).toEqual(['metro'])
    expect(f.filters.industrialIds).toEqual(['ind1'])
    expect(f.activeCount.value).toBe(2)
  })

  it('reset remet les valeurs par défaut', () => {
    const f = useFbDashboardFilters()
    f.toggle('brandIds', 'b1')
    f.setPeriod('all')
    f.reset()
    expect(f.filters).toEqual(emptyFilters())
    expect(f.activeCount.value).toBe(0)
  })

  it('met les listes en paramètres d\'API et omet les listes vides', () => {
    const f = emptyFilters()
    f.eventTypeIds = ['t1', 't2']
    const p = toApiParams(f, new Date(2026, 5, 15))
    expect(p.eventTypeIds).toEqual(['t1', 't2'])
    expect(p.spaceIds).toBeUndefined()
    expect(p.dateFrom).toBe('2026-01-01')
    expect(p.dateTo).toBe('2026-06-15')
  })

  it('période "all" : aucune borne', () => {
    const f = emptyFilters()
    f.preset = 'all'
    expect(toApiParams(f)).toEqual({ dateFrom: '', dateTo: '' })
  })

  it('aller-retour URL : seulement ce qui diffère du défaut', () => {
    expect(toUrlQuery(emptyFilters())).toEqual({})
    const f = emptyFilters()
    f.preset = 'custom'
    f.dateFrom = '2026-02-01'
    f.dateTo = '2026-03-01'
    f.spaceTypes = ['STADIUM', 'ARENA']
    const back = fromUrlQuery(toUrlQuery(f))
    expect(back).toEqual(f)
  })
})

describe('useFbFilterLabels', () => {
  it('est réactif : un libellé arrivé après coup est lu par un computed déjà évalué', async () => {
    const { computed } = require('vue')
    const data = ref(null)
    const labelOf = useFbFilterLabels(data)
    const label = computed(() => labelOf('eventCategoryIds', 'c1'))
    expect(label.value).toBe('c1')
    data.value = { facets: { eventCategories: [{ id: 'c1', label: 'Football' }] } }
    await nextTick()
    expect(label.value).toBe('Football')
  })
})

describe('useFbKnownItems', () => {
  it('garde les éléments déjà vus quand la réponse suivante est filtrée', async () => {
    const list = ref([{ id: 'a' }, { id: 'b' }])
    const known = useFbKnownItems(list, (x) => x.id)
    expect(known.value.map((x) => x.id)).toEqual(['a', 'b'])
    list.value = [{ id: 'b' }]
    await nextTick()
    expect(known.value.map((x) => x.id)).toEqual(['a', 'b'])
  })
})

describe('chipText', () => {
  const t = (k) => ({ fbdChipSpace: 'Espace :', fbdChipBrand: 'Marque :' }[k])
  it('préfixe le libellé par la dimension', () => {
    expect(chipText(t, 'spaceIds', 'Tribune Nord')).toBe('Espace : Tribune Nord')
    expect(chipText(t, 'brandIds', 'Coca-Cola')).toBe('Marque : Coca-Cola')
  })
  it('couvre toutes les clés de filtre et garde le libellé sinon', () => {
    expect(Object.keys(CHIP_PREFIX_KEYS).sort()).toEqual([...LIST_KEYS].sort())
    expect(chipText(t, 'inconnue', 'X')).toBe('X')
  })
})

describe('légende après filtre d\'espace', () => {
  it('useFbKnownItems garde la liste complète et l\'ordre quand la réponse se réduit', async () => {
    const list = ref([{ id: 'a' }, { id: 'b' }, { id: 'c' }])
    const known = useFbKnownItems(list, (x) => x.id)
    list.value = [{ id: 'b' }]
    await nextTick()
    expect(known.value.map((x) => x.id)).toEqual(['a', 'b', 'c'])
  })
})
