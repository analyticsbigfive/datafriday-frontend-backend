<template>
  <div class="si-counting" :class="{ 'si-counting-mobile': mobile }">
    <div class="si-counting-head">
      <v-btn v-if="!hideClose" icon variant="outlined" size="small" class="si-back" @click="$emit('close')">
        <v-icon size="18">mdi-arrow-left</v-icon>
      </v-btn>

      <!-- Navigation boutique précédente. Masquée sur mobile (.si-counting-mobile) :
           redondante avec .si-shop-jumpbar en dessous, et mangeait la place du
           titre (souvent tronqué). -->
      <v-btn
        icon
        variant="text"
        size="small"
        class="si-nav-prev"
        :disabled="!hasPrev"
        aria-label="Boutique précédente"
        @click="goPrev"
      >
        <v-icon size="20">mdi-chevron-left</v-icon>
      </v-btn>

      <div class="si-counting-title">
        <!-- Sélecteur de boutique : titre cliquable + liste -->
        <v-menu offset="6" :close-on-content-click="true">
          <template #activator="{ props: menuProps }">
            <button v-bind="menuProps" type="button" class="si-shop-switch">
              <h2>{{ t('invCountTitle') }} : {{ shop?.element?.name }}</h2>
              <v-icon v-if="shops.length > 1" size="18">mdi-chevron-down</v-icon>
            </button>
          </template>
          <v-list density="compact" min-width="300" max-height="440">
            <v-list-subheader>{{ t('invChangeShop') }}</v-list-subheader>
            <v-list-item
              v-for="s in shops"
              :key="s.element.id"
              :active="s.element.id === shop.element.id"
              @click="$emit('change-shop', s)"
            >
              <v-list-item-title>{{ s.element.name }}</v-list-item-title>
              <template #append>
                <span
                  class="si-shop-switch-count"
                  :class="{ 'si-shop-switch-done': countedFor(s) === (s.consolidatedInventory || []).length && (s.consolidatedInventory || []).length > 0 }"
                >
                  {{ uncountedFor(s) }} non compté{{ uncountedFor(s) > 1 ? 's' : '' }}
                </span>
              </template>
            </v-list-item>
          </v-list>
        </v-menu>
        <div class="si-counting-meta">
          <span>{{ currentUncounted }} {{ currentUncounted > 1 ? t('invCountItemsUncountedPlural') : t('invCountItemsUncountedSingular') }}</span>
          <span v-if="shops.length > 1">{{ shopIndex + 1 }}/{{ shops.length }} boutiques</span>
        </div>
        <v-progress-linear :model-value="progress" color="success" height="7" rounded />
      </div>

      <!-- Navigation boutique suivante — même remarque que si-nav-prev ci-dessus. -->
      <v-btn
        icon
        variant="text"
        size="small"
        class="si-nav-next"
        :disabled="!hasNext"
        aria-label="Boutique suivante"
        @click="goNext"
      >
        <v-icon size="20">mdi-chevron-right</v-icon>
      </v-btn>

      <!-- BUG-352-01 : le récap « Attendu » de section a été RETIRÉ (demande JLH
           2026-08-21). Il sommait des articles d'unités différentes au-dessus
           d'une liste où chaque ligne porte déjà son propre attendu. -->
      <v-chip color="success" variant="tonal" size="small" class="si-counting-progress">
        {{ counted }} / {{ total }}
      </v-chip>
    </div>

    <div v-if="shops.length > 1" class="si-shop-jumpbar">
      <v-btn
        variant="outlined"
        size="small"
        :disabled="!hasPrev"
        class="si-shop-jump"
        @click="goPrev"
      >
        <v-icon size="15" class="mr-1">mdi-arrow-left</v-icon>
        {{ prevShop ? `Retour ${prevShop.element.name}` : 'Boutique précédente' }}
      </v-btn>
      <v-btn
        color="primary"
        variant="tonal"
        size="small"
        :disabled="!hasNext"
        class="si-shop-jump si-shop-jump-next"
        @click="goNext"
      >
        <v-icon size="15" class="mr-1">mdi-arrow-right</v-icon>
        {{ nextShop ? `Passer à ${nextShop.element.name} · ${uncountedFor(nextShop)} non comptés` : 'Dernière boutique' }}
      </v-btn>
    </div>

    <!-- État vide : aucun article rattaché (cf. mapping menu / wizard étape 3) -->
    <div v-if="!(shop?.consolidatedInventory || []).length" class="si-count-empty">
      <v-icon size="40" color="#cbd5e1">mdi-package-variant-closed</v-icon>
      <div class="si-count-empty-title">{{ t('invCountEmptyTitle') }}</div>
      <div class="si-count-empty-hint">{{ t('invCountEmptyHint') }}</div>
    </div>

    <div v-else class="si-counting-grid">
      <div
        v-for="item in shop.consolidatedInventory"
        :key="item.id"
        class="si-count-item"
        :class="{
          'si-count-item-done': isItemCounted(shop.element.id, item.id),
          'si-count-item-collapsed': mobile && !isExpanded(item.id),
        }"
      >
        <div
          class="si-count-row"
          :class="{ 'si-count-row-toggle': mobile }"
          :role="mobile ? 'button' : undefined"
          :tabindex="mobile ? 0 : undefined"
          @click="mobile && toggleExpand(item.id)"
          @keydown.enter.space.prevent="mobile && toggleExpand(item.id)"
        >
          <div class="si-count-name-wrap">
            <img
              v-if="item.picture && !failedImages[item.id]"
              :src="item.picture"
              :alt="item.name"
              class="si-count-img"
              @error="failedImages[item.id] = true"
            />
            <div v-else class="si-count-img si-count-img-placeholder">
              <v-icon size="20" color="#9E9E9E">mdi-package-variant-closed</v-icon>
            </div>
            <div class="si-count-name-text">
              <!-- Retours 17/08 (v2) : plus AUCUNE ligne de sous-titre « Used
                   in » — elle faisait varier la hauteur des cartes. À la place,
                   une icône ⓘ cliquable qui déplie une section listant tous
                   les produits (bloc .si-count-usedin-panel ci-dessous). -->
              <div class="si-count-name">
                <span class="si-count-name__text">{{ item.name }}</span>
                <button
                  v-if="itemUsedInNames(item).length"
                  type="button"
                  class="si-usedin-btn"
                  :class="{ 'si-usedin-btn--open': usedInOpen[item.id] }"
                  :aria-expanded="!!usedInOpen[item.id]"
                  :aria-label="t('invUsedInAria')"
                  :title="t('invUsedInAria')"
                  @click.stop="toggleUsedIn(item.id)"
                  @keydown.enter.space.stop
                >
                  <v-icon size="15">mdi-information-outline</v-icon>
                </button>
              </div>
            </div>
          </div>
          <span
            v-if="logisticStockUnits(item) != null"
            class="si-count-logistic-chip"
            :title="t('invLogisticStockDetail')"
          >
            {{ t('invLogisticStockHint') }} : {{ formatUnits(logisticStockUnits(item)) }}
          </span>
          <v-icon
            v-if="isItemCounted(shop.element.id, item.id)"
            size="20"
            color="#15803d"
            class="si-count-check"
            :title="t('invCountCounted')"
          >mdi-check-circle</v-icon>
          <v-icon v-if="mobile" size="20" class="si-count-chevron">
            {{ isExpanded(item.id) ? 'mdi-chevron-up' : 'mdi-chevron-down' }}
          </v-icon>
        </div>

        <!-- Section dépliable « Utilisé dans » (ouverte via l'icône ⓘ). -->
        <div
          v-if="itemUsedInNames(item).length"
          v-show="usedInOpen[item.id]"
          class="si-count-usedin-panel"
        >
          <div class="si-count-usedin-panel__title">{{ t('invUsedIn') }}</div>
          <ul class="si-count-usedin-panel__list">
            <li v-for="name in itemUsedInNames(item)" :key="name">{{ name }}</li>
          </ul>
        </div>

        <div v-show="!mobile || isExpanded(item.id)" class="si-count-inputs" :class="{ 'si-count-inputs--readonly': itemReadonly(item) }">
          <div v-if="!isUnitMode(item)" class="si-count-field">
            <label class="si-count-label">{{ packedUnitsLabel(item) }}</label>
            <div class="si-count-stepper">
              <button type="button" class="si-step" aria-label="-" :disabled="itemReadonly(item)" @click.stop="stepValue(shop.element.id, item.id, 'packedUnits', -1)">
                <v-icon size="16">mdi-minus</v-icon>
              </button>
              <input
                class="form-control si-count-input"
                type="text"
                inputmode="numeric"
                :disabled="itemReadonly(item)"
                :value="fieldDisplay(shop.element.id, item.id, 'packedUnits')"
                @input="onFieldInput(shop.element.id, item.id, 'packedUnits', $event.target.value)"
                @blur="onFieldBlur(shop.element.id, item.id, 'packedUnits')"
              />
              <button type="button" class="si-step" aria-label="+" :disabled="itemReadonly(item)" @click.stop="stepValue(shop.element.id, item.id, 'packedUnits', 1)">
                <v-icon size="16">mdi-plus</v-icon>
              </button>
            </div>
            <!-- Quantité ATTENDUE sous le champ (Total Logistic, réparti
                 emballé/vrac, critère d'acceptation 2026-09-14), rendue
                 UNIQUEMENT si le parent fournit expectedFor (permission
                 front.fb.preInventoryExpected ; jamais en mode invité). -->
            <div
              v-if="expectedFor && expectedFor(shop.element.id, item.id, 'packed') != null"
              class="si-expected-hint"
              :title="expectedDetailFor ? expectedDetailFor(shop.element.id, item.id) : null"
            >
              {{ expectedPackedLabel(item, expectedFor(shop.element.id, item.id, 'packed')) }}
            </div>
          </div>
          <div class="si-count-field">
            <label class="si-count-label">{{ looseFieldLabel(item) }}</label>
            <div class="si-count-stepper">
              <button type="button" class="si-step" aria-label="-" :disabled="itemReadonly(item)" @click.stop="stepValue(shop.element.id, item.id, 'looseUnits', -1)">
                <v-icon size="16">mdi-minus</v-icon>
              </button>
              <input
                class="form-control si-count-input"
                type="text"
                inputmode="decimal"
                :disabled="itemReadonly(item)"
                :value="fieldDisplay(shop.element.id, item.id, 'looseUnits')"
                @input="onFieldInput(shop.element.id, item.id, 'looseUnits', $event.target.value)"
                @blur="onFieldBlur(shop.element.id, item.id, 'looseUnits')"
              />
              <button type="button" class="si-step" aria-label="+" :disabled="itemReadonly(item)" @click.stop="stepValue(shop.element.id, item.id, 'looseUnits', 1)">
                <v-icon size="16">mdi-plus</v-icon>
              </button>
            </div>
            <div
              v-if="expectedFor && expectedFor(shop.element.id, item.id, 'loose') != null"
              class="si-expected-hint"
              :title="expectedDetailFor ? expectedDetailFor(shop.element.id, item.id) : null"
            >
              {{ expectedLooseLabel(item, expectedFor(shop.element.id, item.id, 'loose')) }}
            </div>
          </div>
          <div class="si-count-total">
            {{ t('invCountTotal') }} :
            <strong>{{ formatUnits(totalForItem(shop.element.id, item)) }}</strong>
            {{ item.unit || t('invCountUnitFallback') }}
            <!-- Besoin prédit en regard du total compté (BUG-352-01 pour le
                 créneau, unifié pre/post le 2026-08-27 — même grandeur que
                 l'écran Logistic). Négatif rendu tel quel et signalé — c'est
                 le symptôme d'une source incohérente, pas une valeur à
                 masquer. La répartition Attendu (stock Logistic pack/vrac)
                 reste visible juste au-dessus, sous chaque champ. -->
            <span
              v-if="expectedTotalUnits(item) != null"
              class="si-expected-total"
              :class="{ 'si-expected-total--negative': expectedTotalUnits(item) < 0 }"
            >
              {{ t(expectedTotalLabelKey) }} : {{ formatUnits(expectedTotalUnits(item)) }}
            </span>
          </div>
        </div>

        <div v-if="!itemReadonly(item)" v-show="!mobile || isExpanded(item.id)" class="si-count-actions">
          <button v-if="canTransfer" type="button" class="si-act si-act--ghost" @click="emit('transfer', shop.element, item)">
            <v-icon size="15" class="mr-1">mdi-swap-horizontal</v-icon>
            {{ mobile ? t('invCountTransferShort') : t('invCountTransfer') }}
          </button>
          <button type="button" class="si-act si-act--reset" @click="markCounted(item.id, false)">
            <v-icon size="15" class="mr-1">mdi-refresh</v-icon>
            {{ mobile ? t('invCountResetShort') : t('invCountReset') }}
          </button>
          <button type="button" class="si-act si-act--success" @click="markCounted(item.id, true)">
            <v-icon size="15" class="mr-1">mdi-check</v-icon>
            {{ mobile ? t('invCountMarkCountedShort') : t('invCountMarkCounted') }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, reactive, watch } from 'vue'
import { useI18n } from '@/i18n/useI18n'
import { conditionnementText, packFieldLabel } from '@/utils/packQuantityText'
import { isUnitMode as isUnitModeFor } from '@/utils/inventoryUnitMode'
import { formatUnits } from '@/composables/useFormatters'
import { clampNumber, parseLocaleNumber, roundTo, stepBy } from '@/utils/number'

const { t, locale } = useI18n()

const props = defineProps({
  shop: { type: Object, required: true },
  // Liste ordonnée des boutiques navigables (pour le switch prev/next/menu).
  shops: { type: Array, default: () => [] },
  mobile: { type: Boolean, default: false },
  counted: { type: Number, default: 0 },
  total: { type: Number, default: 0 },
  progress: { type: Number, default: 0 },
  getCount: { type: Function, required: true },
  totalForItem: { type: Function, required: true },
  isItemCounted: { type: Function, required: true },
  // Besoin prédit en regard du TOTAL : (elementId, item) → unités ou null.
  // Même grandeur pre/post depuis le 2026-08-27 (réarmement en priorité,
  // sinon Event Predict — cf. Logistic). Absent/null → rendu inchangé.
  expectedTotalFor: { type: Function, default: null },
  expectedTotalLabelKey: { type: String, default: 'invPredictedNeedHint' },
  // Quantité Logistic LIVE (chip d'en-tête, demande Bertrand 2026-08-27) :
  // (elementId, item) → unités ou null. État réel actuel du stock, à
  // comparer avec le compteur en cours de saisie — distinct du Besoin prédit.
  logisticStockFor: { type: Function, default: null },
  // Attendu par CHAMP (packed/loose), affiché sous chaque champ : (shopId,
  // itemId, 'packed'|'loose') => number|null. null = pas de hint (permission
  // absente, mode invité). `expectedDetailFor` alimente l'infobulle.
  expectedFor: { type: Function, default: null },
  expectedDetailFor: { type: Function, default: null },
  // Transfert Logistic depuis le comptage — le parent monte le drawer et fait
  // l'appel API ; false (démo, module absent) = bouton masqué, rendu inchangé.
  canTransfer: { type: Boolean, default: false },
  // Lecture seule (invité qui a soumis son comptage, ou fenêtre clôturée) : steppers
  // et champs désactivés, actions masquées. Généralisation du pattern canTransfer.
  readonly: { type: Boolean, default: false },
  // Verrou PAR ARTICLE, en plus de `readonly` (global) : (shopId, itemId) => boolean.
  // Pendant les 30 min après l'ouverture des portes, seuls les éléments non
  // comptés restent modifiables (critère d'acceptation 2026-09-14).
  isItemLocked: { type: Function, default: null },
  // Invité : pas de bouton retour — il n'y a nulle part d'utile où revenir (un
  // seul PDV, pas de grille à montrer derrière).
  hideClose: { type: Boolean, default: false },
})

const emit = defineEmits(['close', 'change-value', 'mark-counted', 'change-shop', 'transfer'])

// Images produit en échec de chargement → fallback icône (parité React).
const failedImages = ref({})
// Sections « Utilisé dans » dépliées, par id d'article (icône ⓘ — retours 17/08 v2).
const usedInOpen = reactive({})
function toggleUsedIn(id) {
  usedInOpen[id] = !usedInOpen[id]
}

// Lecture seule d'un article : verrou global OU verrou par article (post-ouverture).
function itemReadonly(item) {
  if (props.readonly) return true
  return !!(props.isItemLocked && props.isItemLocked(props.shop.element.id, item.id))
}

// Besoin prédit d'un article, ou null si le parent n'en fournit pas.
function expectedTotalUnits(item) {
  if (!props.expectedTotalFor) return null
  const v = props.expectedTotalFor(props.shop.element.id, item)
  return Number.isFinite(v) ? v : null
}

// Quantité Logistic live d'un article, ou null si le parent n'en fournit pas.
function logisticStockUnits(item) {
  if (!props.logisticStockFor) return null
  const v = props.logisticStockFor(props.shop.element.id, item)
  return Number.isFinite(v) ? v : null
}

// Plats / menu items auxquels cet article de stock appartient (usedIn). Pour un
// ingrédient d'un plat composé (ex: huile de « Tenders Frites »), les plats
// parents. Vide pour un produit fini vendu tel quel (usedIn absent).
// Retours maquette 17/08 : liste COMPLÈTE (l'ancienne version tronquait à 3
// sans indicateur) — l'affichage passe par un compteur + infobulle, plus par
// une ligne de texte. Diverge volontairement du miroir
// SpaceLogisticView.itemUsedIn (hors périmètre de la demande).
// 3e sonde fbElementName : entrées shape storage, comme InventoryStorageCard.
function itemUsedInNames(item) {
  const arr = Array.isArray(item?.usedIn) ? item.usedIn : []
  const names = arr.map((u) => u?.name || u?.menuItemName || u?.fbElementName).filter(Boolean)
  return [...new Set(names)]
}

// Les libellés de colis (« Nombre de fûts de 30 L ») viennent du conditionnement porté par
// l'enrichissement inventoryUtils depuis le Market Price « Inventory Information ».
// Libellé d'un attendu, DANS L'UNITÉ DU CHAMP qu'il légende (retour JLH
// 2026-08-21) : « Quantité attendue : 2 cartons de 40 » sous le champ emballé,
// « Quantité attendue : 3 Pc en vrac » sous le vrac. Sans conditionnement,
// l'unité réelle de l'article.
function expectedPackedLabel(item, n) {
  const qty = Number(item?.inventoryQuantityPackaged) > 0 ? item.inventoryQuantityPackaged : null
  const text = conditionnementText({ count: n, packagingType: item?.inventoryPackaging, unitsPerPack: qty, unit: item?.unit }, t, locale.value)
  return `${t('invExpectedHint')} : ${text}`
}
function expectedLooseLabel(item, n) {
  // Mode unité : le champ unique légende l'attendu total (emballé + vrac).
  if (isUnitMode(item)) {
    const e = props.expectedFor
    const sum = (Number(e?.(props.shop.element.id, item.id, 'packed')) || 0) + (Number(n) || 0)
    return item?.unit ? `${t('invExpectedHint')} : ${formatUnits(sum)} ${item.unit}` : `${t('invExpectedHint')} : ${formatUnits(sum)}`
  }
  const unit = item?.unit
  if (!unit) return `${t('invExpectedHint')} : ${formatUnits(n)}`
  return t('invExpectedHintLoose').replace('{n}', formatUnits(n)).replace('{unit}', unit)
}

// Mode « unité réelle » : logique pure dans utils/inventoryUnitMode.js.
function isUnitMode(item) {
  return isUnitModeFor(item, props.getCount(props.shop.element.id, item?.id)?.packedUnits)
}
function looseFieldLabel(item) {
  if (!isUnitMode(item)) return t('invCountLooseUnits')
  return item?.unit ? `${t('invCountQuantity')} (${item.unit})` : t('invCountQuantity')
}

function packedUnitsLabel(item) {
  const qty = Number(item?.inventoryQuantityPackaged) > 0 ? item.inventoryQuantityPackaged : null
  return packFieldLabel({ packagingType: item?.inventoryPackaging, unitsPerPack: qty, unit: item?.unit }, t, locale.value)
}

// Accordéon mobile. État par défaut dérivé du statut : un article non compté est
// déplié (prêt à saisir), un article compté est replié (gain de place). Un clic
// utilisateur enregistre un override explicite qui prime sur ce défaut, jusqu'au
// prochain changement de statut (marquer compté / réinitialiser) ou de boutique.
// Sur desktop, tout reste déplié (géré dans le template).
const expandOverride = ref({})
function isExpanded(itemId) {
  const override = expandOverride.value[itemId]
  if (override !== undefined) return override
  return !props.isItemCounted(props.shop.element.id, itemId)
}
function toggleExpand(itemId) {
  expandOverride.value = { ...expandOverride.value, [itemId]: !isExpanded(itemId) }
}
// Marquer compté / réinitialiser : on efface l'override pour laisser le défaut
// reprendre la main (compté → replié, remis à zéro → déplié).
function markCounted(itemId, counted) {
  const next = { ...expandOverride.value }
  delete next[itemId]
  expandOverride.value = next
  emit('mark-counted', props.shop.element.id, itemId, counted)
}
// Changement de boutique → on repart des défauts dérivés du statut.
watch(
  () => props.shop?.element?.id,
  () => {
    expandOverride.value = {}
  },
)

// ── Navigation entre boutiques ──────────────────────────────────────────────
const shopIndex = computed(() =>
  props.shops.findIndex((s) => s?.element?.id === props.shop?.element?.id),
)
const hasPrev = computed(() => shopIndex.value > 0)
const hasNext = computed(
  () => shopIndex.value >= 0 && shopIndex.value < props.shops.length - 1,
)
const prevShop = computed(() => (hasPrev.value ? props.shops[shopIndex.value - 1] : null))
const nextShop = computed(() => (hasNext.value ? props.shops[shopIndex.value + 1] : null))
const currentUncounted = computed(() => uncountedFor(props.shop))
function goPrev() {
  if (hasPrev.value) emit('change-shop', props.shops[shopIndex.value - 1])
}
function goNext() {
  if (hasNext.value) emit('change-shop', props.shops[shopIndex.value + 1])
}
function countedFor(s) {
  return (s.consolidatedInventory || []).filter((it) =>
    props.isItemCounted(s.element.id, it.id),
  ).length
}
function uncountedFor(s) {
  if (!s) return 0
  const totalItems = (s.consolidatedInventory || []).length
  return Math.max(0, totalItems - countedFor(s))
}

// ── Saisie des quantités ────────────────────────────────────────────────────
// Les champs sont contrôlés : le parent stocke le NOMBRE parsé et le réinjecte
// par :model-value. Sans tampon, taper « 0,2 » faisait réécrire le DOM en
// « 0.2 » dès la frappe (virgule volée, caret déplacé) et vider le champ
// réaffichait « 0 » instantanément — vécu comme « le champ refuse les
// décimales ». Le brouillon garde la chaîne tapée telle quelle pendant
// l'édition ; le blur le purge et le champ se reformate depuis le store.
const editDrafts = reactive(new Map())
const draftKey = (shopId, itemId, field) => `${shopId}|${itemId}|${field}`

function fieldDisplay(shopId, itemId, field) {
  const draft = editDrafts.get(draftKey(shopId, itemId, field))
  if (draft !== undefined) return draft
  const stored = props.getCount(shopId, itemId)?.[field]
  const num = Number(stored)
  return Number.isFinite(num) ? formatUnits(num) : ''
}

function onFieldInput(shopId, itemId, field, raw) {
  editDrafts.set(draftKey(shopId, itemId, field), raw)
  let parsed = parseLocaleNumber(raw)
  // Vrac décimal : 2 chiffres après la virgule (demande JLH 13/08) — l'arrondi
  // se fait à l'émission, le brouillon affiché garde la frappe exacte.
  if (parsed != null && field === 'looseUnits') parsed = roundTo(parsed, 2)
  emit('change-value', shopId, itemId, field, parsed)
}

function onFieldBlur(shopId, itemId, field) {
  editDrafts.delete(draftKey(shopId, itemId, field))
}

// Changement de boutique → aucun brouillon ne doit survivre à la navigation.
watch(
  () => props.shop?.element?.id,
  () => {
    editDrafts.clear()
  },
)

// Steppers +/- : lit la valeur courante via getCount (peut contenir "2,5"),
// ±1 arrondi à 2 décimales, clamp ≥ 0, ré-émet. Purge le brouillon du champ,
// sinon l'affichage resterait figé sur la frappe précédente.
function stepValue(shopId, itemId, field, delta) {
  editDrafts.delete(draftKey(shopId, itemId, field))
  const cur = parseLocaleNumber(props.getCount(shopId, itemId)?.[field]) ?? 0
  const next = clampNumber(stepBy(cur, delta, 2), 0)
  emit('change-value', shopId, itemId, field, String(next))
}
</script>

<style scoped>
.si-counting {
  background: #fff;
  border: 1px solid #EEEEEE;
  border-radius: 8px;
  padding: 20px;
}
.si-counting-head {
  display: flex; align-items: center; gap: 12px;
  margin-bottom: 18px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--fb-border, #EEEEEE);
}
.si-counting-title {
  flex: 1;
  min-width: 180px;
}
.si-counting-head h2 {
  margin: 0 0 8px;
  font-size: 1.1rem;
  font-weight: 700;
  color: var(--fb-text, #212121);
}
.si-shop-switch {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: transparent;
  border: 0;
  padding: 2px 6px;
  margin: -2px -6px 0;
  border-radius: 8px;
  cursor: pointer;
  color: var(--fb-text, #212121);
}
.si-shop-switch:hover { background: var(--fb-subtle, #f1f5f9); }
.si-shop-switch h2 { margin: 0; }
.si-counting-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin: 1px 0 7px;
  color: #64748b;
  font-size: 0.74rem;
  font-weight: 700;
}
.si-shop-switch-count {
  font-size: 0.78rem;
  font-weight: 700;
  color: #94a3b8;
}
.si-shop-switch-done { color: #16a34a; }
.si-shop-jumpbar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: -4px 0 16px;
}
.si-shop-jump {
  min-width: 0;
  flex: 1 1 0;
  text-transform: none;
  font-weight: 750;
  border-radius: 8px;
}
.si-shop-jump :deep(.v-btn__content) {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.si-counting-progress {
  flex-shrink: 0;
  font-weight: 700;
}
.si-counting-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
  gap: 16px;
}
.si-count-item {
  background: var(--fb-surface, #ffffff);
  border: 1px solid var(--fb-border, #E5E7EB);
  border-radius: 14px;
  padding: 16px;
  display: flex; flex-direction: column; gap: 14px;
  box-shadow: 0 1px 2px rgba(16, 24, 40, 0.04);
  transition: box-shadow 0.18s ease, transform 0.18s ease, border-color 0.18s ease;
}
.si-count-item:hover {
  box-shadow: 0 10px 28px rgba(16, 24, 40, 0.10);
  transform: translateY(-2px);
  border-color: #e2e5ea;
}
.si-count-item-done {
  background: #fff6f6;
  border-color: #fad4d4;
  box-shadow: 0 1px 2px rgba(255, 49, 49, 0.05);
}
.si-count-item-done:hover { box-shadow: 0 10px 28px rgba(255, 49, 49, 0.12); }
.si-count-row {
  display: flex; justify-content: space-between; align-items: center; gap: 8px;
}
.si-count-name-wrap {
  display: flex; gap: 10px; align-items: center;
  min-width: 0; flex: 1;
}
.si-count-img {
  width: 40px; height: 40px; border-radius: 6px;
  object-fit: cover; flex-shrink: 0;
}
.si-count-img-placeholder {
  display: flex; align-items: center; justify-content: center;
  background: var(--fb-subtle, #FAFAFA);
  border: 1px solid var(--fb-border, #EEEEEE);
}
/* Ligne nom = flex : le nom s'ellipse (span interne), l'icône ⓘ reste toujours
   visible à sa droite (flex-shrink: 0) même sur un libellé long. */
.si-count-name {
  font-weight: 600;
  color: var(--fb-text, #212121);
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}
.si-count-name__text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* Icône ⓘ « Utilisé dans » (retours 17/08 v2) : inline dans la ligne nom, sans
   en augmenter la hauteur — l'ancienne ligne de sous-titre faisait varier la
   hauteur des cartes. */
.si-usedin-btn {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--fb-muted, #9CA3AF);
  cursor: pointer;
  line-height: 1;
}
.si-usedin-btn:hover,
.si-usedin-btn:focus-visible,
.si-usedin-btn--open {
  color: #ff3131;
}
/* Section dépliable listant les produits qui utilisent l'article. */
.si-count-usedin-panel {
  background: var(--fb-subtle, #FAFAFA);
  border: 1px solid var(--fb-border, #EEEEEE);
  border-radius: 9px;
  padding: 8px 12px;
  font-size: 0.75rem;
  color: var(--fb-muted, #4B5563);
}
.si-count-usedin-panel__title {
  font-weight: 700;
  margin-bottom: 4px;
  color: var(--fb-text, #374151);
}
.si-count-usedin-panel__list {
  margin: 0;
  padding-left: 16px;
  list-style: disc;
  line-height: 1.6;
}
.si-count-check {
  flex-shrink: 0;
}
.si-count-logistic-chip {
  display: inline-flex; align-items: center;
  padding: 3px 10px;
  border-radius: 100px;
  background: #eef2ff;
  color: #4338ca;
  font-size: 0.7rem;
  font-weight: 700;
  white-space: nowrap;
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
}
.si-count-inputs {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 12px 12px;
  row-gap: 14px;
}
.si-count-inputs :deep(.v-field) { min-height: 40px; }
/* Hint « Attendu : N » sous un champ (Pre-event Inventory, permission requise). */
.si-count-field { display: flex; flex-direction: column; gap: 4px; }
.si-count-label {
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--fb-muted, #6B7280);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
/* Stepper Bootstrap : input encadré par les boutons − / + (remplace le v-text-field) */
.si-count-stepper {
  display: flex;
  align-items: stretch;
  border: 1.5px solid var(--fb-border, #E5E7EB);
  border-radius: 10px;
  overflow: hidden;
  background: var(--fb-surface, #ffffff);
  transition: border-color 0.15s, box-shadow 0.15s;
}
.si-count-stepper:focus-within {
  border-color: #ff3131;
  box-shadow: 0 0 0 3px rgba(255, 49, 49, 0.12);
}
.si-step {
  flex-shrink: 0;
  width: 38px;
  border: none;
  background: var(--fb-subtle, #F7F8FA);
  color: var(--fb-muted, #6B7280);
  display: flex; align-items: center; justify-content: center;
  cursor: pointer;
  transition: background 0.12s, color 0.12s;
}
.si-step:hover { background: #ffe9e9; color: #ff3131; }
.si-step:active { background: #ffd6d6; }
.si-step:disabled { cursor: default; opacity: 0.5; background: var(--fb-subtle, #F7F8FA); color: var(--fb-muted, #6B7280); }
.si-count-inputs--readonly { opacity: 0.65; }
.si-count-inputs--readonly .si-count-input:disabled { color: var(--fb-muted, #6B7280); }
.si-count-input.form-control {
  border: none;
  border-radius: 0;
  text-align: center;
  font-weight: 600;
  font-size: 0.95rem;
  color: var(--fb-text, #111827);
  background: transparent;
  box-shadow: none !important;
  font-variant-numeric: tabular-nums;
  min-width: 0;
  padding: 8px 6px;
}
.si-count-input.form-control:focus { border: none; box-shadow: none !important; }
.si-step-btn {
  cursor: pointer;
  color: var(--fb-faint, #9E9E9E);
  transition: color 0.12s;
}
.si-step-btn:hover { color: var(--fb-text, #212121); }
.si-count-total {
  grid-column: 1 / -1;
  background: var(--fb-subtle, #FAFAFA);
  padding: 8px 12px;
  border-radius: 6px;
  font-size: 0.85rem;
  color: var(--fb-muted, #6B7280);
  display: flex;
  align-items: center;
  gap: 6px;
}
.si-count-total strong { color: var(--fb-text, #212121); }
/* Indice de référence : même registre visuel que le hint packed/loose, poussé à
   droite du total compté. Le négatif passe en rouge — il signale une incohérence
   de sources, pas une quantité. */
.si-expected-total {
  margin-left: auto;
  font-size: 0.72rem;
  font-weight: 600;
  color: #B45309;
  font-variant-numeric: tabular-nums;
}
.si-expected-total--negative { color: #DC2626; }
.si-expected-hint {
  margin-top: 4px;
  font-size: 0.72rem;
  color: #B45309;
  font-weight: 600;
  padding-left: 2px;
  font-variant-numeric: tabular-nums;
}
/* Les 3 actions (Transfer / Reset / Mark counted) occupent toute la largeur
   du bas de carte (retours 27/08 — auparavant compactées à droite). */
.si-count-actions {
  display: flex; gap: 8px;
  align-items: stretch;
  padding-top: 10px;
  border-top: 1px solid var(--fb-border, #EEEEEE);
}
/* Boutons d'action de la carte (remplacent les v-btn) */
.si-act {
  display: inline-flex; align-items: center; justify-content: center;
  flex: 1;
  padding: 9px 8px;
  border-radius: 9px;
  font-size: 0.78rem;
  font-weight: 600;
  line-height: 1.2;
  border: 1.5px solid transparent;
  cursor: pointer;
  transition: all 0.15s;
  white-space: nowrap;
}
.si-act--ghost {
  background: transparent;
  border-color: var(--fb-border, #E5E7EB);
  color: var(--fb-muted, #4B5563);
}
.si-act--ghost:hover { border-color: #cbd0d8; background: var(--fb-subtle, #F7F8FA); color: var(--fb-text, #111827); }
.si-act--reset {
  flex: 0.7;
  background: transparent;
  color: var(--fb-muted, #6B7280);
}
.si-act--reset:hover { background: var(--fb-subtle, #F7F8FA); color: var(--fb-text, #111827); }
.si-act--success {
  background: #ff3131;
  border-color: #ff3131;
  color: #fff;
}
.si-act--success:hover { background: #e02424; border-color: #e02424; box-shadow: 0 4px 12px rgba(255, 49, 49, 0.28); }

/* État vide */
.si-count-empty {
  display: flex; flex-direction: column; align-items: center;
  text-align: center;
  gap: 8px;
  padding: 48px 24px;
}
.si-count-empty-title {
  font-weight: 700;
  color: var(--fb-text, #334155);
  font-size: 1rem;
}
.si-count-empty-hint {
  color: var(--fb-muted, #9E9E9E);
  font-size: 0.85rem;
  max-width: 420px;
}

/* Reason input occupies the whole width */
.si-count-inputs :deep(.v-field--variant-outlined.v-input--density-compact .v-field__input) {
  min-height: 38px;
  padding-top: 8px;
  padding-bottom: 8px;
}

@media (max-width: 900px) {
  .si-counting { padding: 14px; }
  .si-counting-head { align-items: flex-start; flex-wrap: wrap; }
  .si-counting-grid { grid-template-columns: 1fr; }
}
@media (max-width: 560px) {
  .si-count-inputs { grid-template-columns: 1fr; }
}

.si-counting-mobile {
  height: 100dvh;
  min-height: 100dvh;
  border: 0;
  border-radius: 0;
  padding: 12px;
  display: flex;
  flex-direction: column;
  /* Filet de sécurité : un enfant flex garde min-width:auto par défaut, donc
     même largeur-de-contenu-minimale légèrement trop grande (chip "Expected",
     bouton "Passer à…") pouvait forcer un micro scroll horizontal malgré le
     grid-template-columns:1fr ci-dessous. overflow-x:hidden coupe court plutôt
     que de scroller sur un écran de comptage plein écran. */
  overflow-x: hidden;
  max-width: 100vw;
}
.si-counting-mobile .si-counting-head {
  position: sticky;
  top: 0;
  z-index: 3;
  margin: -12px -12px 10px;
  padding: 10px 12px;
  background: #fff;
  align-items: center;
  flex-wrap: nowrap;
}
.si-counting-mobile .si-counting-title {
  min-width: 0;
}
.si-counting-mobile .si-shop-switch {
  max-width: 100%;
}
/* Flèches prev/next retirées ci-dessous (.si-nav-prev/.si-nav-next) : le titre
   récupère toute la largeur disponible au lieu d'être plafonné à 58vw pour
   leur laisser de la place — c'est ce qui le tronquait ("Compter : Containe…"). */
.si-counting-mobile .si-shop-switch h2 {
  max-width: min(88vw, 320px);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.94rem;
}
.si-counting-mobile .si-nav-prev,
.si-counting-mobile .si-nav-next {
  display: none;
}
.si-counting-mobile .si-counting-progress {
  display: none;
}
.si-counting-mobile .si-shop-jumpbar {
  margin: 0 0 10px;
}
.si-counting-mobile .si-shop-jumpbar .si-shop-jump:first-child {
  display: none;
}
.si-counting-mobile .si-counting-grid {
  /* Root cause du débordement horizontal (marges/alignement décalés, boutons
     coupés à droite) : la grille gardait le "grid-template-columns:
     repeat(auto-fill, minmax(340px, 1fr))" du desktop, qui impose 340px MINIMUM
     par carte même sur un écran plus étroit — la carte débordait alors du cadre
     au lieu de se réduire. 1 seule colonne pleine largeur sur mobile. */
  grid-template-columns: 1fr;
  /* Un enfant flex garde min-width:auto par défaut (ne rétrécit jamais sous la
     largeur min-content de son contenu) : sans ce reset, la grille pouvait
     rester légèrement plus large que .si-counting-mobile et forcer un micro
     scroll horizontal malgré le grid-template-columns ci-dessus. */
  min-width: 0;
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding-bottom: 16px;
  gap: 12px;
  /* Empêche la grille d'étirer les lignes pour remplir la hauteur quand il y a
     peu d'articles : les cartes repliées gardent une hauteur uniforme quel que
     soit leur nombre. */
  align-content: start;
  grid-auto-rows: max-content;
}
/* Accordéon mobile : ligne d'en-tête cliquable + carte compacte repliée */
.si-count-row-toggle {
  cursor: pointer;
  user-select: none;
}
.si-count-name-text {
  min-width: 0;
}
.si-count-name-text .si-count-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.si-count-chevron {
  flex-shrink: 0;
  color: #9E9E9E;
}
/* Toutes les cartes (repliées ou non) partagent le même rythme vertical pour
   une pile homogène : la carte ne porte plus de padding, c'est la ligne
   d'en-tête qui le porte et fixe une hauteur de touche uniforme. */
.si-counting-mobile .si-count-item {
  /* Item de grille garde min-width:auto par défaut lui aussi (même raison que
     .si-counting-grid ci-dessus) : sans ce reset, une carte pouvait rester
     légèrement plus large que sa colonne 1fr. */
  min-width: 0;
  padding: 0;
  gap: 0;
  transition: background-color 0.15s ease;
}
.si-counting-mobile .si-count-row-toggle {
  padding: 12px 14px;
  min-height: 60px;
}
/* Contenu déplié : padding propre (la carte n'en a plus) + léger espace au-dessus
   pour séparer de la ligne d'en-tête. */
.si-counting-mobile .si-count-inputs {
  padding: 6px 14px 0;
  gap: 12px 14px;
  row-gap: 16px;
}
/* Steppers -/+ : plus de poids/cible tactile maintenant qu'une seule colonne
   pleine largeur laisse la place (retour utilisateur). */
.si-counting-mobile .si-count-stepper {
  border-radius: 11px;
}
.si-counting-mobile .si-step {
  width: 46px;
}
.si-counting-mobile .si-count-input.form-control {
  font-size: 1.05rem;
  padding: 11px 6px;
}
.si-counting-mobile .si-count-actions {
  padding: 10px 14px 14px;
  gap: 10px;
}
/* 3 boutons pleine largeur avec libellé complet + nowrap débordaient du cadre
   (le 3e, validation, se retrouvait coupé). Libellés raccourcis en template
   (mobile ? xxxShort : xxx). Un peu plus de poids/espacement (retour
   utilisateur) maintenant que la carte pleine largeur laisse la place. */
.si-counting-mobile .si-count-actions .si-act {
  padding: 11px 6px;
  font-size: 0.82rem;
  font-weight: 700;
  gap: 5px;
}
.si-counting-mobile .si-count-actions .si-act .mr-1 {
  margin-right: 5px !important;
}
/* État compté : liseré gauche rouge (charte datafriday), lisible même replié. */
.si-counting-mobile .si-count-item-done {
  border-left: 3px solid #ff3131 !important;
}

.si-counting {
  border-color: var(--fb-border, #E5E7EB);
  border-radius: var(--fb-radius-panel, 12px);
  background: var(--fb-surface, #FFFFFF);
  box-shadow: var(--fb-shadow-card, 0 1px 3px rgba(15, 23, 42, 0.05));
}
.si-counting-title,
.si-count-name,
.si-count-total strong {
  color: var(--fb-text, #212121);
}
.si-count-total,
.si-count-chevron {
  color: var(--fb-muted, #6B7280);
}
.si-count-item {
  border-color: var(--fb-border, #E5E7EB) !important;
  border-radius: var(--fb-radius-control, 8px);
  background: var(--fb-surface, #FFFFFF);
}
.si-count-item:hover {
  border-color: rgba(255, 49, 49, 0.26) !important;
}
.si-count-item-done {
  border-color: rgba(255, 49, 49, 0.28) !important;
  background: #fff6f6;
}
.si-counting-mobile .si-counting-head {
  background: var(--fb-surface, #FFFFFF);
}

/* ===================== DARK MODE =====================
   Le reste suit les `--fb-*` ; ici les deux teintes prévues pour du texte sur
   fond clair (kicker ardoise, « compté » vert 600). */
.v-theme--dataFridayDark .si-counting-meta {
  color: #94a3b8;
}
.v-theme--dataFridayDark .si-shop-switch-done {
  color: #86efac;
}
</style>
