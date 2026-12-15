<template>
  <section class="fbs">
    <button type="button" class="fbs-head" :aria-expanded="open" @click="open = !open">
      <span class="fbs-title">{{ title }}</span>
      <span v-if="count" class="fbs-count">{{ count }}</span>
      <v-icon size="18" class="fbs-chevron" :class="{ 'fbs-chevron--open': open }">mdi-chevron-down</v-icon>
    </button>
    <div v-show="open" class="fbs-body"><slot /></div>
  </section>
</template>

<script setup>
import { ref } from 'vue'

const props = defineProps({
  title: { type: String, required: true },
  count: { type: Number, default: 0 },
  defaultOpen: { type: Boolean, default: false },
})
const open = ref(props.defaultOpen)
</script>

<style scoped>
.fbs { border-top: 1px solid var(--fbd-border); padding-top: 4px; margin-top: 8px; }
.fbs-head {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 40px;
  padding: 8px 4px;
  color: inherit;
  background: none;
  border: 0;
  cursor: pointer;
  text-align: left;
}
.fbs-title {
  flex: 1;
  min-width: 0;
  font-size: var(--fs-md);
  font-weight: var(--fw-semibold);
}
.fbs-count {
  font-size: var(--fs-sm);
  font-weight: var(--fw-medium);
  color: #fff;
  background: var(--fbd-accent-text);
  border-radius: 999px;
  padding: 1px 8px;
}
.fbs-chevron { transition: transform .15s ease; }
.fbs-chevron--open { transform: rotate(180deg); }
</style>
