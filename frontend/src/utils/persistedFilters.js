// Mémorisation de filtres de liste dans localStorage (survit au remount : éviction du
// keep-alive, passage par une page non keep-alive comme la fiche d'un composant).
// Stockage indisponible ou JSON corrompu : ignoré, la liste démarre sans filtre.

/** @returns {Object} l'objet mémorisé, ou {} */
export function loadPersistedFilters(storageKey) {
  try {
    const raw = localStorage.getItem(storageKey)
    const parsed = raw ? JSON.parse(raw) : null
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

export function savePersistedFilters(storageKey, filters) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(filters))
  } catch { /* stockage indisponible : on ignore */ }
}

/** Valeur chaîne mémorisée, ou `fallback` si absente / d'un autre type. */
export function pickString(saved, key, fallback) {
  return typeof saved?.[key] === 'string' ? saved[key] : fallback
}

/** Tableau de chaînes mémorisé, ou [] */
export function pickStringList(saved, key) {
  return Array.isArray(saved?.[key]) ? saved[key].map(String) : []
}
