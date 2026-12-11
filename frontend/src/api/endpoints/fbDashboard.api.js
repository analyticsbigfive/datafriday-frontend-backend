// src/api/endpoints/fbDashboard.api.js
// Endpoint du Dashboard F&B : GET /analytics/fb/dashboard.
// Les listes de query partent en CSV ; les clés vides sont omises (absence = pas de filtre).
// Mock local activable par VUE_APP_FB_DASHBOARD_MOCK=true (développement sans backend).

import { api } from '../client'
import { getFbDashboardMock } from '@/components/fb-dashboard/mock/fbDashboardMock'

export const FB_DASHBOARD_USE_MOCK = process.env.VUE_APP_FB_DASHBOARD_MOCK === 'true'

function compactParams(params) {
  const out = {}
  for (const [k, v] of Object.entries(params || {})) {
    const value = Array.isArray(v) ? v.join(',') : v
    if (value == null || value === '') continue
    out[k] = value
  }
  return out
}

/**
 * @param {Object} params dateFrom, dateTo, eventCategoryIds, eventTypeIds, eventSubcategoryIds,
 *   spaceIds, spaceTypes, articleTypes, articleCategories, brandIds, industrialIds, supplierIds
 * @param {{signal?: AbortSignal}} [options]
 */
export async function getFbDashboard(params, options = {}) {
  if (FB_DASHBOARD_USE_MOCK) return getFbDashboardMock(params)
  return api.get('/analytics/fb/dashboard', { params: compactParams(params), signal: options.signal })
}
