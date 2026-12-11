// Données factices du Dashboard F&B (même forme que GET /analytics/fb/dashboard).
// Filtre seulement spaceIds et spaceTypes : suffisant pour développer l'interface.

const SPACES = [
  { id: 's1', name: 'Tribune Nord', type: 'STADIUM' },
  { id: 's2', name: 'Tribune Sud', type: 'STADIUM' },
  { id: 's3', name: 'Salle Pleyel', type: 'ARENA' },
  { id: 's4', name: 'Parvis', type: 'OUTDOOR' },
]
const MONTHS = ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06']

const dist = (labels) => labels.map((label, i) => ({ key: label.toLowerCase(), label, value: (labels.length - i) * 1000 }))
const csv = (v) => (Array.isArray(v) ? v : v ? String(v).split(',').filter(Boolean) : [])

export async function getFbDashboardMock(params = {}) {
  const ids = csv(params.spaceIds)
  const types = csv(params.spaceTypes)
  const spaces = SPACES.filter((s) => (!ids.length || ids.includes(s.id)) && (!types.length || types.includes(s.type)))
  const monthly = []
  spaces.forEach((s, si) => MONTHS.forEach((month, mi) => monthly.push({
    month, spaceId: s.id, revenue: 8000 + si * 2500 + mi * 900, costMaterial: 2500 + si * 600, costHr: 1800 + mi * 100,
  })))
  const sum = (k) => monthly.reduce((a, r) => a + r[k], 0)
  const totalRevenue = sum('revenue')
  const costMaterial = sum('costMaterial')
  const costHr = sum('costHr')
  const totalCost = costMaterial + costHr
  return {
    period: { from: params.dateFrom || '2026-01-01', to: params.dateTo || '2026-06-30' },
    kpis: {
      totalRevenue, netRevenue: totalRevenue - totalCost, totalCost, costMaterial, costHr,
      marginPct: totalRevenue ? ((totalRevenue - totalCost) / totalRevenue) * 100 : null, ticketing: 12000,
    },
    spaces,
    monthly,
    distributions: {
      articleType: dist(['Boisson', 'Nourriture', 'Snack']),
      articleCategory: dist(['Bières', 'Softs', 'Burgers', 'Frites']),
      industrial: dist(['Heineken', 'Coca-Cola', 'Danone']),
      brand: dist(['Heineken', 'Coca-Cola', 'Evian']),
      supplierCost: dist(['Metro', 'Transgourmet']),
    },
    facets: {
      eventCategories: [{ id: 'c1', label: 'Football', count: 24 }, { id: 'c2', label: 'Concert', count: 9 }, { id: 'c3', label: 'Rugby', count: 6 }],
      eventTypes: [{ id: 't1', label: 'Championnat', count: 20 }, { id: 't2', label: 'Coupe', count: 7 }, { id: 't3', label: 'Amical', count: 3 }],
      eventSubcategories: [{ id: 'u1', label: 'Ligue 1', count: 18 }, { id: 'u2', label: 'Top 14', count: 6 }, { id: 'u3', label: 'Pop', count: 5 }],
      spaceTypes: [{ id: 'STADIUM', label: 'Stade', count: 2 }, { id: 'ARENA', label: 'Arena', count: 1 }, { id: 'OUTDOOR', label: 'Extérieur', count: 1 }],
    },
    meta: { spacesWithoutCost: 1, generatedAt: new Date().toISOString() },
  }
}
