<template>
  <div class="sca">
    <button type="button" class="sca__btn" :title="t('supplierCsvImport')" :aria-label="t('supplierCsvImport')" @click="pickFile">
      <Upload :size="16" />
    </button>
    <button type="button" class="sca__btn" :title="t('supplierCsvExport')" :aria-label="t('supplierCsvExport')" @click="exportSuppliers">
      <Download :size="16" />
    </button>
    <input ref="fileInput" type="file" accept=".csv,text/csv" class="sca__input" @change="onFile" />

    <v-dialog :model-value="dialogOpen" max-width="560" :persistent="importing" @update:model-value="onDialogToggle">
      <div class="sca-dialog" :class="{ 'sca-dialog--dark': isDark }">
        <h3 class="sca-dialog__title">{{ result ? t('supplierCsvDone') : t('supplierCsvImportTitle') }}</h3>

        <p v-if="readError" class="sca-dialog__error">{{ readError }}</p>

        <template v-if="preview && !result">
          <p class="sca-dialog__file">{{ preview.fileName }}</p>
          <ul class="sca-dialog__stats">
            <li><strong class="sca-dialog__n">{{ countBy('create') }}</strong> {{ t('supplierCsvToCreate') }}</li>
            <li><strong class="sca-dialog__n">{{ countBy('update') }}</strong> {{ t('supplierCsvToUpdate') }}</li>
            <li><strong class="sca-dialog__n">{{ preview.errors.length }}</strong> {{ t('supplierCsvIgnored') }}</li>
          </ul>
          <ul v-if="preview.errors.length" class="sca-dialog__errors">
            <li v-for="(e, i) in preview.errors" :key="i">L{{ e.line }} : {{ e.message }}</li>
          </ul>
          <p class="sca-dialog__hint">{{ t('supplierCsvHint') }}</p>
        </template>

        <template v-if="result">
          <ul class="sca-dialog__stats">
            <li><strong class="sca-dialog__n">{{ result.created }}</strong> {{ t('supplierCsvCreated') }}</li>
            <li><strong class="sca-dialog__n">{{ result.updated }}</strong> {{ t('supplierCsvUpdated') }}</li>
            <li><strong class="sca-dialog__n">{{ result.failed.length }}</strong> {{ t('supplierCsvFailed') }}</li>
          </ul>
          <ul v-if="result.failed.length" class="sca-dialog__errors">
            <li v-for="(f, i) in result.failed" :key="i">{{ f.name }} : {{ f.message }}</li>
          </ul>
        </template>

        <v-progress-linear v-if="importing" :model-value="(progress / preview.items.length) * 100" color="#ff3131" height="4" rounded />

        <div class="sca-dialog__actions">
          <button type="button" class="sca-dialog__cancel" :disabled="importing" @click="reset">{{ t('supplierCsvClose') }}</button>
          <button
            v-if="preview && !result"
            type="button"
            class="sca-dialog__ok"
            :disabled="importing || !preview.items.length"
            @click="runImport"
          >{{ t('supplierCsvConfirm') }}</button>
        </div>
      </div>
    </v-dialog>
  </div>
</template>

<script>
import { computed, ref } from 'vue'
import { Download, Upload } from 'lucide-vue-next'
import { useI18n } from '@/i18n/useI18n'
import { useSuppliersCsv } from '@/composables/useSuppliersCsv'

export default {
  name: 'SuppliersCsvActions',
  components: { Download, Upload },
  props: {
    suppliers: { type: Array, default: () => [] },
    spaces: { type: Array, default: () => [] },
    isDark: { type: Boolean, default: false },
  },
  emits: ['imported'],
  setup(props, { emit }) {
    const { t } = useI18n()
    const fileInput = ref(null)
    const csv = useSuppliersCsv({
      getSuppliers: () => props.suppliers,
      getSpaces: () => props.spaces,
      onImported: () => emit('imported'),
    })
    const dialogOpen = computed(() => !!(csv.preview.value || csv.result.value || csv.readError.value))
    const countBy = (action) => (csv.preview.value?.items || []).filter((i) => i.action === action).length

    function pickFile() { fileInput.value?.click() }
    async function onFile(e) {
      const file = e.target.files?.[0]
      e.target.value = ''
      await csv.prepareImport(file)
    }
    function onDialogToggle(open) { if (!open && !csv.importing.value) csv.reset() }

    return { t, fileInput, dialogOpen, countBy, pickFile, onFile, onDialogToggle, ...csv }
  },
}
</script>

<style scoped>
.sca { display: flex; gap: 6px; }
.sca__input { display: none; }
.sca__btn {
  width: 38px; height: 38px; border-radius: 10px; border: none; cursor: pointer;
  display: inline-flex; align-items: center; justify-content: center;
  background: rgba(255,255,255,.15); color: #fff; transition: background .2s, color .2s;
}
.sca__btn:hover { background: #fff; color: #ff3131; }

.sca-dialog { background: #fff; color: #111827; border-radius: 16px; padding: 24px; display: flex; flex-direction: column; gap: 12px; }
.sca-dialog--dark { background: #1e293b; color: #f1f5f9; }
.sca-dialog__title { font-size: var(--fs-xl); font-weight: var(--fw-bold); margin: 0; }
.sca-dialog__n { font-weight: var(--fw-bold); }
.sca-dialog__file { font-size: var(--fs-base); color: #6b7280; margin: 0; word-break: break-all; }
.sca-dialog__stats { list-style: none; padding: 0; margin: 0; display: flex; gap: 18px; flex-wrap: wrap; font-size: var(--fs-md); }
.sca-dialog__errors { margin: 0; padding: 10px 12px 10px 28px; max-height: 180px; overflow-y: auto; font-size: var(--fs-sm); color: #b91c1c; background: rgba(255,49,49,.07); border-radius: 10px; }
.sca-dialog__error { color: #b91c1c; font-size: var(--fs-base); margin: 0; }
.sca-dialog__hint { font-size: var(--fs-sm); color: #6b7280; margin: 0; line-height: 1.45; }
.sca-dialog__actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 4px; }
.sca-dialog__cancel, .sca-dialog__ok { padding: 9px 20px; border-radius: 100px; font-size: var(--fs-base); font-weight: var(--fw-semibold); cursor: pointer; }
.sca-dialog__cancel { border: 1px solid #d1d5db; background: transparent; color: inherit; }
.sca-dialog__ok { border: none; background: #ff3131; color: #fff; }
.sca-dialog__ok:disabled, .sca-dialog__cancel:disabled { opacity: .5; cursor: not-allowed; }
</style>
