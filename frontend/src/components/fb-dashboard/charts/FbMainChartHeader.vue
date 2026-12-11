<template>
  <div class="fbc-head">
    <v-menu v-model="open" @update:model-value="onMenu">
      <template #activator="{ props: menuProps }">
        <button
          v-bind="menuProps"
          ref="titleBtn"
          type="button"
          class="fbc-title-btn"
          :aria-label="t('fbdChartReportMenu')"
        >
          <span class="fbc-title">{{ title }}</span>
          <v-icon size="18" aria-hidden="true">mdi-chevron-down</v-icon>
        </button>
      </template>
      <v-list density="compact" role="listbox" :aria-label="t('fbdChartReportMenu')">
        <v-list-item
          v-for="r in reports"
          :key="r.value"
          :active="r.value === report"
          role="option"
          :aria-selected="r.value === report"
          @click="select(r.value)"
        >
          <v-list-item-title class="fbc-menu-item">{{ r.title }}</v-list-item-title>
        </v-list-item>
      </v-list>
    </v-menu>
    <v-spacer />
    <v-switch
      :model-value="cumulative"
      :label="t('fbdChartCumulative')"
      density="compact"
      color="primary"
      hide-details
      inset
      class="fbc-cumul"
      @update:model-value="$emit('update:cumulative', !!$event)"
    />
    <v-btn
      icon="mdi-plus"
      size="small"
      variant="tonal"
      :title="t('fbdChartAddWidget')"
      :aria-label="t('fbdChartAddWidget')"
      @click="$emit('add-widget')"
    />
  </div>
</template>

<script setup>
import { nextTick, ref } from 'vue'
import { useI18n } from '@/i18n/useI18n'

defineProps({
  title: { type: String, required: true },
  report: { type: String, required: true },
  reports: { type: Array, required: true },
  cumulative: { type: Boolean, default: false },
})
const emit = defineEmits(['update:report', 'update:cumulative', 'add-widget'])

const { t } = useI18n()
const open = ref(false)
const titleBtn = ref(null)
// Rend le focus au bouton titre quand le menu se ferme (sélection ou Échap au clavier).
function onMenu(v) { if (!v) nextTick(() => titleBtn.value?.focus()) }
function select(value) {
  open.value = false
  emit('update:report', value)
}
</script>

<style scoped>
.fbc-head {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 8px;
}
.fbc-title-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: none;
  border: 0;
  min-height: 40px;
  padding: 2px 8px;
  border-radius: 8px;
  cursor: pointer;
  color: inherit;
  text-align: left;
}
.fbc-title-btn:focus-visible {
  outline: 2px solid var(--fbd-focus);
  outline-offset: 2px;
}
.fbc-title {
  font-size: var(--fs-md);
  font-weight: var(--fw-semibold);
}
.fbc-menu-item {
  font-size: var(--fs-sm);
}
.fbc-cumul :deep(.v-label) {
  font-size: var(--fs-sm);
  opacity: 1;
}
</style>
