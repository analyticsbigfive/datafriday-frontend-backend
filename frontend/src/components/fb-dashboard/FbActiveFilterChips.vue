<template>
  <div v-if="chips.length" class="fbc" role="list" :aria-label="t('fbdActiveFilters')">
    <v-chip
      v-for="c in chips"
      :key="c.key + ':' + c.value"
      size="small"
      closable
      role="listitem"
      class="fbc-fchip"
      :title="c.label"
      :close-label="t('fbdRemoveFilter')"
      @click:close="emit('remove', c.key, c.value)"
    >
      <span class="fbc-fchip-text">{{ c.label }}</span>
    </v-chip>
    <button type="button" class="fbc-reset" @click="emit('reset')">{{ t('fbdResetFilters') }}</button>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from '@/i18n/useI18n'
import { LIST_KEYS } from '@/composables/fb-dashboard/fbDashboardFilterModel'
import { chipText } from '@/composables/fb-dashboard/fbDashboardChipLabels'

const props = defineProps({
  filters: { type: Object, required: true },
  labelOf: { type: Function, required: true },
})
const emit = defineEmits(['remove', 'reset'])
const { t } = useI18n()

const chips = computed(() => LIST_KEYS.flatMap((key) =>
  (props.filters[key] || []).map((value) => ({ key, value, label: chipText(t, key, props.labelOf(key, value)) })),
))
</script>

<style scoped>
.fbc { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.fbc-fchip { max-width: 100%; }
.fbc-fchip-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 260px; }
.fbc-reset {
  background: none;
  border: 0;
  cursor: pointer;
  color: var(--fbd-accent-text);
  font-size: var(--fs-base);
  font-weight: var(--fw-semibold);
  min-height: 40px;
  padding: 4px 8px;
}
</style>
