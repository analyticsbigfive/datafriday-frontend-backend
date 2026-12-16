import { ref } from 'vue'
import { downloadCSV } from '@/utils/csv'
import { buildSupplierCsvRows, parseSupplierCsv } from '@/utils/supplierCsv'
import { createSupplier, updateSupplier } from '@/api/endpoints/menu.api'

/**
 * Export / import CSV des fournisseurs.
 * Import en deux temps : `prepareImport(file)` analyse et remplit `preview`, `runImport()` applique.
 */
export function useSuppliersCsv({ getSuppliers, getSpaces, onImported }) {
  const preview = ref(null) // { items, errors, fileName }
  const importing = ref(false)
  const progress = ref(0)
  const result = ref(null) // { created, updated, failed: [{name, message}] }
  const readError = ref('')

  function exportSuppliers() {
    downloadCSV(buildSupplierCsvRows(getSuppliers(), getSpaces()), 'fournisseurs', { bom: true })
  }

  async function prepareImport(file) {
    readError.value = ''
    result.value = null
    if (!file) return
    try {
      const text = await file.text()
      preview.value = {
        ...parseSupplierCsv(text, { spaces: getSpaces(), suppliers: getSuppliers() }),
        fileName: file.name,
      }
    } catch (e) {
      preview.value = null
      readError.value = e?.message || 'Lecture du fichier impossible.'
    }
  }

  async function runImport() {
    if (!preview.value?.items.length) return
    importing.value = true
    progress.value = 0
    const summary = { created: 0, updated: 0, failed: [] }
    for (const item of preview.value.items) {
      try {
        if (item.action === 'update') await updateSupplier(item.id, item.payload)
        else await createSupplier(item.payload)
        summary[item.action === 'update' ? 'updated' : 'created'] += 1
      } catch (e) {
        const msg = e?.response?.data?.message
        summary.failed.push({ name: item.name, message: Array.isArray(msg) ? msg.join(', ') : msg || e?.message || 'Erreur' })
      }
      progress.value += 1
    }
    importing.value = false
    result.value = summary
    preview.value = null
    if (summary.created || summary.updated) onImported?.()
  }

  function reset() {
    preview.value = null
    result.value = null
    readError.value = ''
  }

  return { preview, importing, progress, result, readError, exportSuppliers, prepareImport, runImport, reset }
}
