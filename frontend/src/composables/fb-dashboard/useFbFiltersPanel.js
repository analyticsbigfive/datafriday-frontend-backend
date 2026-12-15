import { ref } from 'vue'

const STORAGE_KEY = 'fbd.filtersPanelOpen'

function readInitial() {
  try {
    const v = window.localStorage.getItem(STORAGE_KEY)
    return v === null ? true : v === '1'
  } catch {
    return true
  }
}

/** Ouverture du panneau de filtres du Dashboard F&B, mémorisée par navigateur (best effort). */
export function useFbFiltersPanel() {
  const filtersOpen = ref(readInitial())
  function toggleFilters() {
    filtersOpen.value = !filtersOpen.value
    try {
      window.localStorage.setItem(STORAGE_KEY, filtersOpen.value ? '1' : '0')
    } catch {
      // stockage indisponible : l'état reste valable pour la session
    }
  }
  return { filtersOpen, toggleFilters }
}
