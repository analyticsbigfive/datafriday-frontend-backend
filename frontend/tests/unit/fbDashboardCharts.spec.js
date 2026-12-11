import {
  assignFbSpaceColors,
  fbSpaceColor,
  resetFbSpaceColors,
  FB_SPACE_PALETTE,
} from '@/composables/fb-dashboard/charts/useFbSpaceColors'
import {
  buildMonthlySeries,
  cumulate,
  marginRate,
  netOf,
  reportForKpi,
  kpiForReport,
} from '@/composables/fb-dashboard/charts/useFbMonthlySeries'
import { makeValueFormatter } from '@/composables/fb-dashboard/charts/useFbChartFormat'
import { buildDonutRows } from '@/composables/fb-dashboard/charts/useFbDonutRows'

describe('useFbSpaceColors', () => {
  beforeEach(() => resetFbSpaceColors())

  it('attribue une couleur stable, distincte, indépendante de l\'ordre d\'appel', () => {
    assignFbSpaceColors(['b', 'a', 'c'])
    const a = fbSpaceColor('a')
    expect(new Set([fbSpaceColor('a'), fbSpaceColor('b'), fbSpaceColor('c')]).size).toBe(3)
    assignFbSpaceColors(['c', 'a', 'd'])
    expect(fbSpaceColor('a')).toBe(a)
    expect(FB_SPACE_PALETTE).toContain(fbSpaceColor('d'))
  })

  it('boucle au delà de la palette et grise un id inconnu', () => {
    assignFbSpaceColors(Array.from({ length: FB_SPACE_PALETTE.length + 2 }, (_, i) => `s${i}`))
    expect(FB_SPACE_PALETTE).toContain(fbSpaceColor(`s${FB_SPACE_PALETTE.length + 1}`))
    expect(fbSpaceColor('inconnu')).toBe('#9E9E9E')
  })
})

describe('useFbMonthlySeries', () => {
  const spaces = [{ id: 1, name: 'A' }, { id: 2, name: 'B' }]
  const monthly = [
    { month: '2026-01', spaceId: 1, revenue: 100, costMaterial: 30, costHr: 20 },
    { month: '2026-02', spaceId: 1, revenue: 200, costMaterial: null, costHr: null },
    { month: '2026-01', spaceId: 2, revenue: 50, costMaterial: 10, costHr: null },
  ]

  it('net = CA - matière - RH, null sans aucun coût', () => {
    expect(netOf(100, 30, 20)).toBe(50)
    expect(netOf(100, 30, null)).toBe(70)
    expect(netOf(100, null, null)).toBeNull()
    expect(netOf(null, 5, 5)).toBeNull()
  })

  it('marge en % du CA', () => {
    expect(marginRate(100, 30, 20)).toBe(50)
    expect(marginRate(0, 1, 1)).toBeNull()
    expect(marginRate(100, null, null)).toBeNull()
  })

  it('cumul : null conservé avant la première valeur, ensuite report', () => {
    expect(cumulate([null, 5, null, 3])).toEqual([null, 5, 5, 8])
  })

  it('rapport CA : un dataset par espace, cumul possible', () => {
    const s = buildMonthlySeries({ monthly, spaces, report: 'revenue' })
    expect(s.months).toEqual(['2026-01', '2026-02'])
    expect(s.datasets.find((d) => d.spaceId === 1).data).toEqual([100, 200])
    expect(s.datasets.find((d) => d.spaceId === 2).data).toEqual([50, null])
    const c = buildMonthlySeries({ monthly, spaces, report: 'revenue', cumulative: true })
    expect(c.datasets.find((d) => d.spaceId === 1).data).toEqual([100, 300])
    expect(c.datasets.find((d) => d.spaceId === 2).data).toEqual([50, 50])
  })

  it('rapport net : null quand aucun coût', () => {
    const s = buildMonthlySeries({ monthly, spaces, report: 'net' })
    expect(s.datasets.find((d) => d.spaceId === 1).data).toEqual([50, null])
    expect(s.datasets.find((d) => d.spaceId === 2).data).toEqual([40, null])
  })

  it('rapport coût : RH + Matière sommés tous espaces, empilés', () => {
    const s = buildMonthlySeries({ monthly, spaces, report: 'cost' })
    expect(s.stacked).toBe(true)
    expect(s.datasets.find((d) => d.key === 'hr').data).toEqual([20, null])
    expect(s.datasets.find((d) => d.key === 'material').data).toEqual([40, null])
  })

  it('rapport marge : pourcentage, non empilé, cumul = net cumulé / CA cumulé', () => {
    const s = buildMonthlySeries({ monthly, spaces, report: 'margin' })
    expect(s.unit).toBe('percent')
    expect(s.stacked).toBe(false)
    expect(s.datasets.find((d) => d.spaceId === 1).data).toEqual([50, null])
    const c = buildMonthlySeries({ monthly, spaces, report: 'margin', cumulative: true })
    expect(c.datasets.find((d) => d.spaceId === 1).data).toEqual([50, 50])
  })

  it('vide : hasData faux', () => {
    expect(buildMonthlySeries({ monthly: [], spaces, report: 'revenue' }).hasData).toBe(false)
    expect(reportForKpi('netRevenue')).toBe('net')
    expect(reportForKpi('marginPct')).toBe('margin')
    expect(reportForKpi('x')).toBe('revenue')
  })
})

