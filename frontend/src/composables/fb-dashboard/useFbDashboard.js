// Chargement du Dashboard F&B : debounce, anti-course (la dernière requête gagne), annulation.
import { onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { getFbDashboard } from '@/api/endpoints/fbDashboard.api'

/**
 * @param {import('vue').Ref<Object>} paramsRef paramètres d'API (computed du composable de filtres)
 * @param {{ debounceMs?: number }} [opts]
 */
export function useFbDashboard(paramsRef, opts = {}) {
  const debounceMs = opts.debounceMs ?? 250
  const data = shallowRef(null)
  const loading = ref(false)
  const error = ref(null)
  let seq = 0
  let timer = null
  let controller = null

  async function load() {
    const mine = ++seq
    if (controller) controller.abort()
    controller = typeof AbortController !== 'undefined' ? new AbortController() : null
    loading.value = true
    error.value = null
    try {
      const res = await getFbDashboard(paramsRef.value, { signal: controller?.signal })
      if (mine !== seq) return
      data.value = res
    } catch (e) {
      if (mine !== seq || e?.code === 'ERR_CANCELED' || e?.name === 'CanceledError') return
      error.value = e
    } finally {
      if (mine === seq) loading.value = false
    }
  }

  function schedule() {
    clearTimeout(timer)
    timer = setTimeout(load, debounceMs)
  }

  watch(paramsRef, schedule, { deep: true })
  onBeforeUnmount(() => { clearTimeout(timer); seq++; if (controller) controller.abort() })

  return { data, loading, error, load, refresh: load }
}
