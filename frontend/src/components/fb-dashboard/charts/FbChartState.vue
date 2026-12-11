<template>
  <div
    class="fbc-state"
    :class="`fbc-state--${kind}`"
    :style="{ minHeight: `${minHeight}px` }"
    :role="kind === 'error' ? 'alert' : 'status'"
    :aria-busy="kind === 'loading' ? 'true' : undefined"
  >
    <template v-if="kind === 'loading'">
      <span class="fbc-sr">{{ t('fbdChartLoading') }}</span>
      <div class="fbc-skel" aria-hidden="true">
        <span v-for="n in 6" :key="n" class="fbc-skel-bar" :style="{ height: `${30 + ((n * 17) % 55)}%` }" />
      </div>
    </template>
    <template v-else>
      <v-icon size="20" aria-hidden="true">{{ kind === 'error' ? 'mdi-alert-circle-outline' : 'mdi-chart-box-outline' }}</v-icon>
      <span class="fbc-msg">{{ kind === 'error' ? t('fbdChartError') : t('fbdChartEmpty') }}</span>
    </template>
  </div>
</template>

<script setup>
import { useI18n } from '@/i18n/useI18n'

defineProps({
  kind: { type: String, required: true }, // 'loading' | 'empty' | 'error'
  minHeight: { type: Number, default: 200 },
})

const { t } = useI18n()
</script>

<style scoped>
.fbc-state {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  font-size: var(--fs-sm);
  color: var(--fbd-muted);
  text-align: center;
  padding: 12px;
}
.fbc-state--error {
  color: var(--fbd-danger);
}
.fbc-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}
.fbc-skel {
  display: flex;
  align-items: flex-end;
  gap: 12px;
  width: 100%;
  height: 160px;
}
.fbc-skel-bar {
  flex: 1;
  border-radius: 4px;
  background: var(--fbd-hover);
  animation: fbc-pulse 1.3s ease-in-out infinite;
}
@keyframes fbc-pulse {
  50% { opacity: 0.5; }
}
@media (prefers-reduced-motion: reduce) {
  .fbc-skel-bar { animation: none; }
}
</style>
