// Mémorise les éléments déjà reçus (espaces, types d'espace) : la réponse du dashboard ne liste
// que ceux du périmètre filtré, or un menu multi-sélection doit continuer à proposer les autres.
import { computed, shallowReactive, watch } from 'vue'

/**
 * @param {import('vue').Ref<Array>} listRef éléments de la dernière réponse
 * @param {(item: Object) => string} idOf identifiant stable
 * @returns {import('vue').ComputedRef<Array>} union des éléments vus, ordre de première apparition
 */
export function useFbKnownItems(listRef, idOf) {
  const known = shallowReactive(new Map())
  watch(listRef, (list) => {
    for (const it of list || []) known.set(idOf(it), it)
  }, { immediate: true })
  return computed(() => [...known.values()])
}
