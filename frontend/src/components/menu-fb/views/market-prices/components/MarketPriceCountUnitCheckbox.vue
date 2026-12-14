<template>
  <label class="mpcuc" :class="{ 'mpcuc--dark': isDark }">
    <input
      type="checkbox"
      class="mpcuc__box"
      :checked="modelValue"
      @change="$emit('update:modelValue', $event.target.checked)"
    />
    <span class="mpcuc__text">{{ label }}</span>
  </label>
</template>

<script>
// Case « Ventilation effectuée en {unité} » du bloc Informations de stock.
// Cochée : la ventilation Logistique et les inventaires pre/post event
// se comptent dans l'unité réelle (ex. L pour un fût de 30 L), pas en conditionnement.
export default {
  name: 'MarketPriceCountUnitCheckbox',
  props: {
    modelValue: { type: Boolean, default: false },
    unit: { type: String, default: '' },
    locale: { type: String, default: 'en' },
    isDark: { type: Boolean, default: false },
  },
  emits: ['update:modelValue'],
  computed: {
    label() {
      const unit = this.unit || '…';
      return this.locale === 'fr'
        ? `Ventilation effectuée en ${unit}`
        : `Counted and distributed in ${unit}`;
    },
  },
};
</script>

<style scoped>
.mpcuc {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
  cursor: pointer;
  flex-wrap: wrap;
}
.mpcuc__box {
  width: 16px;
  height: 16px;
  accent-color: #1d4ed8;
  cursor: pointer;
  flex-shrink: 0;
}
.mpcuc__text {
  font-size: 0.875rem;
  color: #374151;
}
.mpcuc--dark .mpcuc__text {
  color: #d1d5db;
}
</style>
