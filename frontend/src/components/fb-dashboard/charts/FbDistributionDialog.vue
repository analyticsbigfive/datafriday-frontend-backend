<template>
  <v-dialog :model-value="modelValue" max-width="520" scrollable @update:model-value="$emit('update:modelValue', $event)">
    <v-card>
      <v-card-title class="fbdd-title">
        {{ t('fbdChartDialogTitle').replace('{title}', title) }}
      </v-card-title>
      <v-card-text class="pa-0">
        <ul class="fbdd-list">
          <li v-for="r in rows" :key="r.key">
            <button
              type="button"
              class="fbdd-row"
              :aria-label="t('fbdChartFilterOn').replace('{name}', r.label)"
              @click="$emit('toggle', r.key)"
            >
              <span class="fbdd-dot" :style="{ background: r.color }" aria-hidden="true" />
              <span class="fbdd-label">{{ r.label }}</span>
              <span class="fbdd-value">{{ formatCurrency(r.value) }}</span>
              <span class="fbdd-share">{{ formatShare(r.value, total) }}</span>
            </button>
          </li>
        </ul>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="$emit('update:modelValue', false)">{{ t('fbdChartDialogClose') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup>
import { formatCurrency, formatShare } from '@/composables/useFormatters'
import { useI18n } from '@/i18n/useI18n'

defineProps({
  modelValue: { type: Boolean, default: false },
  title: { type: String, default: '' },
  rows: { type: Array, default: () => [] },
  total: { type: Number, default: 0 },
})
defineEmits(['update:modelValue', 'toggle'])

const { t } = useI18n()
</script>

<style scoped>
.fbdd-title {
  font-size: var(--fs-md);
  font-weight: var(--fw-semibold);
  white-space: normal;
}
.fbdd-list {
  list-style: none;
  margin: 0;
  padding: 0 8px;
}
.fbdd-row {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 40px;
  padding: 8px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: inherit;
  cursor: pointer;
  font-size: var(--fs-sm);
  text-align: left;
}
.fbdd-row:hover {
  background: rgba(var(--v-theme-on-surface), 0.06);
}
.fbdd-row:focus-visible {
  outline: 2px solid rgb(var(--v-theme-secondary));
  outline-offset: -2px;
}
.fbdd-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  flex: none;
}
.fbdd-label {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.fbdd-value {
  font-weight: var(--fw-semibold);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.fbdd-share {
  min-width: 3.6rem;
  text-align: right;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  opacity: 0.7;
}
</style>