describe('useFbDonutRows', () => {
  it('trie, filtre les valeurs nulles, calcule part et total', () => {
    const { rows, total } = buildDonutRows([
      { key: 'a', label: 'A', value: 25 },
      { key: 'b', label: 'B', value: 75 },
      { key: 'c', label: 'C', value: 0 },
    ])
    expect(total).toBe(100)
    expect(rows.map((r) => r.key)).toEqual(['b', 'a'])
    expect(rows[0].share).toBe(75)
    expect(buildDonutRows(undefined).rows).toEqual([])
  })
})

describe('coûts non renseignés (null)', () => {
  const spaces = [{ id: 1, name: 'A' }]
  const monthly = [
    { month: '2026-01', spaceId: 1, revenue: 100, costMaterial: null, costHr: null },
    { month: '2026-02', spaceId: 1, revenue: 100, costMaterial: 40, costHr: null },
    { month: '2026-03', spaceId: 1, revenue: 100, costMaterial: null, costHr: null },
  ]

  it('coût : mois sans coût reste null, cumul reporté sans NaN', () => {
    const s = buildMonthlySeries({ monthly, spaces, report: 'cost' })
    expect(s.datasets.find((d) => d.key === 'material').data).toEqual([null, 40, null])
    const c = buildMonthlySeries({ monthly, spaces, report: 'cost', cumulative: true })
    expect(c.datasets.find((d) => d.key === 'material').data).toEqual([null, 40, 40])
  })

  it('coût entièrement null : hasData faux, net et marge null', () => {
    const none = monthly.map((r) => ({ ...r, costMaterial: null }))
    expect(buildMonthlySeries({ monthly: none, spaces, report: 'cost' }).hasData).toBe(false)
    expect(buildMonthlySeries({ monthly: none, spaces, report: 'net' }).hasData).toBe(false)
    expect(buildMonthlySeries({ monthly: none, spaces, report: 'margin', cumulative: true }).hasData).toBe(false)
  })

  it('marge cumulée ignore les mois sans coût', () => {
    const c = buildMonthlySeries({ monthly, spaces, report: 'margin', cumulative: true })
    expect(c.datasets[0].data).toEqual([null, 60, 60])
  })

  it('formateur : null, NaN et Infinity donnent le texte n.d.', () => {
    const f = makeValueFormatter('currency', 'n.d.')
    expect(f(null)).toBe('n.d.')
    expect(f(NaN)).toBe('n.d.')
    expect(f(Infinity)).toBe('n.d.')
    expect(f(5)).not.toBe('n.d.')
  })
})

describe('kpiForReport', () => {
  it('est la réciproque de reportForKpi (le KPI marqué suit le menu du chart)', () => {
    for (const r of ['revenue', 'net', 'cost', 'margin']) {
      expect(reportForKpi(kpiForReport(r))).toBe(r)
    }
    expect(kpiForReport('inconnu')).toBe('totalRevenue')
  })
})
