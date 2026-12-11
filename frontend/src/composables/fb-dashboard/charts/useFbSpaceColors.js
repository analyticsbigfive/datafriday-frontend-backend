/**
 * Couleur stable par espace pour le Dashboard F&B : un même espace garde la même couleur
 * dans tous les charts et légendes. Registre au niveau module : la première attribution est
 * triée par id (déterministe pour un même lot d'espaces), puis chaque nouvel id reçoit la
 * première couleur libre ; au-delà de la palette on boucle.
 */
import { computed, unref } from 'vue'
import { SHOP_COLORS } from '@/constants/analyseColors'

export const FB_SPACE_PALETTE = SHOP_COLORS.slice(0, 16)

const registry = new Map()

export function resetFbSpaceColors() {
  registry.clear()
}

export function assignFbSpaceColors(ids) {
  const fresh = [...new Set((ids || []).filter((id) => id != null))]
    .filter((id) => !registry.has(String(id)))
    .sort((a, b) => String(a).localeCompare(String(b)))
  for (const id of fresh) {
    const used = new Set(registry.values())
    const free = FB_SPACE_PALETTE.find((c) => !used.has(c))
    registry.set(String(id), free || FB_SPACE_PALETTE[registry.size % FB_SPACE_PALETTE.length])
  }
}

export function fbSpaceColor(id) {
  return registry.get(String(id)) || '#9E9E9E'
}

export function useFbSpaceColors(spaces) {
  const colorMap = computed(() => {
    const list = unref(spaces) || []
    assignFbSpaceColors(list.map((s) => s.id))
    return Object.fromEntries(list.map((s) => [String(s.id), fbSpaceColor(s.id)]))
  })
  const colorOf = (id) => colorMap.value[String(id)] || fbSpaceColor(id)
  return { colorMap, colorOf }
}
