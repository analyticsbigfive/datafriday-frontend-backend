<template>
  <!-- Header unifié (même barre que Analyse / Inventory / Logistic) : propre
       <v-app> + WorkspaceAppHeader, route self-headed côté DashboardView. -->
  <v-app class="sr-app">
    <WorkspaceAppHeader :space-name="spaceLabel" show-home />
    <v-main>
  <div class="space-restock-view">
    <!-- Bandeau rouge déplacé dans la colonne CENTRE (.sr-main), pattern
         EventPredict : 1er enfant de la colonne, pas full-width. -->

      <div class="sr-content">
    <div v-if="loading" class="sr-skeleton" :aria-label="t('srLoadingLabel')">
      <aside class="sr-skeleton-side">
        <span class="sr-skeleton-line sr-skeleton-line-title" />
        <span class="sr-skeleton-line" />
        <span class="sr-skeleton-calendar" />
        <span v-for="n in 4" :key="`event-${n}`" class="sr-skeleton-event" />
      </aside>
      <main class="sr-skeleton-main">
        <section v-for="panel in 3" :key="panel" class="sr-skeleton-panel">
          <div class="sr-skeleton-panel-head">
            <span class="sr-skeleton-line sr-skeleton-line-title" />
            <span class="sr-skeleton-line sr-skeleton-line-short" />
          </div>
          <span v-for="n in 4" :key="`${panel}-${n}`" class="sr-skeleton-row" />
        </section>
      </main>
    </div>

    <div v-else class="sr-body" :class="{ 'sr-body--no-aside': !showFilters }">
      <aside v-if="showFilters" class="sr-sidebar wsl-side">
        <WorkspaceToolSelect
          model-value="restock"
          :items="toolboxSelectItems"
          :label="t('srToolsLabel')"
          :aria-label="t('srToolboxNavLabel')"
          class="sr-toolbox-select wsl-toolbox"
          @update:model-value="onToolboxSelect"
        />
        <!-- Historique des plans (RestockPlan) — masqué si le module backend
             est absent (404 liste) ou en mode démo. -->
        <RestockPlansPanel
          v-if="plansAvailable"
          :plans="plans"
          :loading="plansLoading"
          :active-plan-id="loadedPlanId || editingPlanId"
          :can-write="canWritePlans"
          :error="plansError"
          @load="loadPlan"
          @rename="renamePlan"
          @delete="deletePlanAction"
          @retry="refreshPlans"
        />
        <v-card variant="outlined" class="sr-panel">
          <header class="sr-panel-head sr-events-head">
            <div>
              <h2>{{ t('srEvents') }}</h2>
              <p>{{ predictedEvents.length }} {{ predictedEvents.length > 1 ? t('srPredictedPlural') : t('srPredictedSingular') }}</p>
            </div>
            <v-chip size="x-small" color="primary" variant="tonal">
              <template v-if="objectiveSource === 'sales'">{{ t('srReferenceEventChip') }}</template>
              <template v-else>{{ selectedEventIds.length }} {{ selectedEventIds.length > 1 ? t('srSelectedPlural') : t('srSelectedSingular') }}</template>
            </v-chip>
            <RestockCollapseToggle :expanded="!eventsCollapsed" @toggle="eventsCollapsed = !eventsCollapsed" />
          </header>

          <div v-show="!eventsCollapsed" class="sr-events-body">
          <!-- Lot 5 (JLH) — plusieurs évènements cochés = leurs besoins s'ADDITIONNENT
               en un seul objectif. Rien ne le disait : on l'annonce, avec le raccourci
               vers l'étape 1 où la répartition se règle (article par article, curseur %). -->
          <div
            v-if="objectiveSource === 'forecast' && selectedEventIds.length > 1"
            class="sr-multi-event-hint"
            role="status"
          >
            <v-icon size="14">mdi-information-outline</v-icon>
            <span>{{ selectedEventIds.length }} {{ t('srMultiEventHint') }}</span>
            <button v-if="currentStep !== 1" type="button" class="sr-multi-event-btn" @click="onWorkflowTab(1)">
              {{ t('srItemsToStock') }}
            </button>
          </div>

          <div class="sr-objective-source">
            <!-- Switch Prévision/Ventes masqué (objectiveSource forcé 'forecast').
                 v-if="false" au lieu de suppression : mode Ventes reste fonctionnel
                 si réactivé plus tard (remettre v-if ou supprimer). -->
            <div v-if="false" class="sr-objective-toggle" role="tablist" :aria-label="t('srObjectiveSourceLabel')">
              <button
                type="button"
                :class="{ 'is-active': objectiveSource === 'forecast' }"
                @click="objectiveSource = 'forecast'"
              >
                {{ t('srForecast') }}
              </button>
              <button
                type="button"
                :class="{ 'is-active': objectiveSource === 'sales' }"
                @click="objectiveSource = 'sales'"
              >
                {{ t('srSalesRefEvent') }}
              </button>
            </div>

            <div v-if="objectiveSource === 'sales'" class="sr-reference-event">
              <v-select
                v-model="referenceEventId"
                :items="pastEventOptions"
                item-title="label"
                item-value="id"
                density="compact"
                variant="outlined"
                hide-details
                :placeholder="t('srReferenceEventPlaceholder')"
                :loading="referenceSalesLoading"
              />
              <p v-if="referenceSalesDegraded" class="sr-objective-warning">
                {{ t('srReferenceSalesDegraded') }}
              </p>
              <p v-else-if="!pastEventOptions.length" class="sr-objective-warning">
                {{ t('srNoPastEvent') }}
              </p>
              <p class="sr-objective-hint">
                {{ t('srObjectiveSalesHint') }}
              </p>
            </div>
          </div>

          <!-- Sélection de l'évènement prédit + scénario : mode Prévision
               uniquement (en mode Ventes l'objectif vient de l'event de réf.). -->
          <RestockEventScenarioPicker
            v-if="objectiveSource === 'forecast'"
            :events="predictedEvents"
            :selected-event-ids="selectedEventIds"
            :selected-scenario-by-event-id="selectedScenarioByEventId"
            @select-event="selectEvent"
            @select-scenario="selectScenario"
          />

          <!-- Action principale au plus près de la prédiction sélectionnée. -->
          </div>
        </v-card>
      </aside>

      <main class="sr-main">
        <!-- Bandeau rouge : 1er enfant de la colonne centre (pattern EventPredict). -->
        <header class="sr-header sticky-header">
          <div class="sr-header__inner">
            <div class="sr-header__left">
              <!-- Flèche back retirée : retour via l'icône Accueil du header. -->
              <!-- Toggle STANDARD du panneau latéral (composant partagé) — desktop only :
                   l'aside filtres est masquée < 760px (config déportée dans le bottom-sheet). -->
              <WorkspacePanelToggle
                class="sr-panel-toggle--desktop"
                :open="showFilters"
                :label="t('srToggleFilters')"
                @toggle="showFilters = !showFilters"
              />
              <!-- Mobile uniquement : ouvre WorkspaceMobileToolDrawer (nav entre outils),
                   à l'image de Logistique/Analyse/Inventaire. -->
              <button
                type="button"
                class="sr-mobile-tools-trigger"
                :aria-label="t('srToolsLabel')"
                @click="showMobileToolDrawer = true"
              >
                <v-icon size="20">mdi-menu</v-icon>
              </button>
              <div class="sr-header__text">
                <div class="sr-header__title-row">
                  <h1 class="sr-header__title">{{ t('srTitle') }}</h1>
                  <button
                    v-if="canWritePlans"
                    type="button"
                    class="sr-header__new-btn"
                    :title="t('srNewOrder')"
                    :aria-label="t('srNewOrder')"
                    @click="startNewOrder"
                  ><v-icon size="18">mdi-plus</v-icon></button>
                  <RestockStorageNotice v-if="shoppingGenerated" :items="displayedUnmatchedStorage" />
                </div>
                <p class="sr-header__subtitle">
                  <!-- Nom d'espace : masqué en mobile (déjà dans l'app-bar). -->
                  <span class="sr-subtitle-space">{{ spaceLabel }}</span>
                  <span v-if="objectiveSource === 'sales' && referenceEvent">
                    · {{ t('srObjectiveSalesPrefix') }} {{ eventLabel(referenceEvent) }}
                  </span>
                  <span v-else-if="selectedEvents.length">
                    · {{ selectedEvents.length }} {{ selectedEvents.length > 1 ? t('srEventPlural') : t('srEventSingular') }}
                  </span>
                  <!-- Sélecteur « Inventaire source » (maquette 14-08). Select
                       NATIF : le bandeau est sticky, l'overlay d'un v-select y
                       est un piège de stacking (cf. bug kebab/EventDrawerShell).
                       Repli libellé seul quand aucun inventaire sauvegardé. -->
                  <span v-if="sourceInventoryOptions.length > 1" class="sr-source-inventory">
                    <!-- Libellé verbeux masqué en mobile ; icône compacte à la place. -->
                    <span class="sr-source-inventory__label">· {{ t('srSourceInventoryPrefix') }}</span>
                    <v-icon size="14" class="sr-source-inventory__icon">mdi-history</v-icon>
                    <select
                      class="sr-source-inventory-select"
                      :value="sourceInventoryEventId || ''"
                      :aria-label="t('srSourceInventoryPrefix')"
                      @change="onSourceInventoryChange($event.target.value)"
                    >
                      <option
                        v-for="opt in sourceInventoryOptions"
                        :key="opt.value || 'auto'"
                        :value="opt.value"
                      >{{ opt.value ? opt.title : `${opt.title}${previousInventoryLabel && !sourceInventoryEventId ? ` — ${previousInventoryLabel}` : ''}` }}</option>
                    </select>
                  </span>
                  <span v-else-if="previousInventoryLabel">
                    · {{ t('srSourceInventoryPrefix') }} {{ previousInventoryLabel }}
                  </span>
                </p>
              </div>
            </div>

            <div class="sr-header__right">
              <!-- Actions inline (desktop). Sur mobile elles sont regroupées dans le
                   menu ⋮ ci-dessous pour dégager le bandeau. -->
              <div class="sr-actions-inline">
                <v-btn
                  variant="outlined"
                  size="small"
                  class="sr-hbtn sr-mobile-config-btn"
                  @click="mobileConfigSheet = true"
                >
                  <v-icon size="16" class="mr-1">mdi-tune-variant</v-icon>
                  {{ t('srSettings') }}
                </v-btn>
              </div>

              <!-- Mobile uniquement : ⋮ donnant accès aux Paramètres, à l'image du ⋮ d'Analyse. -->
              <v-menu location="bottom end">
                <template #activator="{ props: moreProps }">
                  <button
                    v-bind="moreProps"
                    type="button"
                    class="sr-mobile-more-trigger"
                    :aria-label="t('srSettings')"
                  >
                    <v-icon size="20">mdi-dots-vertical</v-icon>
                  </button>
                </template>
                <v-list density="compact">
                  <v-list-item @click="mobileConfigSheet = true">
                    <template #prepend><v-icon size="18">mdi-tune-variant</v-icon></template>
                    <v-list-item-title>{{ t('srSettings') }}</v-list-item-title>
                  </v-list-item>
                </v-list>
              </v-menu>
            </div>
          </div>
          <p v-if="!canGenerate" class="sr-generate-hint">
            <v-icon size="14" class="mr-1">mdi-information-outline</v-icon>{{ cannotGenerateReason }}
          </p>
        </header>
        <!-- Onglets : Éléments à stocker, Feuille de course, Ventilation. Les deux
             derniers restent inactifs tant qu'aucune commande n'est générée/ouverte. -->
        <RestockWorkflowTabs
          :current-step="currentStep"
          :unlocked="ordersUnlocked"
          @select="onWorkflowTab"
        >
          <template #actions>
            <v-btn
              class="sr-order-action"
              color="primary"
              variant="flat"
              size="small"
              :disabled="!loadedPlanId && !canGenerate"
              :loading="previousInventoryLoading || planAutosaving"
              @click="onOrderAction"
            >
              <v-icon size="16" class="mr-1">mdi-table-plus</v-icon>
              {{ loadedPlanId || editingPlanId ? t('srUpdateOrder') : t('srGenerateRestock') }}
            </v-btn>
          </template>
        </RestockWorkflowTabs>

        <v-card v-show="currentStep === 1" variant="outlined" class="sr-panel sr-step1">
          <!-- Maquette 27/28 : titre, onglets PDV / STOCK (icône + texte, sans
               pastille) et bouton de génération sur une seule ligne. -->
          <header class="sr-panel-head s1-head">
            <h2 class="s1-sr-only">{{ t('srItemsToStock') }}</h2>
            <div class="sr-stock-tabs s1-tabs" role="tablist">
              <button
                type="button"
                class="s1-tab"
                :class="{ 's1-tab-active': stockTab === 'shops' }"
                role="tab"
                :title="t('srTabShopsToStock')"
                :aria-selected="stockTab === 'shops' ? 'true' : 'false'"
                @click="stockTab = 'shops'"
              >
                <v-icon size="20">mdi-storefront-outline</v-icon>
                {{ t('srTabShopsShort') }}
              </button>
              <button
                type="button"
                class="s1-tab"
                :class="{ 's1-tab-active': stockTab === 'storage' }"
                role="tab"
                :title="t('srTabStorageSpaces')"
                :aria-selected="stockTab === 'storage' ? 'true' : 'false'"
                @click="stockTab = 'storage'"
              >
                <v-icon size="20">mdi-warehouse</v-icon>
                {{ t('srTabStorageShort') }}
                <v-chip v-if="storageAlertCount" size="x-small" variant="tonal" color="error" class="ml-1">
                  {{ storageAlertCount }}
                </v-chip>
              </button>
            </div>
          </header>
        <!-- Échec définitif d'un chargement catalogue (après essais) : bandeau discret. -->
        <div v-if="hasCatalogFailure" class="s1-warn" role="status">
          <v-icon size="18" class="s1-warn__icon">mdi-alert-outline</v-icon>
          <span class="s1-warn__text">{{ t('srCatalogLoadWarn') }}</span>
          <v-btn
            size="small"
            variant="text"
            color="primary"
            class="s1-warn__btn"
            :loading="catalogRetrying"
            @click="retryCatalogLoad"
          >
            {{ t('srCatalogRetry') }}
          </v-btn>
        </div>

          <AppSearchBar
            v-if="stockTab === 'shops'"
            v-model="stockSearch"
            dense
            :placeholder="t('srFilterItems')"
            :clear-label="t('srClear') || 'Clear'"
          >
            <template #filters>
              <RestockFilterToggle
                :label="t('srStockFiltersToggle')"
                :expanded="stockFiltersOpen"
                :active="stockFiltersActive"
                controls-id="sr-stock-filters-row"
                @toggle="stockFiltersOpen = !stockFiltersOpen"
              />
            </template>
          </AppSearchBar>
          <div
            v-if="stockTab === 'shops' && stockFiltersOpen"
            id="sr-stock-filters-row"
            class="sr-stock-filters-row"
          >
            <RestockStockFilters
              v-model:type="stockFilterType"
              v-model:category="stockFilterCategory"
              v-model:supplier="stockFilterSupplier"
              :options="stockFilterOptions"
            />
            <RestockGlobalAdjustMenu
              :label="t('srAdjustmentShort')"
              :reset-label="t('srReset')"
              :select-all-label="t('srSelectAll')"
              :deselect-all-label="t('srDeselectAll')"
              :all-selected="allStockSelected"
              @apply="applyStockAdjustmentToAll"
              @reset="resetStockAdjustments"
              @toggle-all="toggleAllStock"
            />
          </div>

          <v-expand-transition v-if="stockTab === 'shops'">
          <div v-show="!collapsed.stock">
          <div v-if="!selectedEvents.length" class="sr-empty">
            {{ t('srSelectEventsEmpty') }}
          </div>

          <div v-else-if="filteredStockSettingsRows.length === 0" class="sr-empty">
            {{ t('srNoStockNeed') }}
          </div>

          <template v-else>
          <div class="sr-settings-list">
            <div
              v-for="item in filteredStockSettingsRows"
              :key="item.itemKey"
              class="sr-setting-row"
              :style="isStockSelected(item.itemKey) ? '' : 'opacity:0.5'"
            >
              <label class="sr-include-toggle" :title="t('srIncludeItem')">
                <input
                  type="checkbox"
                  :checked="isStockSelected(item.itemKey)"
                  :aria-label="t('srIncludeItem')"
                  @change="setStockSelected(item.itemKey, $event.target.checked)"
                />
              </label>
              <div class="sr-setting-info">
                <strong>{{ item.itemName }}</strong>
                <div class="sr-setting-meta">
                  <!-- fiche 314-01 — Item Supplier Name : fournisseur résolu par
                       la MÊME cascade que la feuille de course ; crayon = édition
                       du Market Price sans quitter l'écran (permission requise). -->
                  <span
                    v-if="(supplierInfoByItem[item.itemKey] || {}).supplierName"
                    class="sr-setting-supplier"
                    :title="t('srSupplierLabel')"
                  >
                    <v-icon size="12">mdi-truck-outline</v-icon>
                    {{ supplierInfoByItem[item.itemKey].supplierName }}
                    <button
                      v-if="canEditMarketPrices && supplierInfoByItem[item.itemKey].marketPriceRow"
                      type="button"
                      class="sr-supplier-edit-btn"
                      :title="t('srSupplierEdit')"
                      :aria-label="t('srSupplierEdit')"
                      @click.stop="openSupplierEdit(supplierInfoByItem[item.itemKey].marketPriceRow)"
                    ><v-icon size="13">mdi-pencil-outline</v-icon></button>
                  </span>
                </div>
                <div v-if="item.recipeComponents.length" class="sr-recipe-inline">
                  <span class="sr-recipe-label">
                    <v-icon size="13">mdi-source-branch</v-icon>
                    {{ t('srCompositionLabel') }}
                  </span>
                  <span
                    v-for="component in item.recipeComponents"
                    :key="component.key"
                    class="sr-recipe-part"
                  >
                    {{ component.name }}
                    <em v-if="component.quantity">× {{ component.quantity }}{{ component.unit ? ` ${component.unit}` : '' }}</em>
                  </span>
                </div>
              </div>

                <div v-if="stockOutcomeByItem[item.itemKey] && !previousInventoryLoading" class="s1-order">
                  <span class="sr-value sr-value-buy">
                    <span class="sr-value-label">{{ t('srBreakdownToOrder') }}{{ t('srLabelColon') }}</span>
                    <strong v-value-pulse="(buyInfoByItem[item.itemKey] || {}).main" class="sr-value-num" :class="{ 'sr-value-ok': (buyInfoByItem[item.itemKey] || {}).covered, 'sr-value-dash': (buyInfoByItem[item.itemKey] || {}).unknown }">{{ (buyInfoByItem[item.itemKey] || {}).main }}</strong>
                  </span>
                  <v-tooltip location="bottom" max-width="320">
                    <template #activator="{ props: helpProps }">
                      <v-icon
                        v-bind="helpProps"
                        size="14"
                        class="sr-values-help"
                        tabindex="0"
                        :aria-label="t('srValuesHelpTitle')"
                      >mdi-information-outline</v-icon>
                    </template>
                    <div class="sr-values-help-body">
                      <p><strong>{{ t('srBreakdownPredict') }}</strong> : {{ t('srHelpPredict') }}</p>
                      <p><strong>{{ t('srBreakdownRemaining') }}</strong> : {{ t('srHelpRemaining') }}</p>
                      <p><strong>{{ t('srBreakdownRequired') }}</strong> : {{ t('srHelpRequired') }}</p>
                      <p><strong>{{ t('srBreakdownToOrder') }}</strong> : {{ t('srHelpToOrder') }}</p>
                      <p v-if="(buyInfoByItem[item.itemKey] || {}).sub" class="sr-values-help-detail">{{ buyInfoByItem[item.itemKey].sub }}</p>
                    </div>
                  </v-tooltip>
                </div>

              <div class="sr-slider-wrap">
                <label class="sr-slider-label">
                  <span class="s1-sr-only">{{ t('srAdjustNeedLabel') }}{{ t('srLabelColon') }}</span>
                  <strong class="sr-slider-pct">{{ isStockAdjustmentMixed(item.itemKey) ? t('srMixed') : stockAdjustment(item.itemKey) + '%' }}</strong>
                </label>
                <div class="sr-slider-row sr-slider-row--pdv">
                  <input
                    type="range"
                    min="0"
                    :max="Math.max(200, stockAdjustment(item.itemKey))"
                    step="5"
                    :value="stockAdjustment(item.itemKey)"
                    class="sr-slider"
                    :style="{ '--sr-fill': stockSliderFill(item.itemKey) }"
                    :aria-label="t('srAdjustNeedLabel')"
                    @input="setStockAdjustment(item.itemKey, $event.target.value)"
                  />
                  <!-- Chantier 388 : répartition par PDV, drawer à gauche (même
                       bouton que la vue article d'Event Predict). -->
                  <button
                    v-if="canOpenStockShops(item.itemKey)"
                    type="button"
                    class="sr-supplier-edit-btn"
                    :title="t('srShopsDrawerOpen')"
                    :aria-label="t('srShopsDrawerOpen')"
                    @click.stop="openStockShops(item.itemKey)"
                  ><v-icon size="20">mdi-dock-left</v-icon></button>
                </div>
              </div>

              <!-- Lot 4 (JLH) — les 4 valeurs sur UNE ligne, sous le nom et le
                   curseur. Le bloc « prédit → ajusté » a disparu : il convertissait
                   le besoin TOTAL en colis (« 12 pack ») juste à côté de l'achat
                   réel (« 2 pack »), deux comptages contradictoires. Toute
                   l'explication (règle du colis, vrac) vit dans l'infobulle. -->
              <div v-if="previousInventoryLoading" class="sr-values sr-values-loading">
                {{ t('srBreakdownLoading') }}
              </div>
              <div v-else-if="stockOutcomeByItem[item.itemKey]" class="sr-values">
                <!-- Stock tampon PDV : « Stock Tampon » remplace « Prédit » quand la
                     prévision est nulle, s'ajoute à côté sinon. Même quantité que
                     celle du calcul (targetWithBuffer), en unités de base. -->
                <span v-if="!hasPdvBuffer(item.itemKey) || stockPredicted(item) > 0" class="sr-value">
                  <span class="sr-value-label">{{ t('srBreakdownPredict') }}</span>
                  <strong class="sr-value-num">{{ formatLooseQuantity(stockPredicted(item), item.unit) }}</strong>
                </span>
                <span v-if="hasPdvBuffer(item.itemKey)" class="sr-value sr-value-buffer">
                  <span class="sr-value-label">{{ t('storageBuffer') }}</span>
                  <strong class="sr-value-num">{{ bufferText(stockBufferByItem[item.itemKey], { name: item.itemName, marketPriceId: item.marketPriceId }, item.unit) }}</strong>
                </span>
                <span class="sr-value">
                  <span class="sr-value-label">{{ t('srBreakdownRemaining') }}</span>
                  <strong class="sr-value-num">{{ formatLooseQuantity(stockOutcomeByItem[item.itemKey].remainingQuantity, item.unit) }}</strong>
                </span>
                <span class="sr-value">
                  <!-- Manque RÉEL (gap), calculé par PdV puis sommé — jamais la
                       cible brute : avec 252 en inventaire pour 45 de besoin,
                       afficher 45 ici se lisait comme une contradiction. -->
                  <span class="sr-value-label">{{ t('srBreakdownRequired') }}</span>
                  <strong class="sr-value-num" :class="{ 'sr-value-ok': !(stockOutcomeByItem[item.itemKey].gap > 0) }">{{ formatLooseQuantity(stockOutcomeByItem[item.itemKey].gap, item.unit) }}</strong>
                </span>
              </div>

            </div>
          </div>
          </template>
          </div>
          </v-expand-transition>

          <!-- fiche 314-01 — onglet ESPACES DE STOCKAGE : par réserve (élément
               Storage du Builder), lignes = stock tampon (section Inventaire du
               3D Builder, lecture seule ici) vs restant compté ; nécessaire =
               max(0, tampon − restant), ajustable jusqu'à 5× le tampon. -->
          <v-expand-transition v-else>
          <div v-show="!collapsed.stock">
          <div v-if="!selectedEvents.length" class="sr-empty">
            {{ t('srSelectEventsEmpty') }}
          </div>
          <div v-else-if="storageInventoryFirstLoad" class="sr-empty">
            {{ t('srBreakdownLoading') }}
          </div>
          <div v-else-if="storageRestockGroups.length === 0" class="sr-empty">
            {{ t('srStorageEmpty') }}
          </div>
          <template v-else>
            <!-- « Ajustement Global » (maquette) : % appliqué aux lignes SANS
                 réglage individuel (précédence individuelle). Case décochée →
                 curseur inerte, retour au défaut 100 %. Storage seulement — le
                 PDV garde ses presets 80/100/120. -->
            <div class="sr-storage-global">
              <label class="sr-storage-global-check">
                <input
                  type="checkbox"
                  :checked="storageGlobalEnabled"
                  @change="toggleStorageGlobal($event.target.checked)"
                />
                {{ t('srStorageGlobalAdjust') }}
              </label>
              <div class="sr-slider-row sr-storage-global-slider">
                <input
                  type="range"
                  min="0"
                  :max="Math.max(200, storageGlobalPercent)"
                  step="1"
                  :value="storageGlobalPercent"
                  class="sr-slider"
                  :disabled="!storageGlobalEnabled"
                  :aria-label="t('srStorageGlobalEnable')"
                  :title="t('srStorageGlobalEnable')"
                  @input="setStorageGlobalPercent($event.target.value)"
                />
                <span class="sr-slider-value sr-value-input-wrap">
                  <NumberField
                    :model-value="storageGlobalPercent"
                    :decimals="0"
                    :min="0"
                    :disabled="!storageGlobalEnabled"
                    :aria-label="t('srStorageGlobalEnable')"
                    class="sr-value-input"
                    @change="(v) => commitPercentIfChanged(v, storageGlobalPercent, (n) => setStorageGlobalPercent(n))"
                  />%
                </span>
                <button
                  v-if="storageGlobalPercent !== 100"
                  type="button"
                  class="sr-inline-btn"
                  @click="resetStorageGlobal"
                >{{ t('srReset') }}</button>
              </div>
            </div>
            <div
              v-for="group in circuitStorageGroups"
              :key="group.elementId"
              class="sr-storage-group"
            >
              <h3 class="sr-storage-group-title">
                <v-icon size="16">mdi-warehouse</v-icon>
                {{ group.elementName }}
                <v-chip size="x-small" variant="tonal" color="grey">
                  {{ group.rows.length }} {{ group.rows.length > 1 ? t('srItemPlural') : t('srItemSingular') }}
                </v-chip>
              </h3>
              <div v-if="!group.rows.length" class="sr-empty sr-storage-empty">
                {{ t('srStorageNoBuffer') }}
                <v-btn
                  class="sr-storage-configure"
                  variant="outlined"
                  size="small"
                  prepend-icon="mdi-tune-variant"
                  @click="openStorageBuffers(group)"
                >{{ t('srStorageConfigure') }}</v-btn>
              </div>
              <!-- Carte d'une ligne de stockage : même gabarit que la carte PDV (retour Bertrand
                   « Reprendre le design de l'onglet PDV »). Case décochée = ligne à 0 %. -->
              <div
                v-for="row in group.rows"
                :key="row.key"
                class="sr-setting-row"
                :style="row.percent > 0 ? '' : 'opacity:0.5'"
              >
                <label class="sr-include-toggle" :title="t('srIncludeItem')">
                  <input
                    type="checkbox"
                    :checked="row.percent > 0"
                    :aria-label="t('srIncludeItem')"
                    @change="setStorageIncluded(row.key, $event.target.checked)"
                  />
                </label>
                <div class="sr-setting-info">
                  <strong>{{ row.name }}</strong>
                  <div class="sr-setting-meta">
                    <span
                      v-if="(storageSupplierByKey[row.key] || {}).supplierName"
                      class="sr-setting-supplier"
                      :title="t('srSupplierLabel')"
                    >
                      <v-icon size="12">mdi-truck-outline</v-icon>
                      {{ storageSupplierByKey[row.key].supplierName }}
                      <button
                        v-if="canEditMarketPrices && storageSupplierByKey[row.key].marketPriceRow"
                        type="button"
                        class="sr-supplier-edit-btn"
                        :title="t('srSupplierEdit')"
                        :aria-label="t('srSupplierEdit')"
                        @click.stop="openSupplierEdit(storageSupplierByKey[row.key].marketPriceRow)"
                      ><v-icon size="13">mdi-pencil-outline</v-icon></button>
                    </span>
                    <span v-if="row.nearMax" class="sr-storage-alert sr-storage-alert--max">
                      <v-icon size="13">mdi-alert-outline</v-icon> {{ t('srStorageNearMax') }}
                    </span>
                  </div>
                </div>

                <div class="s1-order">
                  <span class="sr-value sr-value-buy">
                    <span class="sr-value-label">{{ t('srBreakdownToOrder') }}{{ t('srLabelColon') }}</span>
                    <strong class="sr-value-num" :class="{ 'sr-value-ok': (storageBuyInfoByKey[row.key] || {}).covered }">{{ (storageBuyInfoByKey[row.key] || {}).main }}</strong>
                  </span>
                  <v-tooltip location="bottom" max-width="320">
                    <template #activator="{ props: helpProps }">
                      <v-icon
                        v-bind="helpProps"
                        size="14"
                        class="sr-values-help"
                        tabindex="0"
                        :aria-label="t('srValuesHelpTitle')"
                      >mdi-information-outline</v-icon>
                    </template>
                    <div class="sr-values-help-body">
                      <p><strong>{{ t('srStorageBuffer') }}</strong> : {{ storageBufferText(row) }}</p>
                      <p v-if="storagePackFormat(row)">{{ storagePackFormat(row) }}</p>
                      <p v-if="(storageBuyInfoByKey[row.key] || {}).sub" class="sr-values-help-detail">{{ storageBuyInfoByKey[row.key].sub }}</p>
                    </div>
                  </v-tooltip>
                </div>

                <div class="sr-slider-wrap">
                  <label class="sr-slider-label">
                    <span class="s1-sr-only">{{ t('srStorageAdjustLabel') }}{{ t('srLabelColon') }}</span>
                    <strong class="sr-slider-pct">{{ row.percent }}%</strong>
                  </label>
                  <div class="sr-slider-row sr-slider-row--pdv">
                    <input
                      type="range"
                      min="0"
                      :max="Math.max(200, row.percent)"
                      step="5"
                      :value="row.percent"
                      class="sr-slider"
                      :aria-label="t('srStorageAdjustLabel')"
                      @input="setStoragePercent(row.key, $event.target.value)"
                    />
                    <!-- Drawer Stockage du produit (même place que le bouton de répartition PDV). -->
                    <button
                      type="button"
                      class="sr-supplier-edit-btn"
                      :title="t('srStorageSpotsOpen')"
                      :aria-label="t('srStorageSpotsOpen')"
                      @click.stop="openStorageSpots({ name: row.name, marketPriceId: row.marketPriceId || '', reference: row.name })"
                    ><v-icon size="20">mdi-tune-variant</v-icon></button>
                  </div>
                </div>

                <div class="sr-values">
                  <span class="sr-value sr-value-buffer">
                    <span class="sr-value-label">{{ t('storageBuffer') }}</span>
                    <strong class="sr-value-num">{{ storageBufferText(row) }}</strong>
                  </span>
                  <span class="sr-value">
                    <span class="sr-value-label">{{ t('srBreakdownRemaining') }}</span>
                    <strong class="sr-value-num">{{ formatLooseQuantity(row.remaining, row.unit) }}</strong>
                  </span>
                  <span class="sr-value">
                    <span class="sr-value-label">{{ row.drawn > 0 ? t('srCircuitRequiredAfterDraw') : t('srBreakdownRequired') }}</span>
                    <strong class="sr-value-num" :class="{ 'sr-value-ok': !(row.required > 0) }">{{ formatLooseQuantity(row.required, row.unit) }}</strong>
                  </span>
                  <!-- Circuit : ce que les PDV prélèvent dans cette réserve (rien quand 0). -->
                  <span v-if="row.drawn > 0" class="sr-value" data-test="storage-drawn">
                    <span class="sr-value-label">{{ t('srCircuitDrawnForShops') }}{{ t('srLabelColon') }}</span>
                    <strong v-value-pulse="row.drawn" class="sr-value-num">{{ formatLooseQuantity(row.drawn, row.unit) }}</strong>
                  </span>
                </div>
              </div>
            </div>
          </template>
          </div>
          </v-expand-transition>
          <RestockStorageBuffersDrawer
            v-model="storageBuffersOpen"
            :space-id="storageSpaceId"
            :space-name="currentSpace?.name || ''"
            :element-id="storageBuffersTarget?.elementId || ''"
            :storage-name="storageBuffersTarget?.name || ''"
            @closed="onStorageSpotsClosed"
          />
          <RestockStorageSpotsDrawer
            v-model="storageSpotsOpen"
            :product="storageSpotsProduct"
            :space-id="storageSpaceId"
            :space-name="currentSpace?.name || ''"
            @closed="onStorageSpotsClosed"
          />

          <!-- Assistant, pied d'étape 1 : sticky à l'écran. -->
          <footer class="sr-wizard-nav sr-wizard-nav-grid">
            <span class="sr-wizard-nav-side" aria-hidden="true" />
            <span class="sr-wizard-nav-side" aria-hidden="true" />
            <div class="sr-wizard-nav-end">
              <p v-if="!canGenerate" class="sr-wizard-nav-hint">
                <v-icon size="14" class="mr-1">mdi-information-outline</v-icon>{{ cannotGenerateReason }}
              </p>
            </div>
          </footer>
        </v-card>

        <v-card v-show="currentStep === 2" variant="outlined" class="sr-panel sr-step2">
          <header class="sr-panel-head sr-panel-head-actions">
            <div
              class="sr-panel-title"
              role="button"
              tabindex="0"
              :aria-expanded="!collapsed.restock"
              @click="collapsed.restock = !collapsed.restock"
              @keydown.enter.space.prevent="collapsed.restock = !collapsed.restock"
            >
              <v-icon size="20" class="sr-collapse-icon">{{ collapsed.restock ? 'mdi-chevron-right' : 'mdi-chevron-down' }}</v-icon>
              <div>
                <h2>{{ t('srRestockTable') }}</h2>
                <p>{{ t('srRestockTableDesc') }}</p>
              </div>
              <span class="sr-badges">
                <template v-if="restockGenerated">
                  <span class="sr-pill" :class="restockRows.length ? 'sr-pill--orange' : 'sr-pill--grey'">
                    {{ restockRows.length }} {{ t('srToDeposit') }}
                  </span>
                  <span
                    v-if="restockRows.length"
                    class="sr-pill"
                    :class="confirmedRestockCount === restockRows.length ? 'sr-pill--green' : 'sr-pill--grey'"
                  >
                    {{ confirmedRestockCount }}/{{ restockRows.length }} {{ t('srConfirmed') }}
                  </span>
                </template>
                <span v-else class="sr-pill sr-pill--grey">{{ t('srNotGenerated') }}</span>
              </span>
            </div>
          </header>
          <AppSearchBar
            v-model="restockSearch"
            dense
            :placeholder="t('srFilterShopItem')"
            :clear-label="t('srClear') || 'Clear'"
          >
            <template #filters>
              <!-- Bascule « Par shop / Par item » MASQUÉE (demande JLH 2026-08-04) :
                   la vue « Par shop » est buggée (split « Non rattachés au menu —
                   à remapper » qui bascule des PdV entiers en rouge, cf. la section
                   plus bas). Le réarmement ne sert donc plus que la vue « Par item ».
                   Le rendu « Par shop » est conservé mais inaccessible : réactiver =
                   restaurer ce segmented + le défaut `restockViewMode`. -->
              <v-select
                v-if="restockEventOptions.length > 1"
                v-model="restockEventFilter"
                class="sr-event-filter"
                :items="restockEventOptions"
                item-title="label"
                item-value="id"
                density="compact"
                variant="outlined"
                hide-details
                clearable
                :placeholder="t('srFilterByEventPlaceholder')"
              />
            </template>
          </AppSearchBar>

          <v-expand-transition>
          <div v-show="!collapsed.restock">
          <div v-if="!restockGenerated" class="sr-empty">
            {{ t('srGenerateRestockHint') }}
          </div>

          <div v-else-if="restockRows.length === 0" class="sr-empty">
            {{ t('srNoElementToDeposit') }}
          </div>

          <div v-if="restockGenerated && restockRows.length" class="sr-progress-wrap">
            <div class="sr-progress-head">
              <strong>{{ confirmedRestockCount }}/{{ restockRows.length }} {{ t('srConfirmed') }}</strong>
              <span>{{ Math.round(restockCompletionRatio * 100) }}%</span>
            </div>
            <div class="sr-progress-track" role="progressbar" :aria-valuenow="Math.round(restockCompletionRatio * 100)" aria-valuemin="0" aria-valuemax="100">
              <span class="sr-progress-fill" :style="{ width: `${Math.round(restockCompletionRatio * 100)}%` }" />
            </div>
            <div class="sr-inline-actions">
              <button type="button" class="sr-inline-btn" @click="markAllVisibleRestocked(true)">{{ t('srConfirmAll') }}</button>
              <button type="button" class="sr-inline-btn" @click="markAllVisibleRestocked(false)">{{ t('srUncheckAll') }}</button>
              <button type="button" class="sr-inline-btn" @click="exportRestockCsv">{{ t('srExportCsv') }}</button>
            </div>
          </div>

          <!-- Vue « Par shop » — INACCESSIBLE depuis l'UI (bascule masquée plus haut,
               `restockViewMode` forcé à 'item'). Conservée telle quelle : le split
               « non rattachés » qu'elle porte doit être corrigé avant réactivation. -->
          <div
            v-if="restockGenerated && restockRows.length && restockViewMode === 'shop'"
            class="sr-table-groups"
          >
            <section
              v-for="group in pagedRestockGroups"
              :key="group.shopId"
              class="sr-table-group"
            >
              <header class="sr-group-head">
                <h3>{{ group.shopName }}</h3>
                <span>{{ group.assigned.length + group.unmapped.length }} {{ (group.assigned.length + group.unmapped.length) > 1 ? t('srItemPlural') : t('srItemSingular') }}</span>
              </header>
              <table v-if="group.assigned.length" class="sr-table sr-restock-table">
                <thead>
                  <tr>
                    <th>{{ t('srColItem') }}</th>
                    <th>{{ t('srColTarget') }}</th>
                    <th>{{ t('srColRemaining') }}</th>
                    <th>{{ t('srColToDeposit') }}</th>
                    <th>{{ t('srColConfirmed') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="row in group.assigned"
                    :key="row.rowKey"
                    :class="{ 'sr-row-confirmed': isRestocked(row.rowKey) }"
                  >
                    <td :data-label="t('srColItem')">
                      <strong>{{ row.itemName }}</strong>
                      <span v-if="(row.sourceBreakdown || []).length < 2"><template v-if="row.sources && row.sources.length">{{ t('srUsedIn') }} </template>{{ sourceSummary(row) }}</span>
                      <ul v-else class="sr-source-breakdown">
                        <li class="sr-source-breakdown-head"><span>{{ t('srUsedIn') }}</span></li>
                        <li v-for="source in row.sourceBreakdown || []" :key="source.key">
                          <span>{{ source.name }}</span>
                          <span :title="t('srColTarget')">{{ formatLooseQuantity(source.quantity, row.unit) }}</span>
                        </li>
                      </ul>
                    </td>
                    <td :data-label="t('srColTarget')">{{ formatLooseQuantity(row.targetQuantity, row.unit) }}</td>
                    <td :data-label="t('srColRemaining')">{{ formatLooseQuantity(row.remainingQuantity, row.unit) }}</td>
                    <td :data-label="t('srColToDeposit')" class="sr-strong">
                      <!-- Ligne 1 : quantité et infobulle côte à côte (le
                           conditionnement détaillé passe en ligne 2). Sur un plan
                           chargé la quantité est corrigeable (décision 5) — la
                           feuille de course se rejoue sur les coefficients figés. -->
                      <span class="sr-deposit-main">
                        <span v-if="loadedPlanId" class="sr-deposit-edit">
                          <!-- Saisie en PAQUETS dès que le conditionnement se
                               résout (on ne dépose pas 1,2 sac) ; l'override reste
                               stocké en unités pour tout l'aval. -->
                          <NumberField
                            :model-value="depositFieldValue(row)"
                            :min="0"
                            :decimals="depositPackSize(row) ? 0 : 2"
                            :step="depositPackSize(row) ? 1 : null"
                            :disabled="!canWritePlans"
                            :aria-label="depositPackSize(row) ? t('srDepositPackAria') : t('srColToDeposit')"
                            class="sr-deposit-field"
                            @update:model-value="setLineOverridePacks(row, $event)"
                          />
                          <span v-if="depositPackSize(row)">{{ depositPackLabel(row) }}</span>
                          <v-icon
                            v-if="row.edited"
                            size="12"
                            class="sr-deposit-edited"
                            :title="t('srPlanLineEdited')"
                          >mdi-pencil</v-icon>
                        </span>
                        <template v-else>{{ formatRestockQuantity(row) }}</template>
                        <v-tooltip v-if="depositHelp(row)" location="bottom" max-width="300">
                          <template #activator="{ props: depositProps }">
                            <v-icon
                              v-bind="depositProps"
                              size="13"
                              class="sr-deposit-help"
                              tabindex="0"
                              :aria-label="t('srDepositHelpTitle')"
                            >mdi-information-outline</v-icon>
                          </template>
                          <div class="sr-values-help-body">{{ depositHelp(row) }}</div>
                        </v-tooltip>
                      </span>
                      <span v-if="depositPackCount(row) != null" class="sr-deposit-sub">{{ depositPackDetail(row) }}</span>
                    </td>
                    <td :data-label="t('srColConfirmed')">
                      <button
                        type="button"
                        class="sr-confirm-btn"
                        :class="{ 'is-confirmed': isRestocked(row.rowKey) }"
                        :aria-pressed="isRestocked(row.rowKey)"
                        :title="isRestocked(row.rowKey) ? t('srUndoConfirmRow') : t('srConfirmRow')"
                        @click="setRestocked(row.rowKey, !isRestocked(row.rowKey))"
                      >
                        <v-icon size="14">{{ isRestocked(row.rowKey) ? 'mdi-check' : 'mdi-check-circle-outline' }}</v-icon>
                        {{ isRestocked(row.rowKey) ? t('srConfirmedRow') : t('srConfirmRow') }}
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
              <!-- Non rattachés au menu du PDV (vendus mais non assignés) -->
              <template v-if="group.unmapped.length">
                <div
                  class="sr-unmapped-header"
                  role="button"
                  tabindex="0"
                  @click="toggleRestockUnmapped(group.shopId)"
                  @keyup.enter="toggleRestockUnmapped(group.shopId)"
                >
                  <v-icon size="16">{{ restockUnmappedOpen[group.shopId] ? 'mdi-chevron-down' : 'mdi-chevron-right' }}</v-icon>
                  <span>Non rattachés au menu — à remapper ({{ group.unmapped.length }})</span>
                </div>
                <table v-if="restockUnmappedOpen[group.shopId]" class="sr-table sr-restock-table sr-table-unmapped">
                  <thead>
                    <tr>
                      <th>{{ t('srColItem') }}</th>
                      <th>{{ t('srColTarget') }}</th>
                      <th>{{ t('srColRemaining') }}</th>
                      <th>{{ t('srColToDeposit') }}</th>
                      <th>{{ t('srColConfirmed') }}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr
                      v-for="row in group.unmapped"
                      :key="row.rowKey"
                      class="sr-row-unmapped"
                      :class="{ 'sr-row-confirmed': isRestocked(row.rowKey) }"
                    >
                      <td :data-label="t('srColItem')">
                        <strong>{{ row.itemName }}</strong>
                        <span class="sr-unmapped-badge">non mappé</span>
                        <span v-if="(row.sourceBreakdown || []).length < 2"><template v-if="row.sources && row.sources.length">{{ t('srUsedIn') }} </template>{{ sourceSummary(row) }}</span>
                        <ul v-else class="sr-source-breakdown">
                          <li class="sr-source-breakdown-head"><span>{{ t('srUsedIn') }}</span></li>
                          <li v-for="source in row.sourceBreakdown || []" :key="source.key">
                            <span>{{ source.name }}</span>
                            <span :title="t('srColTarget')">{{ formatLooseQuantity(source.quantity, row.unit) }}</span>
                          </li>
                        </ul>
                      </td>
                      <td :data-label="t('srColTarget')">{{ formatLooseQuantity(row.targetQuantity, row.unit) }}</td>
                      <td :data-label="t('srColRemaining')">{{ formatLooseQuantity(row.remainingQuantity, row.unit) }}</td>
                      <td :data-label="t('srColToDeposit')" class="sr-strong">
                      <!-- Ligne 1 : quantité et infobulle côte à côte (le
                           conditionnement détaillé passe en ligne 2). Sur un plan
                           chargé la quantité est corrigeable (décision 5) — la
                           feuille de course se rejoue sur les coefficients figés. -->
                      <span class="sr-deposit-main">
                        <span v-if="loadedPlanId" class="sr-deposit-edit">
                          <!-- Saisie en PAQUETS dès que le conditionnement se
                               résout (on ne dépose pas 1,2 sac) ; l'override reste
                               stocké en unités pour tout l'aval. -->
                          <NumberField
                            :model-value="depositFieldValue(row)"
                            :min="0"
                            :decimals="depositPackSize(row) ? 0 : 2"
                            :step="depositPackSize(row) ? 1 : null"
                            :disabled="!canWritePlans"
                            :aria-label="depositPackSize(row) ? t('srDepositPackAria') : t('srColToDeposit')"
                            class="sr-deposit-field"
                            @update:model-value="setLineOverridePacks(row, $event)"
                          />
                          <span v-if="depositPackSize(row)">{{ depositPackLabel(row) }}</span>
                          <v-icon
                            v-if="row.edited"
                            size="12"
                            class="sr-deposit-edited"
                            :title="t('srPlanLineEdited')"
                          >mdi-pencil</v-icon>
                        </span>
                        <template v-else>{{ formatRestockQuantity(row) }}</template>
                        <v-tooltip v-if="depositHelp(row)" location="bottom" max-width="300">
                          <template #activator="{ props: depositProps }">
                            <v-icon
                              v-bind="depositProps"
                              size="13"
                              class="sr-deposit-help"
                              tabindex="0"
                              :aria-label="t('srDepositHelpTitle')"
                            >mdi-information-outline</v-icon>
                          </template>
                          <div class="sr-values-help-body">{{ depositHelp(row) }}</div>
                        </v-tooltip>
                      </span>
                      <span v-if="depositPackCount(row) != null" class="sr-deposit-sub">{{ depositPackDetail(row) }}</span>
                    </td>
                      <td :data-label="t('srColConfirmed')">
                        <button
                          type="button"
                          class="sr-confirm-btn"
                          :class="{ 'is-confirmed': isRestocked(row.rowKey) }"
                          :aria-pressed="isRestocked(row.rowKey)"
                          :title="isRestocked(row.rowKey) ? t('srUndoConfirmRow') : t('srConfirmRow')"
                          @click="setRestocked(row.rowKey, !isRestocked(row.rowKey))"
                        >
                          <v-icon size="14">{{ isRestocked(row.rowKey) ? 'mdi-check' : 'mdi-check-circle-outline' }}</v-icon>
                          {{ isRestocked(row.rowKey) ? t('srConfirmedRow') : t('srConfirmRow') }}
                        </button>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </template>
            </section>
          </div>

          <div v-else-if="restockGenerated && restockRows.length" class="sr-table-groups">
            <section
              v-for="group in pagedRestockGroups"
              :key="group.itemKey"
              class="sr-table-group"
            >
              <header class="sr-group-head">
                <div>
                  <h3>{{ group.itemName }}</h3>
                  <!-- Référence d'achat (colonne Supplier item du Market Price
                       résolu) — réunion Bertrand 2026-08-19. Absente → rien. -->
                  <span
                    v-if="marketPriceRefFor(group)"
                    class="sr-group-ref"
                  >{{ t('srMarketRef') }} {{ marketPriceRefFor(group) }}</span>
                  <span
                    v-if="(group.sourceBreakdown || []).length < 2 && groupSourceSummary(group)"
                    class="sr-group-ref"
                  >{{ t('srUsedIn') }} {{ groupSourceSummary(group) }}</span>
                  <ul v-else-if="(group.sourceBreakdown || []).length >= 2" class="sr-source-breakdown">
                    <li class="sr-source-breakdown-head"><span>{{ t('srUsedIn') }}</span></li>
                    <li v-for="source in group.sourceBreakdown || []" :key="source.key">
                      <span>{{ source.name }}</span>
                      <span :title="t('srColTarget')">{{ formatLooseQuantity(source.quantity, source.unit) }}</span>
                    </li>
                  </ul>
                </div>
                <div class="sr-group-head-end">
                  <!-- Total de PAQUETS du groupe, tous PdV (« 77 Packs de 4 ») —
                       réunion Bertrand 2026-08-19. Sur SA propre ligne, au-dessus
                       du compteur de PdV et de « Tout confirmer » (retour JLH) :
                       c'est la quantité à préparer, pas une action.
                       Conditionnement non résolu → pas de chip. -->
                  <span
                    v-if="groupPackTotal(group) != null"
                    class="sr-pill sr-pill--red"
                  >{{ groupPackTotalLabel(group) }}</span>
                  <div class="sr-group-head-actions">
                    <span>{{ group.rows.length }} {{ group.rows.length > 1 ? t('srShopPlural') : t('srShopSingular') }}</span>
                  </div>
                </div>
              </header>
              <table class="sr-table sr-restock-table">
                <thead>
                  <tr>
                    <th>{{ t('srColShop') }}</th>
                    <th>{{ t('srColTarget') }}</th>
                    <th>{{ t('srColRemaining') }}</th>
                    <th>{{ t('srColToDeposit') }}</th>
                    <th>{{ t('srColConfirmed') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="row in group.rows"
                    :key="row.rowKey"
                    :class="{ 'sr-row-confirmed': isRestocked(row.rowKey) }"
                  >
                    <td :data-label="t('srColShop')">
                      <strong>{{ row.shopName }}</strong>
                      <span>{{ row.eventNames.join(', ') }}</span>
                    </td>
                    <td :data-label="t('srColTarget')">{{ formatLooseQuantity(row.targetQuantity, row.unit) }}</td>
                    <td :data-label="t('srColRemaining')">{{ formatLooseQuantity(row.remainingQuantity, row.unit) }}</td>
                    <td :data-label="t('srColToDeposit')" class="sr-strong">
                      <!-- Ligne 1 : quantité et infobulle côte à côte (le
                           conditionnement détaillé passe en ligne 2). Sur un plan
                           chargé la quantité est corrigeable (décision 5) — la
                           feuille de course se rejoue sur les coefficients figés. -->
                      <span class="sr-deposit-main">
                        <span v-if="loadedPlanId" class="sr-deposit-edit">
                          <!-- Saisie en PAQUETS dès que le conditionnement se
                               résout (on ne dépose pas 1,2 sac) ; l'override reste
                               stocké en unités pour tout l'aval. -->
                          <NumberField
                            :model-value="depositFieldValue(row)"
                            :min="0"
                            :decimals="depositPackSize(row) ? 0 : 2"
                            :step="depositPackSize(row) ? 1 : null"
                            :disabled="!canWritePlans"
                            :aria-label="depositPackSize(row) ? t('srDepositPackAria') : t('srColToDeposit')"
                            class="sr-deposit-field"
                            @update:model-value="setLineOverridePacks(row, $event)"
                          />
                          <span v-if="depositPackSize(row)">{{ depositPackLabel(row) }}</span>
                          <v-icon
                            v-if="row.edited"
                            size="12"
                            class="sr-deposit-edited"
                            :title="t('srPlanLineEdited')"
                          >mdi-pencil</v-icon>
                        </span>
                        <template v-else>{{ formatRestockQuantity(row) }}</template>
                        <v-tooltip v-if="depositHelp(row)" location="bottom" max-width="300">
                          <template #activator="{ props: depositProps }">
                            <v-icon
                              v-bind="depositProps"
                              size="13"
                              class="sr-deposit-help"
                              tabindex="0"
                              :aria-label="t('srDepositHelpTitle')"
                            >mdi-information-outline</v-icon>
                          </template>
                          <div class="sr-values-help-body">{{ depositHelp(row) }}</div>
                        </v-tooltip>
                      </span>
                      <span v-if="depositPackCount(row) != null" class="sr-deposit-sub">{{ depositPackDetail(row) }}</span>
                    </td>
                    <td :data-label="t('srColConfirmed')">
                      <button
                        type="button"
                        class="sr-confirm-btn"
                        :class="{ 'is-confirmed': isRestocked(row.rowKey) }"
                        :aria-pressed="isRestocked(row.rowKey)"
                        :title="isRestocked(row.rowKey) ? t('srUndoConfirmRow') : t('srConfirmRow')"
                        @click="setRestocked(row.rowKey, !isRestocked(row.rowKey))"
                      >
                        <v-icon size="14">{{ isRestocked(row.rowKey) ? 'mdi-check' : 'mdi-check-circle-outline' }}</v-icon>
                        {{ isRestocked(row.rowKey) ? t('srConfirmedRow') : t('srConfirmRow') }}
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </section>
          </div>
          </div>
          </v-expand-transition>
          <!-- Assistant — pied d'étape 2 : sticky, précédent | pagination des
               groupes | générer la feuille. -->
          <footer class="sr-wizard-nav sr-wizard-nav-grid">
            <v-btn variant="text" @click="onWorkflowTab(1)">
              <v-icon size="16" class="mr-1">mdi-chevron-left</v-icon>
              {{ t('srPrevious') }}
            </v-btn>
            <v-pagination
              v-if="restockPageCount > 1"
              v-model="restockPage"
              :length="restockPageCount"
              :total-visible="5"
              density="compact"
              class="sr-wizard-nav-pagination"
            />
            <span v-else class="sr-wizard-nav-side" aria-hidden="true" />
            <div class="sr-wizard-nav-end">
              <p v-if="!canGenerate" class="sr-wizard-nav-hint">
                <v-icon size="14" class="mr-1">mdi-information-outline</v-icon>{{ cannotGenerateReason }}
              </p>
            </div>
          </footer>
        </v-card>

        <v-card v-show="currentStep === 3" ref="shoppingPanel" variant="outlined" class="sr-panel">
          <header class="sr-panel-head sr-panel-head-actions">
            <div
              class="sr-panel-title"
              role="button"
              tabindex="0"
              :aria-expanded="!collapsed.shopping"
              @click="collapsed.shopping = !collapsed.shopping"
              @keydown.enter.space.prevent="collapsed.shopping = !collapsed.shopping"
            >
              <v-icon size="20" class="sr-collapse-icon">{{ collapsed.shopping ? 'mdi-chevron-right' : 'mdi-chevron-down' }}</v-icon>
              <div>
                <h2>{{ t('srShoppingList') }}</h2>
                <p>{{ t('srShoppingListDesc') }}</p>
              </div>
              <span class="sr-badges">
                <template v-if="shoppingGenerated">
                  <v-chip size="x-small" variant="tonal" :color="displayedShoppingGroups.length ? 'primary' : 'grey'">
                    {{ displayedShoppingGroups.length }} {{ displayedShoppingGroups.length > 1 ? t(shoppingTab === 'components' ? 'srKitchenPlural' : 'srSupplierPlural') : t(shoppingTab === 'components' ? 'srKitchenSingular' : 'srSupplierSingular') }}
                  </v-chip>
                  <v-chip v-if="shoppingItemsCount" size="x-small" variant="tonal" color="indigo">
                    {{ shoppingItemsCount }} {{ shoppingItemsCount > 1 ? t('srArticlePlural') : t('srArticleSingular') }}
                  </v-chip>
                </template>
                <v-chip v-else size="x-small" variant="tonal" color="grey">{{ t('srNotGeneratedFem') }}</v-chip>
              </span>
            </div>
          </header>
          <AppSearchBar
            v-model="shoppingSearch"
            dense
            :placeholder="t('srFilterSupplierItem')"
            :clear-label="t('srClear') || 'Clear'"
          >
            <template #filters>
              <div class="sr-segmented">
                <button
                  type="button"
                  :class="{ active: shoppingTab === 'suppliers' && shoppingMode === 'finished' }"
                  @click="setShoppingMode('finished')"
                >
                  {{ t('srShoppingModeFinished') }}
                </button>
                <button
                  type="button"
                  :class="{ active: shoppingTab === 'suppliers' && shoppingMode === 'ingredients' }"
                  @click="setShoppingMode('ingredients')"
                >
                  {{ t('srShoppingModeIngredients') }}
                </button>
                <!-- Affichage seul : ne touche ni shoppingMode ni le plan chargé. -->
                <button
                  type="button"
                  :class="{ active: shoppingTab === 'components' }"
                  @click="openComponentsTab"
                >
                  {{ t('srShoppingModeComponents') }}
                </button>
              </div>
              <div class="sr-inline-actions">
                <button type="button" class="sr-inline-btn" :disabled="!shoppingGenerated || displayedShoppingGroups.length === 0" @click="exportShoppingCsv">
                  {{ t('srExportCsv') }}
                </button>
                <button type="button" class="sr-inline-btn" :disabled="!shoppingGenerated || displayedShoppingGroups.length === 0" @click="printShoppingList">
                  {{ t('srPrint') }}
                </button>
              </div>
            </template>
          </AppSearchBar>

          <v-expand-transition>
          <div v-show="!collapsed.shopping">
          <div v-if="!shoppingGenerated" class="sr-empty">
            {{ t('srGenerateShoppingHint') }}
          </div>

          <div v-else-if="recipesLoading && shoppingTab !== 'components'" class="sr-empty">
            <v-progress-circular indeterminate size="18" width="2" class="mr-2" />{{ t('srRecipesLoading') }}
          </div>

          <div v-else-if="displayedShoppingGroups.length === 0" class="sr-empty">
            {{ shoppingTab === 'components' ? t('srNoComponentToOrder') : shoppingMode === 'ingredients' ? t('srNoIngredientNeeded') : t('srNoPurchaseNeeded') }}
          </div>

          <div v-else class="sr-supplier-list">
            <section
              v-for="supplier in pagedShoppingGroups"
              :id="`sr-supplier-${supplier.supplierId}`"
              :key="supplier.supplierId"
              class="sr-supplier-group"
            >
              <header class="sr-supplier-head">
                <div class="sr-supplier-title">
                  <h3>{{ supplier.supplierName }}</h3>
                  <span>{{ supplier.items.length }} {{ supplier.items.length > 1 ? t('srArticlePlural') : t('srArticleSingular') }}</span>
                </div>
                <div class="sr-supplier-actions">
                  <v-btn size="x-small" variant="tonal" color="primary" @click="emailSupplier(supplier)">
                    <v-icon size="14" class="mr-1">mdi-email-outline</v-icon>
                    {{ t('srEmail') }}
                  </v-btn>
                  <v-btn
                    size="x-small"
                    variant="tonal"
                    :disabled="!supplier.supplierPhone"
                    :title="supplier.supplierPhone || t('srSupplierPhoneMissingTitle')"
                    @click="callSupplier(supplier)"
                  >
                    <v-icon size="14" class="mr-1">mdi-phone-outline</v-icon>
                    {{ t('srCall') }}
                  </v-btn>
                </div>
              </header>
              <table class="sr-table sr-shopping-table">
                <thead>
                  <tr>
                    <th>{{ t('srColItem') }}</th>
                    <th>{{ t('srColQuantityToBuy') }}</th>
                    <th>{{ t('srColShops') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="item in supplier.items" :key="item.itemKey">
                    <td :data-label="t('srColItem')">
                      <strong>{{ item.itemName }}</strong>
                      <!-- Fournisseur non défini : ouvre le drawer du Market Price
                           (même drawer qu'à l'étape 1) pour le choisir ou le créer. -->
                      <button
                        v-if="supplier.supplierUndefined && canEditMarketPrices && stockItemMetaByItem[item.itemKey]?.marketPriceRow"
                        type="button"
                        class="sr-supplier-define-btn"
                        @click.stop="openSupplierEdit(stockItemMetaByItem[item.itemKey].marketPriceRow)"
                      ><v-icon size="13">mdi-truck-plus-outline</v-icon>{{ t('srSupplierDefine') }}</button>
                      <span
                        v-else-if="supplier.supplierUndefined"
                        class="sr-shop-diag"
                      >{{ t('srSupplierDefineNoMp') }}</span>
                      <span
                        v-if="item.itemType !== 'MenuItem' && item.usedIn && item.usedIn.length"
                        style="display:block;font-size:0.72rem;color:var(--sr-muted, #64748b);font-weight:500;margin-top:2px;"
                      >{{ t('srUsedIn') }} {{ item.usedIn.slice(0, 4).join(', ') }}<template v-if="item.usedIn.length > 4"> +{{ item.usedIn.length - 4 }}</template></span>
                      <span v-if="item.quantitySub" class="sr-shop-diag">{{ item.quantitySub }}</span>
                      <span v-else class="sr-shop-diag">
                        {{ t('srDiagPredicted') }} {{ formatDiagQty(item.predicted, item.unit) }}
                        · {{ t('srDiagShop') }} {{ formatDiagQty(item.shopOnHand, item.unit) }}
                        · {{ t('srDiagCovered') }} {{ formatDiagQty(item.coveredWithoutPurchase ?? item.storageOnHand, item.unit) }}
                        · {{ t('srDiagRestock') }} {{ formatDiagQty(item.restockNeed, item.unit) }}
                        · {{ t('srDiagBuy') }} <strong>{{ formatDiagQty(item.buyQuantity, item.unit) }}</strong>
                      </span>
                    </td>
                    <!-- Conditionnement non résolu (fiche catalogue incomplète) :
                         quantité brute + explication au survol, plutôt que des
                         pièces qui se font passer pour un choix d'affichage. -->
                    <td
                      :data-label="t('srColToBuyShort')"
                      class="sr-strong"
                      :title="!item.packaging && !item.quantityLabel ? t('srShoppingNoPackaging') : undefined"
                    >{{ formatShoppingQuantity(item) }}<v-icon
                      v-if="!item.packaging && !item.quantityLabel"
                      size="13"
                      class="ml-1"
                      style="color:var(--sr-muted, #64748b);"
                    >mdi-information-outline</v-icon></td>
                    <td :data-label="t('srColShops')">
                      <button
                        type="button"
                        class="sr-shops-toggle"
                        :aria-expanded="isShopsExpanded(item.itemKey)"
                        @click="toggleShops(item.itemKey)"
                      >
                        {{ item.shopNames.length }} {{ t('srPosShort') }}
                        <v-icon size="14">{{ isShopsExpanded(item.itemKey) ? 'mdi-chevron-up' : 'mdi-chevron-down' }}</v-icon>
                      </button>
                      <div v-if="isShopsExpanded(item.itemKey)" class="sr-shops-detail">
                        {{ item.shopNames.join(', ') }}
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </section>
          </div>
          </div>
          </v-expand-transition>
          <!-- Assistant — pied d'étape 3 : sticky, précédent | pagination des
               fournisseurs (export/impression dans l'en-tête). -->
          <footer class="sr-wizard-nav sr-wizard-nav-grid">
            <v-btn variant="text" @click="goToStep(2)">
              <v-icon size="16" class="mr-1">mdi-chevron-left</v-icon>
              {{ t('srPrevious') }}
            </v-btn>
            <v-pagination
              v-if="shoppingPageCount > 1"
              v-model="shoppingPage"
              :length="shoppingPageCount"
              :total-visible="5"
              density="compact"
              class="sr-wizard-nav-pagination"
            />
            <span v-else class="sr-wizard-nav-side" aria-hidden="true" />
            <span class="sr-wizard-nav-side" aria-hidden="true" />
          </footer>
        </v-card>
      </main>

      <!-- Colonne DROITE : aperçu fournisseurs (réutilise shoppingGroups) —
           carte englobante + items façon « Résumé inventaire » de Space Inventory. -->
      <aside class="sr-suppliers" :class="{ 'sr-suppliers--step1': currentStep === 1 }">
        <RestockStorageSummary
          v-model:include-storage="summaryIncludeStorage"
          :summary="storageSummary"
          :predicted-revenue="storagePredictedRevenue"
        />
        <RestockComponentOrdersPanel :panel="componentOrdersPanel" />
        <RestockSuppliersPanel
          :groups="suppliersPanelGroups"
          :generated="shoppingGenerated"
          @select="scrollToSupplier"
          @email="openEmailDialog"
        />
      </aside>
    </div>

    <!-- Popup email fournisseur : contenu éditable (WYSIWYG léger) + Envoyer / Annuler. -->
    <v-dialog v-model="emailDialog.open" max-width="560">
      <v-card class="sr-email-dialog">
        <v-card-title class="d-flex align-center ga-2">
          <v-icon color="primary">mdi-email-outline</v-icon>
          {{ t('srSuppliersEmailDialogTitle') }} — {{ emailDialog.supplierName }}
        </v-card-title>
        <v-card-text class="sr-email-dialog-content">
          <v-text-field
            v-model="emailDialog.to"
            :label="t('srSuppliersEmailTo')"
            density="compact"
            variant="outlined"
            hide-details
            class="mb-2"
          />
          <v-text-field
            v-model="emailDialog.subject"
            :label="t('srSuppliersEmailSubject')"
            density="compact"
            variant="outlined"
            hide-details
            class="mb-2"
          />
          <div class="sr-wysiwyg">
            <div class="sr-wysiwyg-toolbar">
              <button type="button" :title="t('srSuppliersEmailBold')" @click="wysiwygCmd('bold')"><v-icon size="16">mdi-format-bold</v-icon></button>
              <button type="button" :title="t('srSuppliersEmailItalic')" @click="wysiwygCmd('italic')"><v-icon size="16">mdi-format-italic</v-icon></button>
              <button type="button" :title="t('srSuppliersEmailUnderline')" @click="wysiwygCmd('underline')"><v-icon size="16">mdi-format-underline</v-icon></button>
              <span class="sr-wysiwyg-sep" />
              <button type="button" :title="t('srSuppliersEmailBullets')" @click="wysiwygCmd('insertUnorderedList')"><v-icon size="16">mdi-format-list-bulleted</v-icon></button>
            </div>
            <div
              ref="wysiwyg"
              class="sr-wysiwyg-editor"
              contenteditable="true"
              @input="onWysiwygInput"
            />
          </div>
        </v-card-text>
        <v-card-actions class="justify-end">
          <v-btn variant="text" @click="emailDialog.open = false">{{ t('srSuppliersEmailCancel') }}</v-btn>
          <v-btn color="primary" variant="flat" @click="confirmSendEmail">
            <v-icon size="16" class="me-1">mdi-send</v-icon>
            {{ t('srSuppliersEmailSend') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Nav entre outils (mobile) — même drawer ☰ que Logistique/Analyse/Inventaire.
         Le bottom-sheet « Settings » ci-dessous ne gère plus que les filtres/événements. -->
    <WorkspaceMobileToolDrawer
      v-model="showMobileToolDrawer"
      :items="toolboxSelectItems"
      current-value="restock"
      :title="t('srToolsLabel')"
      @select="onToolboxSelect"
    />

    <v-bottom-sheet v-model="mobileConfigSheet" inset>
      <v-card class="sr-mobile-config-sheet">
        <v-card-title class="d-flex align-center ga-2">
          <v-icon color="primary">mdi-tune-variant</v-icon>
          {{ t('srSettingsSheetTitle') }}
        </v-card-title>
        <v-card-text class="sr-mobile-config-content">
          <v-card variant="outlined" class="sr-panel sr-mobile-config-panel">
            <header class="sr-panel-head">
              <div>
                <h2>{{ t('srEvents') }}</h2>
                <p>{{ predictedEvents.length }} {{ predictedEvents.length > 1 ? t('srPredictedPlural') : t('srPredictedSingular') }}</p>
              </div>
              <v-chip size="x-small" color="primary" variant="tonal">
                <template v-if="objectiveSource === 'sales'">{{ t('srReferenceEventChip') }}</template>
                <template v-else>{{ selectedEventIds.length }} {{ selectedEventIds.length > 1 ? t('srSelectedPlural') : t('srSelectedSingular') }}</template>
              </v-chip>
            </header>

            <div class="sr-objective-source">
              <!-- Switch Prévision/Ventes masqué (objectiveSource forcé 'forecast').
                 v-if="false" au lieu de suppression : mode Ventes reste fonctionnel
                 si réactivé plus tard (remettre v-if ou supprimer). -->
            <div v-if="false" class="sr-objective-toggle" role="tablist" :aria-label="t('srObjectiveSourceLabel')">
                <button
                  type="button"
                  :class="{ 'is-active': objectiveSource === 'forecast' }"
                  @click="objectiveSource = 'forecast'"
                >
                  {{ t('srForecast') }}
                </button>
                <button
                  type="button"
                  :class="{ 'is-active': objectiveSource === 'sales' }"
                  @click="objectiveSource = 'sales'"
                >
                  {{ t('srSalesRefEvent') }}
                </button>
              </div>

              <div v-if="objectiveSource === 'sales'" class="sr-reference-event">
                <v-select
                  v-model="referenceEventId"
                  :items="pastEventOptions"
                  item-title="label"
                  item-value="id"
                  density="compact"
                  variant="outlined"
                  hide-details
                  :placeholder="t('srReferenceEventPlaceholder')"
                  :loading="referenceSalesLoading"
                />
                <p v-if="referenceSalesDegraded" class="sr-objective-warning">
                  {{ t('srReferenceSalesDegraded') }}
                </p>
                <p v-else-if="!pastEventOptions.length" class="sr-objective-warning">
                  {{ t('srNoPastEvent') }}
                </p>
                <p class="sr-objective-hint">
                  {{ t('srObjectiveSalesHintShort') }}
                </p>
              </div>
            </div>

            <RestockEventScenarioPicker
              v-if="objectiveSource === 'forecast'"
              :events="predictedEvents"
              :selected-event-ids="selectedEventIds"
              :selected-scenario-by-event-id="selectedScenarioByEventId"
              @select-event="selectEvent"
              @select-scenario="selectScenario"
            />
          </v-card>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="mobileConfigSheet = false">{{ t('close') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-bottom-sheet>

    <!-- Conflit : mutation invalidante avec un plan chargé — 3 issues
         (ADR-0005 : une photo n'est jamais recalculée en silence). -->
    <v-dialog v-model="planGuardDialog.show" max-width="480" persistent>
      <v-card>
        <v-card-title class="sr-plan-dialog-title">{{ t('srPlanDetachTitle') }}</v-card-title>
        <v-card-text>{{ t('srPlanDetachBody') }}</v-card-text>
        <v-card-actions class="sr-plan-guard-actions">
          <v-btn variant="text" @click="resolvePlanGuard('cancel')">{{ t('srPlanDetachCancel') }}</v-btn>
          <v-spacer />
          <v-btn variant="outlined" @click="resolvePlanGuard('discard')">{{ t('srPlanDetachContinue') }}</v-btn>
          <v-btn
            v-if="canWritePlans"
            color="primary"
            variant="flat"
            @click="resolvePlanGuard('save')"
          >
            {{ t('srPlanDetachSave') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <RestockPlanDuplicateDialog
      :model-value="planDupDialog.show"
      :existing="planDupDialog.existing"
      :suggested-name="planDupDialog.suggestedName"
      :plans="plans"
      @replace="resolvePlanDuplicate({ choice: 'replace', planId: $event })"
      @create="resolvePlanDuplicate({ choice: 'create', name: $event })"
      @cancel="resolvePlanDuplicate({ choice: 'cancel' })"
    />

    <v-snackbar v-model="snackbar" :color="snackbarColor" timeout="3500">
      {{ snackbarText }}
    </v-snackbar>

    <!-- fiche 314-01 — édition du Market Price (fournisseur/prix) depuis l'étape 1,
         MÊME drawer que l'écran Market Prices (item = row = la ligne MarketPrice
         brute du store inventory). Au save : invalidation + rechargement du
         catalogue prix, le nom fournisseur affiché suit. -->
    <MarketPriceEditSupplierDrawer
      v-model="supplierEditDialog"
      :item="supplierEditRow"
      :row="supplierEditRow"
      :suppliers="bomSuppliers.length ? bomSuppliers : suppliers"
      :good-type-options="drawerGoodTypeOptions"
      :product-categories="drawerProductCategories"
      @saved="onSupplierSaved"
    />
    <!-- Chantier 388 : répartition du besoin par PDV d'un article (étape 1). -->
    <RestockItemShopsDrawer
      :model-value="shopsDrawerData != null"
      :data="shopsDrawerData"
      @update:model-value="setStockShopsDrawerOpen"
      @update-percent="setStockShopPercent"
      @reset-percent="clearStockShopPercent"
    />
      </div>
  </div>
    </v-main>
  </v-app>
</template>

<script>
import { predictedShopItemKeys } from '@/utils/predictedShopItemKeys'
import { useRoute, useRouter } from 'vue-router'
import { safePush } from '@/utils/chunkReload'
import { useStore } from 'vuex'
import { useI18n } from '@/i18n/useI18n'
import WorkspaceToolSelect from '@/components/WorkspaceToolSelect.vue'
import AppSearchBar from '@/components/common/AppSearchBar.vue'
import RestockEventScenarioPicker from '@/components/space-workspace/restock/RestockEventScenarioPicker.vue'
import WorkspacePanelToggle from '@/components/WorkspacePanelToggle.vue'
import WorkspaceMobileToolDrawer from '@/components/WorkspaceMobileToolDrawer.vue'
import WorkspaceAppHeader from '@/components/WorkspaceAppHeader.vue'
import { generatePredictionsForEvent } from '@/utils/predictiveAnalytics'
import { parseEventDate, formatDateMedium } from '@/utils/dateFr'
import {
  buildStockRequirements,
  buildMenuItemDemand,
  collectFbElements,
  collectStorageElements,
  computePackagingForQuantity,
  computeRestockOutcome,
  aggregateRestockOutcomesByItem,
  coveredQuantityForPackaging,
  packSizeForPackaging,
  packCountForQuantity,
  pluralizePackLabel,
  inlinePackLabel,
  roundForUnit,
  ceilForUnit,
  deriveSelectedMenuItemsByShop,
  findStockReference,
} from '@/utils/stockPlanning'
// BOM (achats/production) : explosion des plats en ingrédients, indépendamment
// de readyForSale. Recettes lues via le BATCH POST /menu-items/recipes (un appel,
// BUG-294-01 — le fan-out /menu-items/:id déclenchait le rate limit 429) ; le
// détail /menu-items/:id ne sert plus qu'au repli borné si le batch échoue.
import { normalizeRecipe, normalizeRecipeFromBatch, buildIngredientRequirements } from '@/utils/bomPlanning'
import { hydrateSubComponents } from '@/utils/componentCatalog'
import { getMenuItemById, getMenuItemRecipes } from '@/api/endpoints/menu-item.api'
// Versions de prédiction (scénarios) — rapatriées depuis la BDD pour pré-remplir
// le réarmement même sans pont localStorage (cf. recompute depuis la version active).
import { listEventPredictVersions } from '@/api/endpoints/eventPredict.api'
// Catalogue fournisseurs (/suppliers) — le store analyse ne les porte pas tous
// (il vient de shop-details). Nécessaire pour nommer le fournisseur d'un ingrédient.
import { getSuppliers, getConfigShopMenuItemsLight, getSpaceMenuItemsWithAvailability } from '@/api/endpoints/menu.api'
import {
  getInventory as apiGetInventory,
  getLatestInventory as apiGetLatestInventory,
  listInventoryReconciliations,
} from '@/api/endpoints/inventory.api'
import { fetchReferenceSales } from '@/composables/useReferenceSales'
import { aggregateSalesToPredictedRecords } from '@/utils/salesAggregation'
import { restrictRecordsToMenuConfig } from '@/utils/predictionPerimeter'
import { getShopElementMappings } from '@/utils/api'
// Réconciliation menu (« non rattachés ») — assignation NestJS par shop + matcher
// nom (mêmes utilitaires qu'EventPredict, clé = nom de shop normalisé).
import { runWithConcurrency } from '@/utils/asyncPool'
import { loadRestockAssignmentBatch, mergeInFlightAssignmentFetchers } from '@/utils/restockShopAssignmentBatch'
// Fusion des appels identiques en vol + lecture parallèle de l'inventaire précédent + état
// Réarmement préchargé (chaîne de chargement de Commandes).
import { createSingleFlight } from '@/utils/singleFlight'
import { createRecentFlight } from '@/utils/recentFlight'
import { buildPreviousInventoryKey, readPreviousInventorySources } from '@/utils/restockPreviousInventory'
import { startRestockStatePrefetch, readRestockState } from '@/utils/restockStatePrefetch'
import { normalizeStr } from '@/utils/predictiveAnalytics'
import { findPurchaseFor, pickSpaceHomonym, pickStorageMarketPrice } from '@/utils/storageRefillSupplier'
import { findBestMatch } from '@/utils/menuItemMatching'
// Formule de restant compté partagée avec useShoppingList (Règle 3) — source unique.
import { countedRemaining } from '@/utils/shoppingList'
import { isUnitModeReference } from '@/utils/restockUnitMode'
// Netting stock ↔ feuille de course (cascade de matching + pool consommable).
import { consumeFromPool, preparePool } from '@/utils/stockNetting'
import { computeRestockScenario } from '@/utils/restockScenario'
import { attachCircuitFlow } from '@/utils/restockRowCircuitFlow'
// Restant Logistic (ledger temps réel) : source primaire du netting depuis le
// retour client 2026-09-02 (Règle 3 / Inventory devient le repli).
import {
  loadLogisticRemainingIndex,
  lookupLogisticRemaining,
  logisticPoolEntriesForElements,
} from '@/composables/useLogisticRemaining'
// Onglet Espaces de stockage : %, précédence globale/individuelle, seuils.
import {
  normalizeStoragePercent,
  applyStoragePercent,
  effectiveStoragePercent,
  detectStorageAlerts,
} from '@/utils/storageRestock'
// Chantier 388 : % par PDV de l'étape 1 (drawer article).
import {
  shopPercentKey,
  normalizeShopPercent,
  effectiveShopPercent,
  clearItemShopPercents,
  isItemPercentMixed,
  groupRowsByItemKey,
} from '@/utils/restockShopPercent'
import { predictArrivalAction } from '@/utils/restockPredictArrival'
import { resolveKitchenGroup } from '@/utils/finishedItemKitchenGroup'
import { collectComponentOrders, groupComponentOrdersByKitchen, buildKitchenShoppingGroups } from '@/utils/componentKitchenOrders'
import RestockWorkflowTabs from '@/components/space-workspace/restock/components/RestockWorkflowTabs.vue'
import RestockStorageNotice from '@/components/space-workspace/restock/components/RestockStorageNotice.vue'
import { withSupplierAmounts } from '@/utils/restockSupplierAmounts'
import RestockSuppliersPanel from '@/components/space-workspace/restock/components/RestockSuppliersPanel.vue'
import RestockItemShopsDrawer from '@/components/space-workspace/restock/drawers/RestockItemShopsDrawer.vue'
import RestockGlobalAdjustMenu from '@/components/space-workspace/restock/components/RestockGlobalAdjustMenu.vue'
import RestockFilterToggle from '@/components/space-workspace/restock/components/RestockFilterToggle.vue'
import RestockStorageSpotsDrawer from '@/components/space-workspace/restock/components/RestockStorageSpotsDrawer.vue'
import RestockStorageBuffersDrawer from '@/components/space-workspace/restock/components/RestockStorageBuffersDrawer.vue'
import RestockStockFilters from '@/components/space-workspace/restock/components/RestockStockFilters.vue'
import { buildStockFilterOptions, filterStockRowsByMeta, marketPriceTypeCategory } from '@/utils/stockRowFilters'
// Cloche de notifications (client-side) — seuils min/max storage.
import { notify } from '@/utils/notify'
// DB locale (localStorage) — persiste l'état réarmement sans backend.
import * as localDb from '@/data/localDb'
import {
  getRestockState,
  putRestockState,
  isRestockApiDown,
  onRestockApiError,
} from '@/api/endpoints/restock.api'
// Plans de réappro nommés (RestockPlan, ADR-0005) : photo figée des 3 étapes,
// rejouée depuis la photo — jamais depuis le catalogue vivant.
import {
  buildPlanSnapshot,
  buildRecipeCoeffs,
  applyPlanEdits,
  recomputeShoppingFromOverrides,
  estimateSnapshotBytes,
  planStockShopPercents,
} from '@/utils/restockPlanSnapshot'
import { useRestockPlans } from '@/composables/useRestockPlans'
import { planAutosaveAction, defaultPlanName, PLAN_CORRECTIONS_DEBOUNCE_MS } from '@/utils/restockPlanAutosave'
import { buildStorageRestockLines, storageRefillCoeffs, isStorageRestockLine } from '@/utils/storageRestockLines'
import { useStorageInventory } from '@/composables/useStorageInventory'
import { bufferDisplayText } from '@/utils/bufferPackaging'
import { resolveMarketPrice } from '@/utils/storageManualItem'
import { collectPdvBuffers, applyPdvBuffers, targetWithBuffer } from '@/utils/pdvBufferRequirements'
// Taxonomie builder2 (module de constantes pur) : 'Storage'/'storage_x'/code
// département → 'storage'. Le blob de config v1 porte des types déjà en
// minuscules ; les éléments v2 non — normaliser AVANT de filtrer.
import { normalizeType } from '@/components/spaces/views/builder2/constants/elementTaxonomy'
import MarketPriceEditSupplierDrawer from '@/components/menu-fb/views/market-prices/drawers/MarketPriceEditSupplierDrawer.vue'
import RestockPlansPanel from '@/components/space-workspace/restock/RestockPlansPanel.vue'
import RestockCollapseToggle from '@/components/space-workspace/restock/components/RestockCollapseToggle.vue'
import RestockPlanDuplicateDialog from '@/components/space-workspace/restock/RestockPlanDuplicateDialog.vue'
import { eventSetKey, findPlansForEvents, latestPlan, suggestPlanName } from '@/utils/restockPlanMatch'
import RestockStorageSummary from '@/components/space-workspace/restock/components/RestockStorageSummary.vue'
import RestockComponentOrdersPanel from '@/components/space-workspace/restock/components/RestockComponentOrdersPanel.vue'
import { buildStorageSummary, selectedPredictedRevenue } from '@/utils/restockStorageSummary'
import { buildItemCircuitDisplay } from '@/utils/restockCircuitDisplay'
import { vValuePulse } from '@/composables/useValuePulse'
import { componentIngredientDemands, buildComponentOrdersPanel } from '@/utils/restockComponentOrders'
import { resolveComponentDef } from '@/utils/inventoryUtils'
import NumberField from '@/components/common/NumberField.vue'
import { isDemoMode } from '@/utils/demoMode'
import { isEventOver } from '@/utils/eventLifecycle'
import { upcomingPredictedEvents } from '@/utils/restockUpcomingEvents'
import { storageRowSupplier } from '@/utils/restockStorageRowSupplier'
import { isStorageBufferRow } from '@/utils/restockStorageBuffers'
import { resolvePredictedEventIds } from '@/utils/restockPredictedIds'
// Stock Logistique relancé dès la fin de la phase 1 avec les configs de la dernière visite, même clé de partage.
import {
  logisticReadKey,
  rememberLogisticConfigIds,
  recallLogisticConfigIds,
  startEarlyLogisticRead,
} from '@/utils/restockEarlyLogistic'
import { useRestockCatalogReadiness } from '../composables/useRestockCatalogReadiness'
import { useRestockReturnRefresh, mergeFreshComponents } from '../composables/useRestockReturnRefresh'

// Garde-fou client AVANT le POST d'un plan — marge sous la garde backend
// (restock-plans.service.ts : 1 000 000). Même métrique (JSON.stringify).
const PLAN_MAX_BYTES = 900_000

const TOOLBOX_ITEMS = [
  { value: 'analyse', labelKey: 'srToolAnalyse', icon: 'mdi-chart-line', permission: 'front.fb.analyse' },
  { value: 'cost-tracking', labelKey: 'srToolCostTracking', icon: 'mdi-cash-multiple', permission: 'front.fb.costTracking' },
  { value: 'predict', labelKey: 'srToolPredict', icon: 'mdi-trending-up', permission: 'front.fb.predict' },
  { value: 'event-predict', labelKey: 'srToolEventPredict', icon: 'mdi-lightning-bolt', permission: 'front.fb.eventPredict' },
  { value: 'live', labelKey: 'srToolLive', icon: 'mdi-record-circle-outline', permission: 'front.fb.live' },
  { value: 'space-pre-inventory', labelKey: 'invToolPreInventory', icon: 'mdi-clipboard-arrow-up-outline', permission: 'front.fb.spaceInventory' },
  { value: 'space-inventory', labelKey: 'srToolSpaceInventory', icon: 'mdi-package-variant', permission: 'front.fb.spaceInventory' },
  { value: 'logistic', labelKey: 'srToolLogistic', icon: 'mdi-forklift' },
  { value: 'restock', labelKey: 'srToolRestock', icon: 'mdi-truck-delivery-outline', permission: ['front.fb.restock', 'front.fb.restockBoard'] },
  { value: 'pos', labelKey: 'srToolPos', icon: 'mdi-point-of-sale', permission: 'front.fb.pos' },
]

// Slug d'étape de l'assistant dans l'URL (?step=) — deep-link / refresh / partage
// sur une étape précise. 1 = éléments à stocker, 2 = réarmement, 3 = feuille de course.
const STEP_SLUGS = { 1: 'stock', 2: 'restock', 3: 'shopping' }
const SLUG_STEPS = { stock: 1, restock: 2, shopping: 3 }

function dateOnlyTs(value) {
  const d = value instanceof Date ? value : parseEventDate(value) || new Date(value)
  if (!d || Number.isNaN(d.getTime())) return null
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

function extractInventoryCounts(payload) {
  if (!payload) return {}
  if (payload.inventoryCounts && typeof payload.inventoryCounts === 'object') {
    return payload.inventoryCounts
  }
  if (payload.data?.inventoryCounts && typeof payload.data.inventoryCounts === 'object') {
    return payload.data.inventoryCounts
  }
  if (payload.counts && typeof payload.counts === 'object') return payload.counts

  const values = Object.values(payload)
  const looksLikeCounts =
    values.length > 0 &&
    values.every((shopCounts) => shopCounts && typeof shopCounts === 'object')
  return looksLikeCounts ? payload : {}
}

// Accès de l'état Réarmement injectés dans utils/restockStatePrefetch.js.
const RESTOCK_STATE_IO = {
  isDemo: isDemoMode,
  isApiDown: isRestockApiDown,
  fetchState: getRestockState,
  onError: onRestockApiError,
}

export default {
  name: 'SpaceRestockView',
  directives: { valuePulse: vValuePulse },
  components: { WorkspaceToolSelect, RestockEventScenarioPicker, AppSearchBar, WorkspacePanelToggle, WorkspaceMobileToolDrawer, WorkspaceAppHeader, RestockPlansPanel, RestockPlanDuplicateDialog, RestockCollapseToggle, RestockStorageSummary, RestockComponentOrdersPanel, RestockSuppliersPanel, RestockWorkflowTabs, RestockStorageNotice, NumberField, MarketPriceEditSupplierDrawer, RestockItemShopsDrawer, RestockGlobalAdjustMenu, RestockStockFilters, RestockFilterToggle, RestockStorageSpotsDrawer, RestockStorageBuffersDrawer },
  setup() {
    const store = useStore()
    const route = useRoute()
    const router = useRouter()
    const { t, locale } = useI18n()
    // Historique des plans (REST autoritaire, sans miroir localStorage).
    // Refs exposées à plat pour l'auto-unwrap Options API ; `plansApi` porte
    // les méthodes (refresh/load/create/…).
    const plansApi = useRestockPlans()
    // fiche 314-01 — stock tampon des espaces de stockage (builder state projeté).
    const storageInvApi = useStorageInventory()
    // État « catalogue prêt » (menuItems + composants + coûts) et échecs de chargement.
    const catalogApi = useRestockCatalogReadiness(store)
    // keepAlive : revalidation silencieuse des données au retour sur la page.
    useRestockReturnRefresh(store)
    return {
      store, route, router, t, locale,
      catalogApi,
      catalogReady: catalogApi.catalogReady,
      hasCatalogFailure: catalogApi.hasCatalogFailure,
      plansApi,
      plans: plansApi.plans,
      plansLoading: plansApi.loading,
      plansAvailable: plansApi.available,
      plansError: plansApi.error,
      loadStorageInventory: storageInvApi.loadStorageInventory,
      storageInventoryFor: storageInvApi.storageInventoryFor,
    }
  },
  data() {
    return {
      TOOLBOX_ITEMS,
      // Teleport du header Dashboard : activé après montage (la cible
      // #space-builder-header-target est rendue par le v-app-bar parent).
      headerReady: false,
      // Affichage du panneau latéral (filtres / objectif / events) — bascule via
      // l'icône du bandeau. Ouvert par défaut.
      showFilters: true,
      // Section « Événements » de la colonne de gauche repliée (retour Bertrand 2026-11-10).
      eventsCollapsed: false,
      loading: false,
      catalogRetrying: false,
      previousInventoryLoading: false,
      // Liste de courses : repli de la liste « Shops » par article (évite des
      // lignes très longues sur mobile). Clé = item.itemKey.
      shopsExpanded: {},
      // Réconciliation « non rattachés » : assignation menu par shop (NestJS),
      // keyée par NOM de shop normalisé. Map<normShopName, {ids:Set, items:[]}>.
      restockAssignmentByName: null,
      _restockAssignmentCache: null,
      // Noms bruts des PdV FERMÉS pour l'event (isOpen=false ET menuItemsCount=0) →
      // exclus du réarmement. Peuplé par loadRestockShopAssignment (mêmes rows).
      closedShopNames: [],
      _restockClosedCache: null,
      // BUG-291-02 — articles IMPOSSIBLES À PRODUIRE côté serveur (recette
      // absente / ingrédient bloqué) : exclus du réarmement, eux et leurs
      // ingrédients. Index PLAT `{ ids: [], names: [] }` au niveau ESPACE
      // (correctif v2) : `available` est calculé par espace côté serveur, et la
      // jointure par nom de shop de la v1 ratait en silence sur les configs
      // synthétiques (`buildSyntheticConfig` peut poser un id brut en `name`).
      unavailableStockItems: null,
      _restockUnavailableCache: null,
      // Repli de la section « non rattachés » par shop (clé = shopId).
      restockUnmappedOpen: {},
      // Popup email fournisseur (colonne Aperçu) : contenu éditable + envoi/annulation.
      emailDialog: {
        open: false,
        supplierName: '',
        to: '',
        subject: '',
        body: '',
      },
      selectedEventIds: [],
      // Règle 3 : objectif de réarmement dérivé d'un event passé (ventes) ou de la prévision.
      objectiveSource: 'forecast', // 'forecast' | 'sales'
      referenceEventId: null,
      // Date prévue de l'évènement (reçue depuis EventPredict via ?date=) —
      // utilisée pour la feuille de course (nom de fichier, email, impression).
      plannedEventDate: null,
      referenceSalesRecords: [],
      referenceSalesDegraded: false,
      referenceSalesError: null,
      referenceSalesLoading: false,
      // Scénario (version EventPredict) choisi par évènement : eventId → versionId.
      selectedScenarioByEventId: {},
      // Versions rapatriées depuis la BDD (réactif) : eventId → version[]. Prime
      // sur le miroir localStorage. manualQuantities : colonne BDD prioritaire,
      // miroir local en repli (versions antérieures à la migration 20260625).
      bddVersionsByEventId: {},
      // Ids des matchs à venir ayant une prédiction (summary API, repli local si échec).
      predictedEventIds: [],
      // Méta des records lus depuis localStorage (ajustements % + menuConfig)
      // par évènement, pour reproduire les quantités EventPredict.
      predictionMetaByEventId: {},
      stockSearch: '',
      // Filtres étape 1 (valeur vide = tous).
      stockFilterType: '',
      stockFilterCategory: '',
      stockFilterSupplier: '',
      // Ligne des filtres sous la barre de recherche : affichage seulement, non persisté.
      stockFiltersOpen: false,
      // Pagination des 3 étapes (contrôles centrés dans les pieds sticky) :
      // étape 1 = articles, étape 2 = groupes (PDV ou article), étape 3 =
      // fournisseurs.
      restockPage: 1,
      shoppingPage: 1,
      groupPageSize: 10,
      restockSearch: '',
      shoppingSearch: '',
      mobileConfigSheet: false,
      // Drawer nav outils (mobile uniquement, cf. .sr-mobile-tools-trigger).
      showMobileToolDrawer: false,
      stockAdjustments: {},
      stockExcluded: {}, // itemKeys décochés → exclus de la génération du réarmement
      // Chantier 388 : % par PDV posés à la main dans le drawer de l'article,
      // clé `shopId|||itemKey` (utils/restockShopPercent.js). Overrides seuls :
      // absent = % de l'article. Persisté en extras (brouillon) et meta.stockShop (plan).
      stockShopPercents: {},
      // itemKey de l'article dont le drawer PDV est ouvert (null = fermé).
      shopsDrawerItemKey: null,
      // fiche 314-01 — étape 1 : onglet actif ('shops' | 'storage') et overrides
      // en POURCENTAGE (0–200, 100 = défaut) du nécessaire par ligne storage.
      // Clé = `storage:${elementId}:${normalizeStr(name)}` ; absent = 100 %.
      // Persisté dans RestockState (extras). Remplace l'ancien champ
      // `storageAdjustments` (unités absolues, abandonné 14/08 : une valeur
      // absolue est indistinguable d'un %, et la conversion exigerait
      // tampon/restant au restore, pas encore chargés à ce moment).
      stockTab: 'shops',
      // Drawer Stockage ouvert depuis l'onglet STOCK (ligne ou sélecteur d'article).
      storageSpotsOpen: false,
      storageSpotsProduct: null,
      storageBuffersOpen: false,
      storageBuffersTarget: null,
      storagePercents: {},
      // « Ajustement Global » (maquette Réarmement-Stockage) : % appliqué aux
      // lignes storage SANS réglage individuel ; case décochée = inerte (100 %).
      storageGlobalPercent: 100,
      storageGlobalEnabled: true,
      // « Inventaire source » explicite (maquette) : eventId du snapshot choisi
      // dans le bandeau, null = cascade automatique historique
      // (loadPreviousInventory). Persisté dans RestockState (extras).
      sourceInventoryEventId: null,
      inventoryReconciliations: [],
      inventoryReconciliationsLoading: false,
      // Restant Logistic (retour client 2026-09-02) : index { `${elementId}::${nomNormalisé}` →
      // {packed, loose, unitsPerPack, marketPriceId, unit} }, chargé par élément/config objectif
      // dans loadPreviousInventory(). Vide tant que rien n'est chargé, le repli Inventory
      // (storeInventoryCounts/previousInventoryCounts) reste actif élément par élément.
      logisticRemainingIndex: {},
      // fiche 314-01 — drawer d'édition Market Price (Item Supplier Name).
      supplierEditDialog: false,
      supplierEditRow: null,
      _restockPutTimer: null, // debounce du PUT /restock-state (non réactif)
      predictionRecordsByEventId: {},
      previousInventoryCounts: {},
      previousInventoryEvent: null,
      restockGenerated: false,
      shoppingGenerated: false,
      // Vue « Par shop » masquée (JLH 2026-08-04) : seule 'item' est servie tant
      // que le split « non rattachés au menu » n'est pas corrigé.
      restockViewMode: 'item',
      // Filtre d'affichage de la feuille de réarmement : null = tous les events.
      // N'altère pas les quantités (agrégées sur tous les events sélectionnés) —
      // masque seulement les lignes qui ne concernent pas l'event choisi.
      restockEventFilter: null,
      // Feuille de course : 'ingredients' (défaut) = explosion BOM en matière à
      // produire/acheter en cuisine centrale (ignore readyForSale) ; 'finished' =
      // produits finis transportés au PDV (réarmement). Voir bomPlanning.js.
      shoppingMode: 'ingredients',
      // Onglet affiché à l'étape 3 : 'suppliers' (les deux modes ci-dessus) ou
      // 'components' (composants par cuisine). Affichage seul, jamais enregistré
      // dans un plan : shoppingMode reste le mode réel.
      shoppingTab: 'suppliers',
      // Recettes détaillées hydratées depuis /menu-items/:id (la liste ne les
      // porte pas) : menuItemId -> normalizeRecipe(). Cache local non réactif côté
      // contenu mais réassigné en bloc pour déclencher la réactivité.
      recipeByMenuItemId: {},
      recipesLoading: false,
      recipesInFlight: null,
      // BUG-292-01 — catalogue composants AVEC leur recette (`subComponents`).
      // `store.analyse.components` vient de la LISTE /menu-components, qui ne la
      // porte pas : sans cette hydratation, la feuille de course achèterait « de
      // la sauce pickle » au lieu de son vinaigre et de son ail. Hydraté une fois,
      // à l'entrée du mode ingrédients (cf. ensureRecipesLoaded).
      hydratedComponents: [],
      componentsHydrated: false,
      /** Case « Inclure le stock » du résumé commande : affichage seulement, jamais sauvegardée. */
      summaryIncludeStorage: false,
      // Catalogue fournisseurs complet (/suppliers) pour nommer le fournisseur
      // d'un ingrédient (le store analyse n'en a qu'un sous-ensemble).
      bomSuppliers: [],
      // Assistant pas-à-pas (wizard) sur les 3 panneaux de .sr-main :
      // 1 = Éléments à stocker, 2 = Réarmement, 3 = Feuille de course.
      currentStep: 1,
      // Repli des panneaux (clic sur l'en-tête). Tous repliés par défaut :
      // l'utilisateur lit le résumé via les badges, déplie au besoin.
      collapsed: { stock: true, restock: true, shopping: true },
      restockedRows: {},
      restoringState: false,
      // Faux tant que loadAll n'a pas fini sa restauration : les changements d'état du
      // chargement initial (défauts auto) ne doivent pas écraser l'état sauvegardé
      // (loadedPlanId perdu après un hard refresh).
      stateRestoreDone: false,
      // --- Plan chargé (RestockPlan, ADR-0005) ---
      // Distinct de l'état de session : tant que loadedPlanId est posé, les
      // 3 étapes affichent la PHOTO du plan (aiguillage stockSettingsRows /
      // restockRows / shoppingGroups), jamais le calcul vivant.
      loadedPlanId: null,
      loadedPlan: null, // photo complète (GET /restock-plans/:id)
      lineOverrides: {}, // rowKey → quantité « À déposer » corrigée
      planDirty: false, // correction non enregistrée sur le plan chargé
      // Plan en cours de modification (bouton « Modifier ») : écrasé par
      // « Générer la Commande ». Posé uniquement entre Modifier et la génération.
      editingPlanId: null,
      planAutosaving: false,
      // Guard : true pendant loadPlan — neutralise resetGeneratedOutputs et
      // ensureStockItemDefaults (sinon les watchers détruisent le plan posé).
      loadingPlan: false,
      // Dialogue de sauvegarde (nommage) et dialogue de conflit (3 issues).
      planGuardDialog: { show: false, resolver: null },
      // Commande déjà existante pour le même jeu d'events (retour Bertrand 2026-11-10).
      planDupDialog: { show: false, existing: null, suggestedName: '', resolver: null },
      // Vrai dès que l'ouverture d'une commande à l'arrivée est réglée (plan restauré, deep-link).
      entryPlanHandled: false,
      // Décision « nouvelle commande + nom » prise à l'arrivée depuis Event Predict.
      planDupDecision: null,
      snackbar: false,
      snackbarText: '',
      snackbarColor: 'success',
    }
  },
  computed: {
    toolboxSelectItems() {
      const can = this.store.getters['auth/can']
      return TOOLBOX_ITEMS
        .filter((tool) => {
          if (typeof can !== 'function' || !tool.permission) return true
          return Array.isArray(tool.permission)
            ? tool.permission.some((permission) => can(permission))
            : can(tool.permission)
        })
        .map((tool) => ({ ...tool, label: this.t(tool.labelKey) }))
    },
    currentSpace() { return this.store.state.analyse?.space || null },
    spaceLabel() { return this.currentSpace?.name || this.route.params?.spaceId || '' },
    configurations() { return this.store.state.analyse?.configurations || [] },
    events() { return this.store.state.analyse?.events || [] },
    shopGranularData() { return this.store.state.analyse?.shopGranularData || [] },
    menuItems() { return this.store.state.analyse?.menuItems || [] },
    suppliers() { return this.store.state.analyse?.suppliers || [] },
    ingredients() { return this.store.state.analyse?.ingredients || [] },
    components() { return this.store.state.analyse?.components || [] },
    marketPrices() { return this.store.state.inventory?.marketPrices || [] },
    spaceTimeZone() {
      return this.currentSpace?.timezone || 'Europe/Paris'
    },
    /** Cibles de réarmement : events pas encore TERMINÉS (fin réelle, cf.
     *  utils/eventLifecycle.js). Un match en cours reste réarmable ; un match fini à
     *  03:00 le lendemain le reste jusqu'à 03:00 (l'ancienne bascule à minuit local
     *  l'en sortait en plein match). */
    futureEvents() {
      const now = new Date()
      return this.events
        .filter((event) => dateOnlyTs(event.eventDate || event.date) != null && !isEventOver(event, now, this.spaceTimeZone))
        .sort((a, b) => dateOnlyTs(a.eventDate || a.date) - dateOnlyTs(b.eventDate || b.date))
    },
    /** Références de ventes : events TERMINÉS uniquement (données de ventes complètes). */
    pastEvents() {
      const now = new Date()
      return this.events
        .filter((event) => dateOnlyTs(event.eventDate || event.date) != null && isEventOver(event, now, this.spaceTimeZone))
        .sort((a, b) => dateOnlyTs(a.eventDate || a.date) - dateOnlyTs(b.eventDate || b.date))
    },
    selectedEvents() {
      const ids = new Set(this.selectedEventIds)
      // Tous les events : une sélection restaurée peut viser un event terminé.
      return this.events.filter((event) => ids.has(event.id))
    },
    canGenerate() {
      return this.objectiveEvents.length > 0 && this.stockRowsRaw.length > 0
    },
    /** Explique pourquoi la génération est désactivée (le comptage n'entre PAS en
     *  jeu : seuls l'objectif + le besoin théorique conditionnent canGenerate). */
    cannotGenerateReason() {
      if (this.canGenerate) return ''
      if (this.objectiveEvents.length === 0) {
        return this.objectiveSource === 'sales'
          ? this.t('srCannotGenSalesNoRef')
          : this.t('srCannotGenForecastNoEvent')
      }
      if (this.stockRowsRaw.length === 0) {
        return this.objectiveSource === 'sales'
          ? this.t('srCannotGenSalesNoSales')
          : this.t('srCannotGenForecastNoForecast')
      }
      return this.t('srCannotGenGeneric')
    },
    /**
     * Couverture catalogue des items prédits : combien des menuItemId présents
     * dans les records EventPredict (qty>0) se résolvent dans `menuItems`
     * (par id → mappedMenuItemId → nom, MÊME logique que buildStockRequirements).
     * `resolved < needed` ⇒ catalogue incomplet → recettes/packaging/courses
     * dégradés même si les quantités s'affichent (fallback feuille).
     */
    forecastCatalogCoverage() {
      if (this.objectiveSource !== 'forecast') return { needed: 0, resolved: 0 }
      const idSet = new Set((this.menuItems || []).map((m) => String(m.id)))
      const nameSet = new Set(
        (this.menuItems || [])
          .filter((m) => m?.name)
          .map((m) => String(m.name).trim().toLowerCase()),
      )
      const seen = new Set()
      let resolved = 0
      this.selectedEventIds.forEach((eid) => {
        ;(this.predictionRecordsByEventId[eid] || []).forEach((r) => {
          const qty = Number(r.totalQuantity ?? r.adjustedQuantity ?? r.quantity ?? r.qty) || 0
          if (qty <= 0) return
          const id = String(r.menuItemId || r.mappedMenuItemId || r.itemId || '')
          if (!id || seen.has(id)) return
          seen.add(id)
          const name = String(r.itemName || r.mappedMenuItemName || '').trim().toLowerCase()
          if (
            idSet.has(id) ||
            (r.mappedMenuItemId && idSet.has(String(r.mappedMenuItemId))) ||
            (name && nameSet.has(name))
          ) {
            resolved += 1
          }
        })
      })
      return { needed: seen.size, resolved }
    },
    /** Vrai si au moins un item prédit n'a pas de correspondance catalogue. */
    forecastCatalogDegraded() {
      const { needed, resolved } = this.forecastCatalogCoverage
      return needed > 0 && resolved < needed
    },
    referenceEvent() {
      return this.pastEvents.find((event) => event.id === this.referenceEventId) || null
    },
    pastEventOptions() {
      // plus récents en premier
      return this.pastEvents
        .slice()
        .reverse()
        .map((event) => ({
          id: event.id,
          label: `${this.eventLabel(event)} · ${this.eventDateLabel(event)}`,
        }))
    },
    objectiveEvents() {
      // En mode "ventes", l'objectif vient de l'unique event de référence (passé).
      if (this.objectiveSource === 'sales') {
        return this.referenceEvent ? [this.referenceEvent] : []
      }
      return this.selectedEvents
    },
    previousInventoryLabel() {
      if (this.previousInventoryEvent) {
        return `${this.eventLabel(this.previousInventoryEvent)} (${this.eventDateLabel(this.previousInventoryEvent)})`
      }
      return Object.keys(this.previousInventoryCounts || {}).length ? this.t('srLastSnapshot') : ''
    },
    /**
     * Options du sélecteur « Inventaire source » (maquette 14-08) : les
     * inventaires sauvegardés (réconciliations pre/post-event), dédupliqués par
     * event — l'hydratation GET /inventory/:spaceId/:eventId est au grain
     * event, pas kind (pas de ?kind= backend) : les kinds sont concaténés dans
     * le libellé. Première option = cascade automatique historique (null).
     */
    sourceInventoryOptions() {
      const options = [{ value: '', title: this.t('srSourceInventoryAuto') }]
      const byEvent = new Map()
      ;(this.inventoryReconciliations || []).forEach((doc) => {
        if (!doc?.eventId) return
        const entry = byEvent.get(doc.eventId) || { kinds: new Set(), eventName: doc.eventName || '' }
        if (doc.kind) entry.kinds.add(doc.kind)
        if (!entry.eventName && doc.eventName) entry.eventName = doc.eventName
        byEvent.set(doc.eventId, entry)
      })
      byEvent.forEach((entry, eventId) => {
        const ev = this.events.find((e) => e.id === eventId)
        const name = entry.eventName || (ev ? this.eventLabel(ev) : eventId)
        const date = ev ? this.eventDateLabel(ev) : ''
        const kinds = Array.from(entry.kinds)
          .map((k) => this.t(k === 'pre-event' ? 'srSourceKindPre' : 'srSourceKindPost'))
          .join(' + ')
        options.push({
          value: eventId,
          title: `${name}${date ? ` (${date})` : ''}${kinds ? ` · ${kinds}` : ''}`,
        })
      })
      return options
    },
    /** Règle 3 : comptage courant (inventoryStore.inventoryCounts) = source canonique du restant. */
    storeInventoryCounts() {
      return this.store.state.inventory?.inventoryCounts || {}
    },
    /**
     * Configs résolues pour chaque event objectif (même logique que stockRowsRaw
     * / menuItemDemandRows). Source unique pour retrouver les éléments Storage et
     * les shops F&B dont on lit les comptages.
     */
    resolvedObjectiveConfigs() {
      return this.objectiveEvents
        .map((event) => {
          const meta =
            this.objectiveSource === 'sales' ? null : this.predictionMetaByEventId[event.id]
          const records =
            this.objectiveSource === 'sales'
              ? this.referenceSalesRecords
              : this.predictionRecordsByEventId[event.id] || []
          const configuration = this.resolveConfigForRecords(
            event,
            records,
            meta?.configuration,
            meta?.menuConfig,
          )
          return { event, configuration }
        })
        .filter((entry) => entry.configuration)
    },
    /**
     * Ids des éléments Storage (réserve centrale) sur les configs objectif : même
     * découverte que l'onglet Espaces de stockage (blob de config + builder state),
     * sinon un stockage de type v2 (ex. Container HK) n'est pas déduit de « À commander ».
     */
    storageElementIds() {
      return this.storageDisplayElements.map((el) => el.id)
    },
    /** Ids des shops F&B sur les configs objectif (net stock ingrédients). */
    fbShopElementIds() {
      const ids = new Set()
      this.resolvedObjectiveConfigs.forEach(({ configuration }) => {
        collectFbElements(configuration).forEach((el) => {
          if (el?.id != null) ids.add(String(el.id))
        })
      })
      return Array.from(ids)
    },
    // ── fiche 314-01 — onglet « Espaces de stockage » ────────────────────────
    /** Id d'espace pour le builder state (id résolu, repli slug d'URL). */
    storageSpaceId() {
      return String(this.currentSpace?.id || this.route.params?.spaceId || '')
    },
    /** Projection builder state (store storageInventory) : tous les éléments. */
    storageBuilderElements() {
      return this.store.getters['storageInventory/forSpace'](this.storageSpaceId)
    },
    storageInventoryLoading() {
      return this.store.getters['storageInventory/isFetching'](this.storageSpaceId)
    },
    /** Premier chargement seulement : un rechargement (fermeture d'un drawer) garde l'onglet affiché. */
    storageInventoryFirstLoad() {
      return this.storageInventoryLoading && !this.storageBuilderElements.length
    },
    /**
     * Groupes de l'onglet Espaces de stockage : un groupe par élément Storage
     * des configs objectif (même source que le pool de netting), lignes = stock
     * tampon saisi dans la section Inventaire du 3D Builder (lecture seule ici,
     * le PUT inventaire est full-replace côté Builder).
     *  - tampon   = row.quantity (Builder)
     *  - restant  = restant agrégé de l'élément (aggregateCountsForElements,
     *               Logistic en priorité par nom, repli comptage Inventory par
     *               id, même cascade que le netting)
     *  - nécessaire (défaut) = max(0, tampon − restant BRUT) ; ajusté par un
     *    % par ligne (storagePercents, 0–200) avec précédence sur l'
     *    « Ajustement Global » (storageGlobalPercent/Enabled) — cf.
     *    utils/storageRestock.js. L'ancien override absolu (storageAdjustments)
     *    est abandonné (14/08).
     * Seuils Builder : minStock/maxStock → alertes à 10 % près (B3, front only).
     */
    /** Ids (String) des configs objectif résolues. */
    resolvedObjectiveConfigIds() {
      const ids = new Set()
      this.resolvedObjectiveConfigs.forEach(({ configuration }) => {
        if (configuration?.id != null) ids.add(String(configuration.id))
      })
      return ids
    },
    /**
     * Ids de config pour LIRE les stocks tampons (inventoryByConfig) : d'abord la
     * config DE L'ÉVÉNEMENT objectif (celle de l'inventaire et de la Logistique),
     * puis les configs résolues (hors config synthétique, qui n'existe pas en base).
     */
    bufferConfigIds() {
      const ids = []
      const add = (id) => {
        const s = id == null ? '' : String(id)
        if (s && s !== 'synthetic-restock' && !ids.includes(s)) ids.push(s)
      }
      ;(this.objectiveEvents || []).forEach((ev) => {
        // Id porté par l'événement d'abord : configurationForEvent peut retomber
        // sur une autre config quand cet id est absent de la liste chargée.
        add(ev?.configurationId)
        add(ev?.configuration?.id)
        add(this.configurationForEvent(ev)?.id)
      })
      this.resolvedObjectiveConfigIds.forEach(add)
      return ids
    },
    /**
     * Éléments Storage affichés : UNION de deux découvertes —
     *  1. blob de config (collectStorageElements, `type === 'storage'` strict,
     *     chemin v1 historique du pool de netting) ;
     *  2. builder state (type NORMALISÉ 'storage' + adhésion à une config
     *     objectif ; adhésions inconnues = inclus). Le blob v2 porte des types
     *     'Storage'/code département que le chemin 1 rate — cause du faux
     *     « aucun espace de stockage » constaté sur Auxerre (2 storages réels).
     * Si le filtre d'adhésion élimine TOUT (id de config v1 ≠ id builder), on
     * retombe sur tous les storages de l'espace plutôt que sur un écran vide.
     */
    storageDisplayElements() {
      const out = new Map() // elId → { id, name }
      this.resolvedObjectiveConfigs.forEach(({ configuration }) => {
        collectStorageElements(configuration).forEach((el) => {
          if (el?.id != null) out.set(String(el.id), { id: String(el.id), name: el.name || '' })
        })
      })
      const cfgIds = new Set(this.bufferConfigIds)
      const builderStorages = this.storageBuilderElements.filter(
        (e) => normalizeType(e.type) === 'storage',
      )
      const members = builderStorages.filter(
        (e) => e.configIds == null || e.configIds.some((id) => cfgIds.has(id)),
      )
      ;(members.length ? members : builderStorages).forEach((e) => {
        if (!out.has(e.id)) out.set(e.id, { id: e.id, name: e.name })
      })
      return Array.from(out.values())
    },
    storageRestockGroups() {
      const groups = []
      const elementsById = new Map(this.storageBuilderElements.map((e) => [e.id, e]))
      const cfgIds = this.bufferConfigIds
      // Lignes d'inventaire Builder pour cet élément : configs objectif d'abord,
      // puis clé '' (non scopé), puis — tolérance id de config v1 ≠ id builder —
      // l'unique config porteuse si UNE SEULE a des lignes.
      const pickInventoryRows = (byConfig) => {
        for (const id of cfgIds) {
          if ((byConfig[id] || []).length) return byConfig[id]
        }
        if ((byConfig[''] || []).length) return byConfig['']
        const keys = Object.keys(byConfig).filter((k) => (byConfig[k] || []).length)
        return keys.length === 1 ? byConfig[keys[0]] : []
      }
      this.storageDisplayElements.forEach((el) => {
          const elId = el.id
          const builderEl = elementsById.get(elId)
          const invRows = pickInventoryRows(builderEl?.inventoryByConfig || {})
          // Comptages de CET élément, identité résolue (itemId/sourceId/nom).
          const counted = this.aggregateCountsForElements([elId])
          const rows = invRows
            .filter((r) => {
              // Cochée = affichée (même à tampon 0) ; décochée = exclue (cf. isStorageBufferRow).
              return isStorageBufferRow(r)
            })
            .map((r) => {
              const buffer = Number(r.quantity) || 0
              const wantId = r.menuItemId != null ? String(r.menuItemId) : null
              const wantName = normalizeStr(r.name)
              const wantMpId = r.marketPriceId ? String(r.marketPriceId) : null
              const remaining = counted
                .filter(
                  (c) =>
                    (wantMpId && (c.itemId === wantMpId || c.sourceId === wantMpId)) ||
                    (wantId && (c.itemId === wantId || c.sourceId === wantId)) ||
                    (wantName && normalizeStr(c.name) === wantName),
                )
                .reduce((sum, c) => sum + c.qty, 0)
              const defaultRequired = Math.max(0, buffer - remaining)
              const key = `storage:${elId}:${wantName}`
              const overrideRaw = this.storagePercents[key]
              const hasOverride = overrideRaw != null && overrideRaw !== ''
              const percent = effectiveStoragePercent({
                individual: hasOverride ? normalizeStoragePercent(overrideRaw) : null,
                globalPercent: this.storageGlobalPercent,
                globalEnabled: this.storageGlobalEnabled,
              })
              const required = applyStoragePercent(defaultRequired, percent)
              const minStock = r.minStock != null ? Number(r.minStock) : null
              const maxStock = r.maxStock != null ? Number(r.maxStock) : null
              return {
                key,
                elementId: elId,
                name: r.name,
                unit: r.unit || '',
                menuItemId: wantId,
                marketPriceId: wantMpId,
                buffer,
                remaining,
                defaultRequired,
                percent,
                required,
                adjusted: hasOverride,
                minStock,
                maxStock,
                nearMax: maxStock > 0 && remaining >= 0.9 * maxStock,
              }
            })
          groups.push({
            elementId: elId,
            elementName: builderEl?.name || el?.name || '',
            rows,
          })
      })
      // Tous les groupes sont rendus, même sans ligne : un storage sans tampon
      // affiche son message dédié (srStorageNoBuffer) plutôt que de disparaître.
      return groups
    },
    /** Compteur d'alertes seuils (badge de l'onglet) — capacité seule, le
     *  badge nearMin ayant été retiré des lignes (retour JLH 13/08). */
    storageAlertCount() {
      let n = 0
      this.storageRestockGroups.forEach((g) =>
        g.rows.forEach((r) => {
          if (r.nearMax) n += 1
        }),
      )
      return n
    },
    /** Alertes de seuils min/max (cloche) — nearMax ET nearMin (le nearMin n'a
     *  plus de badge inline mais garde son signal cloche, garde minStock > 0
     *  anti-bruit, cf. utils/storageRestock.detectStorageAlerts). */
    storageAlertsList() {
      const rows = []
      this.storageRestockGroups.forEach((g) =>
        g.rows.forEach((r) =>
          rows.push({
            name: r.name,
            elementId: r.elementId,
            elementName: g.elementName,
            remaining: r.remaining,
            minStock: r.minStock,
            maxStock: r.maxStock,
          }),
        ),
      )
      return detectStorageAlerts(rows)
    },
    /** Signature stable des alertes — cible de watch légère (jamais de
     *  deep-watch sur storageRestockGroups : coût + boucles). */
    storageAlertSignature() {
      return this.storageAlertsList.map((a) => a.dedupeKey).sort().join('|')
    },
    /** Rang « À commander » mémoïsé par ligne storage (pattern buyInfoByItem). */
    storageBuyInfoByKey() {
      const out = {}
      // `required` APRÈS prélèvement du circuit : même chiffre que le Résumé et l'étape 2.
      this.circuitStorageGroups.forEach((group) =>
        group.rows.forEach((row) => {
          out[row.key] = this.storageBuyInfo(row)
        }),
      )
      return out
    },
    /**
     * Conditionnement « Information inventaire » mémoïsé par ligne storage —
     * résolu UNE fois par ligne (la résolution balaye les catalogues), puis
     * consommé par storagePackedEquivalent pour chaque cellule affichée.
     * Quantité 1 : seule la taille du colis compte ici, pas packedCount.
     *
     * Les Market Prices sont ajoutés au balayage POUR CES LIGNES SEULEMENT :
     * une réserve saisie dans le Builder est une ligne libre (`isCustom`, pas de
     * menuItemId) dont le nom ne correspond à aucune recette — « Coca-Cola
     * Original - CAN 33CL » n'existe que côté catalogue d'achat, qui porte
     * justement le conditionnement (inventoryPackaging + packedUnits). Les
     * lignes PDV gardent la résolution recette, inchangée.
     */
    storagePackagingByKey() {
      const out = {}
      this.storageRestockGroups.forEach((group) =>
        group.rows.forEach((row) => {
          out[row.key] = computePackagingForQuantity(
            { itemId: row.menuItemId || undefined, itemName: row.name, unit: row.unit },
            1,
            this.ingredients,
            this.components,
            this.menuItems,
            this.marketPrices,
          )
        }),
      )
      return out
    },
    /**
     * Lignes d'étape 2 des espaces de stockage (réassort du tampon, arrondi au
     * colis), cf. utils/storageRestockLines.js : affichées et figées avec les
     * lignes PDV, lues par la Ventilation de Logistic.
     */
    liveStorageRestockRows() {
      // `required` APRÈS prélèvement (circuit), pas le besoin brut de l'onglet STOCK.
      return buildStorageRestockLines(this.refillStorageGroups, {
        eventIds: this.selectedEvents.map((event) => event.id),
        eventNames: this.selectedEvents.map((event) => this.eventLabel(event)),
        packagingFor: (row, quantity) =>
          computePackagingForQuantity(
            { itemId: row.menuItemId || undefined, itemName: row.name, unit: row.unit },
            quantity,
            this.ingredients,
            this.components,
            this.menuItems,
            this.marketPrices,
          ),
      })
    },
    /**
     * Lignes de RÉAPPRO STORAGE prêtes pour la feuille de course : une par
     * ligne stockage de l'étape 2 (quantité déposée = quantité achetée pour le
     * stockage), fournisseur résolu par la même cascade que le mode ingrédients
     * (resolveIngredientSupplier). Consommé par nettedShopping.
     */
    /** Fournisseurs qui livrent l'espace (`sites`) ; null tant que la liste manque. */
    spaceSupplierIds() {
      const spaceId = this.route.params?.spaceId
      if (!spaceId || !this.bomSuppliers.length) return null
      return new Set(
        this.bomSuppliers
          .filter((s) => (s?.sites || []).map(String).includes(String(spaceId)))
          .map((s) => String(s.id)),
      )
    },
    storageRefillLines() {
      return this.liveStorageRestockRows.map((row) => {
        // Ligne connue par son seul nom : l'homonyme livré dans l'espace, pas le premier venu.
        const homonymId = row.itemId
          ? null
          : pickSpaceHomonym({
              itemName: row.itemName,
              ingredients: this.ingredients,
              marketPrices: this.marketPrices,
              spaceSupplierIds: this.spaceSupplierIds,
            })
        const ref = findStockReference(
          { itemId: row.itemId || homonymId || undefined, itemName: row.itemName },
          this.ingredients,
          this.components,
          this.menuItems,
        )
        const isMenuItem = !!ref && this.menuItems.some((m) => m.id === ref.id)
        // Article qui n'est pas une recette (emballage, réserve du Builder) : seul le
        // Market Price porte le fournisseur, retrouvé par id puis par nom.
        const storageMp = isMenuItem || ref?.marketPriceId || ref?.marketPrice?.id
          ? null
          : pickStorageMarketPrice({
              marketPriceId: row.marketPriceId,
              itemName: row.itemName,
              marketPrices: this.marketPrices,
              spaceSupplierIds: this.spaceSupplierIds,
            })
        const supplier = this.resolveIngredientSupplier({
          itemType: isMenuItem ? 'MenuItem' : 'Ingredient',
          supplierId: storageMp?.supplierId || ref?.supplierId || ref?.supplier?.id || null,
          marketPriceId: storageMp?.id || ref?.marketPriceId || ref?.marketPrice?.id || null,
          sourceId: ref?.sourceId != null ? ref.sourceId : ref?.id || null,
          key: ref?.id || null,
        })
        return {
          itemKey: row.itemKey,
          itemName: row.itemName,
          unit: row.unit || ref?.unit || '',
          itemId: row.itemId || (ref?.id != null ? String(ref.id) : null),
          sourceId: ref?.sourceId != null ? String(ref.sourceId) : null,
          storageRefill: row.restockQuantity,
          fromStorage: true,
          storageName: row.shopName,
          supplier,
        }
      })
    },
    // ── fiche 314-01 — Item Supplier Name (onglet PDV à stocker) ─────────────
    /** Options Good Type/Category du drawer (mêmes stores que Market Prices —
     *  fetch déclenché à l'ouverture, cf. openSupplierEdit + le drawer). */
    drawerGoodTypeOptions() {
      return (this.store.getters['marketPriceTypes/marketPriceTypes'] || [])
        .map((t) => t?.name)
        .filter(Boolean)
    },
    drawerProductCategories() {
      return this.store.getters['productCategories/productCategories'] || []
    },
    /** Droit d'édition des Market Prices (même clé que la route dédiée). */
    canEditMarketPrices() {
      const can = this.store.getters['auth/can']
      return typeof can === 'function' ? !!can('menu.fb.marketPrices') : false
    },
    /**
     * Fournisseur affiché par ligne de la page courante (pattern buyInfoByItem,
     * mémoïsé). Même cascade que la feuille de course : findStockReference puis
     * marketPriceId → marketPrices. `marketPriceRow` = ligne brute du store
     * inventory, passée telle quelle au drawer d'édition.
     */
    /** Fournisseur des lignes de l'onglet STOCK (carte au gabarit PDV). */
    storageSupplierByKey() {
      const ctx = {
        marketPrices: this.marketPrices,
        suppliers: this.bomSuppliers.length ? this.bomSuppliers : this.suppliers,
      }
      const out = {}
      this.storageRestockGroups.forEach((group) =>
        group.rows.forEach((row) => { out[row.key] = storageRowSupplier(row, ctx) }),
      )
      return out
    },
    supplierInfoByItem() {
      const out = {}
      for (const item of this.filteredStockSettingsRows) {
        const meta = this.stockItemMetaByItem[item.itemKey]
        if (meta?.hasReference) out[item.itemKey] = { supplierName: meta.supplierName, marketPriceRow: meta.marketPriceRow }
      }
      return out
    },
    /**
     * Fournisseur, type et catégorie de TOUTES les lignes de l'étape 1 (les
     * filtres portent sur la liste entière, pas sur la page). Fournisseur : même
     * cascade que la feuille de course. Type et catégorie : ceux du Market Price
     * de la ligne (référentiel dynamique, texte goodType / category en repli).
     * `hasReference` = fournisseur ou Market Price trouvé (affichage de la ligne).
     */
    stockItemMetaByItem() {
      const out = {}
      for (const item of this.stockSettingsRows) {
        const ref = findStockReference(item, this.ingredients, this.components, this.menuItems)
        const isComponent = this.isComponentRow(item)
        // Sans fiche recette (article libre, catalogue partiel) : le Market Price
        // trouvé par id ou par nom (comme le Résumé commande) porte le fournisseur.
        const fallbackMp = !ref && !isComponent
          ? resolveMarketPrice({ name: item.itemName, marketPriceId: item.marketPriceId }, this.marketPrices)
          : null
        if (!ref && !isComponent && !fallbackMp) continue
        let marketPriceId = ref?.marketPriceId || ref?.marketPrice?.id || fallbackMp?.id || null
        let supplierId = ref?.supplierId || ref?.supplier?.id || null
        const mp = marketPriceId
          ? this.marketPrices.find((m) => m.id === marketPriceId) || null
          : null
        if (!supplierId && mp) supplierId = mp.supplierId || mp.supplier?.id || mp.supplier
        const supplier =
          (this.bomSuppliers.find((s) => s.id === supplierId) ||
            this.suppliers.find((s) => s.id === supplierId)) ??
          null
        const supplierName =
          supplier?.name || mp?.supplierRel?.name || mp?.supplier?.name || null
        const { typeName, categoryName } = marketPriceTypeCategory(
          mp,
          this.store.getters['marketPriceTypes/marketPriceTypes'] || [],
          this.store.getters['marketPriceCategories/marketPriceCategories'] || [],
        )
        out[item.itemKey] = {
          hasReference: !!(supplierName || mp),
          supplierName: supplierName || (mp ? this.t('srSupplierUndefined') : ''),
          marketPriceRow: mp,
          // Un composant n'a pas de type de Market Price : type système « Composant ».
          typeName: isComponent ? this.t('srStockTypeComponent') : typeName,
          categoryName,
        }
      }
      return out
    },
    stockFilterOptions() {
      return buildStockFilterOptions(this.stockSettingsRows, this.stockItemMetaByItem)
    },
    /** Σ des tampons PDV par article (ceux déjà utilisés par targetWithBuffer). */
    stockBufferByItem() {
      const out = {}
      this.liveRestockRowsAll.forEach((row) => {
        const buffer = Number(row.bufferQuantity) || 0
        if (buffer > 0) out[row.itemKey] = (out[row.itemKey] || 0) + buffer
      })
      return out
    },
    /** 1er évènement sélectionné (contexte nav ?event= / comptages) — la
     *  sélection elle-même est multiple (selectedEventIds). */
    selectedEventId() {
      return this.selectedEventIds[0] || null
    },
    /**
     * Évènements PRÉDITS = matchs À VENIR (non terminés) ayant une prédiction
     * Event Predict, du plus proche au plus lointain (utils/restockUpcomingEvents.js).
     * Enrichis pour le picker : nom, date, showTime, config, scénarios (versions).
     */
    predictedEvents() {
      return upcomingPredictedEvents({
        events: this.events,
        predictedIds: this.predictedEventIds,
        now: new Date(),
        timeZone: this.spaceTimeZone,
      })
        .map((event) => {
          const versions = this.versionsForEvent(event.id)
          return {
            id: event.id,
            name: this.eventLabel(event),
            dateLabel: this.eventDateLabel(event),
            showTime: event.sessions?.[0]?.showTime || '',
            configName: this.configurationNameForEvent(event),
            date: event.eventDate || event.date || null,
            scenarios: versions.map((v) => ({
              id: v.id,
              name: v.name,
              revenue: v.adjustedTotalRevenue ?? v.totalRevenue ?? null,
              units: this.scenarioTotalUnits(v),
            })),
          }
        })
    },
    stockRowsRaw() {
      const grouped = new Map()

      this.objectiveEvents.forEach((event) => {
        // Méta EventPredict (lue depuis localStorage) : config + menuConfig + %
        // ajustés → reproduit EXACTEMENT ce qu'EventPredict a calculé.
        const meta = this.objectiveSource === 'sales' ? null : this.predictionMetaByEventId[event.id]
        const records =
          this.objectiveSource === 'sales'
            ? this.referenceSalesRecords
            : this.predictionRecordsByEventId[event.id] || []
        // Choisit une config qui CONTIENT réellement les shops des records (le
        // fallback par défaut peut renvoyer une config homonyme VIDE). En dernier
        // recours, reconstruit une config synthétique depuis les records.
        const configuration = this.resolveConfigForRecords(
          event,
          records,
          meta?.configuration,
          meta?.menuConfig,
        )
        if (!configuration) return
        const selectedMenuItems = meta?.menuConfig
          ? meta.menuConfig
          : deriveSelectedMenuItemsByShop(configuration, records)
        const predictedRows = buildStockRequirements({
          configuration,
          menuItems: this.menuItems,
          components: this.components,
          predictedRecords: records,
          selectedMenuItems,
          quantityAdjustments: meta?.quantityAdjustments || undefined,
          closedShopNames: this.closedShopNames,
          unavailableItems: this.unavailableStockItems,
        })
        // Stock tampon PDV (page Stockage) : lignes de besoin portant bufferQuantity.
        const rows = applyPdvBuffers(
          predictedRows,
          collectPdvBuffers({
            configuration,
            builderElements: this.storageBuilderElements,
            cfgIds: this.bufferConfigIds,
            closedShopNames: this.closedShopNames,
            marketPrices: this.marketPrices,
          }),
        )

        rows.forEach((row) => {
          const key = `${row.shopId}|||${row.itemKey}`
          const eventName = this.eventLabel(event)
          const existing = grouped.get(key)
          if (existing) {
            existing.totalQuantity += row.totalQuantity
            existing.bufferQuantity = Math.max(existing.bufferQuantity || 0, row.bufferQuantity || 0)
            if (!existing.eventIds.includes(event.id)) existing.eventIds.push(event.id)
            if (!existing.eventNames.includes(eventName)) existing.eventNames.push(eventName)
            row.sources.forEach((source) => {
              const previous = existing.sources.find(
                (s) => s.menuItemName === source.menuItemName && s.unit === source.unit,
              )
              if (previous) {
                previous.menuItemQuantity += source.menuItemQuantity
                previous.componentQuantity += source.componentQuantity
              } else {
                existing.sources.push({ ...source })
              }
            })
          } else {
            grouped.set(key, {
              ...row,
              eventIds: [event.id],
              eventNames: [eventName],
              sources: row.sources.map((source) => ({ ...source })),
            })
          }
        })
      })

      return Array.from(grouped.values()).sort((a, b) => {
        const shopCmp = String(a.shopName).localeCompare(String(b.shopName))
        if (shopCmp) return shopCmp
        return String(a.itemName).localeCompare(String(b.itemName))
      })
    },
    /** Étape 1 — calcul VIVANT (catalogue + prédictions du moment). */
    liveStockSettingsRows() {
      const grouped = new Map()
      this.stockRowsRaw.forEach((row) => {
        const existing = grouped.get(row.itemKey)
        if (existing) {
          existing.totalQuantity += row.totalQuantity
          existing.shopIds.add(row.shopId)
          ;(row.sources || []).forEach((source) => {
            const sourceKey = source.menuItemId || source.menuItemName
            const previous = existing.sources.find(
              (candidate) => (candidate.menuItemId || candidate.menuItemName) === sourceKey,
            )
            if (previous) previous.componentQuantity += Number(source.componentQuantity) || 0
            else existing.sources.push({ ...source })
          })
        } else {
          grouped.set(row.itemKey, {
            itemKey: row.itemKey,
            itemId: row.itemId,
            sourceId: row.sourceId,
            itemName: row.itemName,
            unit: row.unit,
            totalQuantity: row.totalQuantity,
            shopIds: new Set([row.shopId]),
            sources: (row.sources || []).map((source) => ({ ...source })),
          })
        }
      })
      return Array.from(grouped.values())
        .map((row) => ({
          ...row,
          shopCount: row.shopIds.size,
          sourceNames: Array.from(new Set(row.sources.map((source) => source.menuItemName).filter(Boolean))),
          recipeComponents: this.recipeComponentsForStockItem(row),
        }))
        .sort((a, b) => String(a.itemName).localeCompare(String(b.itemName)))
    },
    /**
     * Étape 1 affichée : PHOTO du plan chargé, sinon calcul vivant. Les lignes
     * figées (stockLines) ne portent ni sources ni recipeComponents — l'étape 1
     * d'un plan est volontairement gelée (relancer une génération passe par le
     * dialogue de détachement, cf. guardPlanEdit).
     */
    stockSettingsRows() {
      if (!this.loadedPlan) return this.liveStockSettingsRows
      return (this.loadedPlan.stockLines || []).map((line) => ({
        ...line,
        itemId: null,
        sourceId: null,
        shopIds: new Set(),
        shopCount: 0,
        sources: [],
        sourceNames: [],
        recipeComponents: [],
      }))
    },
    stockFiltersActive() {
      return !!(this.stockFilterType || this.stockFilterCategory || this.stockFilterSupplier)
    },
    filteredStockSettingsRows() {
      const base = filterStockRowsByMeta(this.stockSettingsRows, this.stockItemMetaByItem, {
        type: this.stockFilterType,
        category: this.stockFilterCategory,
        supplier: this.stockFilterSupplier,
      })
      const q = (this.stockSearch || '').trim().toLowerCase()
      if (!q) return base
      return base.filter((row) => {
        const searchable = [
          row.itemName,
          ...(row.sourceNames || []),
          ...(row.recipeComponents || []).map((component) => component.name),
        ].join(' ').toLowerCase()
        return searchable.includes(q)
      })
    },
    /** Pagination de la liste étape 1 (pied de carte, contrôles au centre). */
    stockCompositionGroups() {
      const groups = new Map()
      this.stockSettingsRows.forEach((row) => {
        ;(row.sources || []).forEach((source) => {
          if (!source.menuItemName) return
          const key = String(source.menuItemId || source.menuItemName)
          if (!groups.has(key)) groups.set(key, { key, name: source.menuItemName, components: new Map() })
          const group = groups.get(key)
          const previous = group.components.get(row.itemKey)
          if (previous) previous.totalQuantity += Number(source.componentQuantity) || 0
          else {
            group.components.set(row.itemKey, {
              itemKey: row.itemKey,
              itemName: row.itemName,
              unit: row.unit,
              totalQuantity: Number(source.componentQuantity) || 0,
            })
          }
        })
      })
      return Array.from(groups.values())
        .map((group) => ({
          ...group,
          components: Array.from(group.components.values())
            .sort((a, b) => String(a.itemName).localeCompare(String(b.itemName))),
        }))
        .filter((group) => group.components.length > 1)
        .sort((a, b) => String(a.name).localeCompare(String(b.name)))
    },
    visibleStockCompositionGroups() {
      const q = (this.stockSearch || '').trim().toLowerCase()
      if (!q) return this.stockCompositionGroups
      return this.stockCompositionGroups.filter((group) =>
        [group.name, ...group.components.map((component) => component.itemName)]
          .join(' ')
          .toLowerCase()
          .includes(q),
      )
    },
    allStockSelected() {
      const rows = this.stockSettingsRows
      return rows.length > 0 && rows.every((r) => !this.stockExcluded[r.itemKey])
    },
    stockSettingsSignature() {
      return this.stockSettingsRows.map((row) => row.itemKey).sort().join('|')
    },
    /**
     * Étape 2 — calcul VIVANT (catalogue + comptages du moment), TOUTES lignes
     * (BUG-296-01 : la ventilation étape 1 a besoin des lignes à dépôt nul et
     * des articles exclus — le filtre d'affichage vit dans liveRestockRows).
     */
    liveRestockRowsAll() {
      return this.stockRowsRaw.map((row) => {
        const targetQuantity = targetWithBuffer(
          this.adjustedQuantity(row.totalQuantity, row.unit, row.itemKey, row.shopId),
          row.bufferQuantity,
        )
        // Packaging de référence (taille de colis) pour décoder le comptage
        // packed/loose — la taille ne dépend pas de la quantité passée.
        const packagingRef = this.packagingForItem(row, targetQuantity)
        const remainingQuantity = this.remainingQuantityForRow(row, packagingRef)
        const rawGap = Math.max(0, targetQuantity - remainingQuantity)
        // Le packedCount porte sur le MANQUE (ce qu'on dépose), pas sur la cible.
        const packaging = this.packagingForItem(row, rawGap)
        // Un article conditionné se réarme en colis ENTIERS : la quantité
        // suggérée est la couverture des colis (0,7 kg en paquets de 0,5 kg →
        // 2 paquets → 1 kg). Sans « Inventory Information », arrondi historique.
        // Lot 4 — sans conditionnement, arrondi au SUPÉRIEUR : `roundForUnit`
        // ramenait 0,64 kg de manque à 0,6 kg déposé, donc un manque non couvert.
        const restockQuantity = packaging
          ? coveredQuantityForPackaging(packaging)
          : ceilForUnit(rawGap, row.unit)
        return {
          ...row,
          rowKey: `${row.shopId}|||${row.itemKey}`,
          targetQuantity,
          remainingQuantity,
          restockQuantity,
          packaging,
          // Origine du restant (Logistic ou comptage inventaire), lue par la Ventilation.
          remainingFromLogistic:
            lookupLogisticRemaining(this.logisticRemainingIndex, row.shopId, row.itemName) != null,
          // BUG-296-01 : gap / surplusLoose (reste en vrac) / finalStock
          // (stock final prévu) portés par chaque ligne, formule unique.
          ...computeRestockOutcome({ targetQuantity, remainingQuantity, restockQuantity }),
          // BUG-288-01 : détail « utilisé dans » par menu item. Les parts portent
          // sur le BESOIN (targetQuantity), pas sur « À déposer » — le restant du
          // PDV n'est pas attribuable à un plat plutôt qu'à un autre.
          sourceBreakdown: this.buildSourceBreakdown(row),
        }
      })
    },
    /**
     * Scénario de réarmement complet (utils/restockScenario) : UN seul appel pur qui
     * regroupe circuit article, réserves après prélèvement, circuit ingrédient et
     * netting de la feuille de course. Les computed ci-dessous ne font que le lire.
     * Uniquement des computed : tout suit instantanément le curseur.
     */
    restockScenario() {
      return computeRestockScenario({
        liveRestockRowsAll: this.liveRestockRowsAll,
        stockExcluded: this.stockExcluded,
        liveStockSettingsRows: this.liveStockSettingsRows,
        storageRestockGroups: this.storageRestockGroups,
        shoppingMode: this.shoppingMode,
        shoppingGenerated: this.shoppingGenerated,
        hasLoadedPlan: !!this.loadedPlan,
        shopPackSizeFor: (row, quantity) => packSizeForPackaging(this.packagingForItem(row, quantity)),
        storagePackSizeFor: (row, quantity) =>
          packSizeForPackaging(
            computePackagingForQuantity(
              { itemId: row.menuItemId || undefined, itemName: row.name, unit: row.unit },
              quantity,
              this.ingredients,
              this.components,
              this.menuItems,
              this.marketPrices,
            ),
          ),
        ingredientPackSizeFor: (item, quantity) => packSizeForPackaging(this.packagingForItem(item, quantity)),
        // Demande NON filtrée par la recherche ; agrégée seulement en mode ingrédients.
        ingredientInputs: () => ({
          items: this.ingredientRequirementGroups.flatMap((g) => g.items),
          shopEntries: this.aggregateCountsForElements(this.fbShopElementIds),
          storageEntries: this.aggregateCountsForElements(this.storageElementIds),
        }),
      })
    },
    /** Circuit article (étape 1) : flux PDV, transferts, achat, flux des réserves. */
    restockCircuit() {
      return this.restockScenario.circuit
    },
    /** Groupes de réserve dont `required` est celui du circuit (après prélèvement). */
    circuitStorageGroups() {
      return this.restockScenario.storageGroups
    },
    /**
     * Groupes de réserve dont `required` sert au réassort (étape 2, feuille de course).
     * En mode ingrédients il vient du circuit ingrédient : une même réserve peut donc
     * avoir un nécessaire différent de celui du circuit article (étapes 1 et 2 PDV).
     */
    refillStorageGroups() {
      return this.restockScenario.refillStorageGroups
    },
    /** Étape 2 affichable : lignes à déposer, hors articles exclus. */
    liveRestockRows() {
      const shopRows = this.liveRestockRowsAll.filter((row) => row.restockQuantity > 0 && !this.stockExcluded[row.itemKey])
      return attachCircuitFlow(shopRows, {
        allRows: this.liveRestockRowsAll,
        flowByShopRow: this.restockCircuit.flowByShopRow,
        transfersByItem: this.restockCircuit.transfersByItem,
      })
        // Réassort des stockages (partie 4 Ventilation), après les PDV.
        .concat(this.liveStorageRestockRows)
    },
    /** Chantier 388 : lignes PDV vivantes groupées par article (drawer + « Mixte »). */
    stockShopRowsByItem() {
      return groupRowsByItemKey(this.liveRestockRowsAll)
    },
    /** Données prêtes à afficher du drawer PDV de l'article ouvert. */
    shopsDrawerData() {
      const itemKey = this.shopsDrawerItemKey
      if (itemKey == null) return null
      const item = this.liveStockSettingsRows.find((row) => row.itemKey === itemKey)
      const rows = this.stockShopRowsByItem[itemKey] || []
      const itemPercent = this.stockAdjustment(itemKey)
      const unit = item?.unit || rows[0]?.unit
      const circuit = buildItemCircuitDisplay({
        rows,
        itemKey,
        flowByShopRow: this.restockCircuit.flowByShopRow,
        transfers: this.restockCircuit.transfersByItem[itemKey],
        packSize: rows.length ? this.circuitPackSizeOf(rows[0]) : null,
        toBuy: this.restockCircuit.orderByItem[itemKey],
        format: (quantity) => this.formatLooseQuantity(quantity, unit),
      })
      return {
        itemName: item?.itemName || rows[0]?.itemName || '',
        itemPercent,
        totalRequired: this.formatLooseQuantity(
          rows.reduce((sum, row) => sum + (Number(row.gap) || 0), 0),
          item?.unit || rows[0]?.unit,
        ),
        totalDeposit: this.formatTotalDeposit(rows),
        toOrder: item ? this.buyInfo(item).main : '',
        circuit: circuit.header,
        // Conditionnement de l'article : dit les colis du circuit (« 2 fûts de 30 L »).
        packaging: this.circuitPackaging(rows[0], unit),
        rows: rows.map((row) => {
          const overrideRaw = this.stockShopPercents[shopPercentKey(row.shopId, itemKey)]
          return {
            circuit: circuit.byShop[String(row.shopId)],
            shopId: row.shopId,
            shopName: row.shopName,
            predicted: this.formatLooseQuantity(row.totalQuantity, row.unit),
            remaining: this.formatLooseQuantity(row.remainingQuantity, row.unit),
            required: this.formatLooseQuantity(row.gap, row.unit),
            requiredOk: !(row.gap > 0),
            deposit: this.formatRestockQuantity(row),
            percent: effectiveShopPercent({
              shopPercents: this.stockShopPercents,
              itemPercents: this.stockAdjustments,
              shopId: row.shopId,
              itemKey,
            }),
            overridden: overrideRaw != null,
          }
        }),
      }
    },
    /**
     * BUG-296-01, réduit au Lot 2 — agrégat grain ARTICLE pour l'étape 1.
     * L'affichage n'en lit plus que predictedQuantity / remainingQuantity /
     * targetQuantity (les autres champs restent calculés : étape 2 et snapshot
     * de plan les consomment toujours).
     * Plan chargé : valeurs FIGÉES des stockLines (absentes sur les plans
     * sauvegardés avant le changement → bloc masqué) ; sinon agrégat vivant.
     */
    stockOutcomeByItem() {
      if (this.loadedPlan) {
        const byItem = {}
        ;(this.loadedPlan.stockLines || []).forEach((line) => {
          if (line && line.itemKey != null && line.gap !== undefined) byItem[line.itemKey] = line
        })
        return byItem
      }
      return aggregateRestockOutcomesByItem(this.liveRestockRowsAll)
    },
    /**
     * « À commander » par article (étape 1) = achat pour les PDV du circuit
     * (restockCircuit : surplus des PDV, puis stock des réserves, puis achat),
     * en unité de ligne. Article décoché, absent de la map, affiché avec un tiret. Mémoïsé ;
     * le template ne fait que des lookups O(1).
     * TOUJOURS l'état vivant (agrégat live, jamais la photo du plan) : c'est
     * cette map que `buildPlanPayload` fige en `buyQuantity` — la sourcer sur
     * `stockOutcomeByItem` (qui bascule sur la photo) figerait des nulls.
     */
    liveStockOrderByItem() {
      // Étape ② (stock des réserves) comprise dans le circuit : pas de second netting ici.
      return this.restockCircuit.orderByItem
    },
    /**
     * Lot 3 — rang ACHAT prêt à afficher, pour la PAGE COURANTE seulement.
     * Mémoïsé : le template lit 5 champs par ligne, et `buyInfo` résout un
     * packaging (parcours des catalogues) — l'appeler depuis le template le
     * referait à chaque lecture et à chaque re-render.
     */
    buyInfoByItem() {
      const out = {}
      for (const item of this.filteredStockSettingsRows) out[item.itemKey] = this.buyInfo(item)
      return out
    },
    /**
     * « À commander » affiché à l'étape 1 : calcul vivant hors plan, sinon
     * `buyQuantity` FIGÉ des stockLines de la photo. Plans sauvegardés avant
     * l'ajout du champ (ou article exclu) → clé absente → « — ».
     */
    stockOrderByItem() {
      if (!this.loadedPlan) return this.liveStockOrderByItem
      const out = {}
      for (const line of this.loadedPlan.stockLines || []) {
        // `!= null` d'abord : Number(null) === 0, qui passerait isFinite et
        // afficherait « Rien à acheter » au lieu de « — ».
        if (line && line.itemKey != null && line.buyQuantity != null && Number.isFinite(Number(line.buyQuantity))) {
          out[line.itemKey] = Number(line.buyQuantity)
        }
      }
      return out
    },
    /**
     * Étape 2 affichée : PHOTO du plan (avec corrections « À déposer »
     * appliquées via les valeurs figées), sinon calcul vivant. Les ~10
     * consommateurs aval (filtres, groupes, compteurs, exports, impression)
     * passent tous par ici — aucun d'eux ne distingue figé/vivant.
     */
    restockRows() {
      if (!this.loadedPlan) return this.liveRestockRows
      return applyPlanEdits(this.loadedPlan.restockLines || [], this.lineOverrides)
    },
    /** Events réellement présents dans la feuille (id + label), pour le filtre. */
    restockEventOptions() {
      const idsInRows = new Set()
      this.restockRows.forEach((row) => (row.eventIds || []).forEach((id) => idsInRows.add(id)))
      return this.selectedEvents
        .filter((event) => idsInRows.has(event.id))
        .map((event) => ({ id: event.id, label: this.eventLabel(event) }))
    },
    filteredRestockRows() {
      let rows = this.restockRows
      if (this.restockEventFilter) {
        rows = rows.filter((row) => (row.eventIds || []).includes(this.restockEventFilter))
      }
      const q = (this.restockSearch || '').trim().toLowerCase()
      if (!q) return rows
      return rows.filter((row) => {
        const sourceNames = (row.sources || []).map((s) => s.menuItemName).join(' ')
        const eventNames = (row.eventNames || []).join(' ')
        const haystack = [row.shopName, row.itemName, sourceNames, eventNames]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
        return haystack.includes(q)
      })
    },
    restockGroupsByShop() {
      const groups = new Map()
      this.filteredRestockRows.forEach((row) => {
        if (!groups.has(row.shopId)) {
          groups.set(row.shopId, { shopId: row.shopId, shopName: row.shopName, rows: [] })
        }
        groups.get(row.shopId).rows.push(row)
      })
      return Array.from(groups.values())
    },
    /** True dès qu'au moins un shop a un menu assigné (feature « non rattachés »). */
    restockAssignmentActive() {
      return this.restockAssignmentByName instanceof Map && this.restockAssignmentByName.size > 0
    },
    /** Groupes par shop scindés en `assigned` (au menu du PDV) vs `unmapped`. */
    restockGroupsByShopSplit() {
      const active = this.restockAssignmentActive
      const groups = new Map()
      this.filteredRestockRows.forEach((row) => {
        if (!groups.has(row.shopId)) {
          groups.set(row.shopId, {
            shopId: row.shopId,
            shopName: row.shopName,
            assigned: [],
            unmapped: [],
          })
        }
        const g = groups.get(row.shopId)
        if (active && !this.restockRowAssigned(row)) g.unmapped.push(row)
        else g.assigned.push(row)
      })
      return Array.from(groups.values())
    },
    restockGroupsByItem() {
      const groups = new Map()
      this.filteredRestockRows.forEach((row) => {
        if (!groups.has(row.itemKey)) {
          groups.set(row.itemKey, { itemKey: row.itemKey, itemName: row.itemName, rows: [] })
        }
        groups.get(row.itemKey).rows.push(row)
      })
      // Détail « utilisé dans » cumulé sur tous les PDV du groupe (BUG-288-01).
      groups.forEach((group) => {
        const byName = new Map()
        group.rows.forEach((row) => {
          ;(row.sourceBreakdown || []).forEach((source) => {
            const previous = byName.get(source.key)
            if (previous) previous.quantity += source.quantity
            else byName.set(source.key, { ...source })
          })
        })
        group.sourceBreakdown = Array.from(byName.values()).sort(
          (a, b) => b.quantity - a.quantity,
        )
      })
      return Array.from(groups.values()).sort((a, b) =>
        String(a.itemName).localeCompare(String(b.itemName)),
      )
    },
    /** Pagination étape 2 : groupes de la vue active (PDV ou article). */
    activeRestockGroups() {
      return this.restockViewMode === 'shop'
        ? this.restockGroupsByShopSplit
        : this.restockGroupsByItem
    },
    restockPageCount() {
      return Math.max(1, Math.ceil(this.activeRestockGroups.length / this.groupPageSize))
    },
    pagedRestockGroups() {
      const start = (this.restockPage - 1) * this.groupPageSize
      return this.activeRestockGroups.slice(start, start + this.groupPageSize)
    },
    /** Pagination étape 3 : sections fournisseur (l'aperçu latéral, l'export
     *  CSV et l'impression restent sur la liste COMPLÈTE shoppingGroups). */
    shoppingPageCount() {
      return Math.max(1, Math.ceil(this.displayedShoppingGroups.length / this.groupPageSize))
    },
    pagedShoppingGroups() {
      const start = (this.shoppingPage - 1) * this.groupPageSize
      return this.displayedShoppingGroups.slice(start, start + this.groupPageSize)
    },
    /** Groupes de l'onglet affiché : fournisseurs (Produits finis / Ingrédients)
     *  ou cuisines (Composants), les seconds habillés comme des fournisseurs. */
    displayedShoppingGroups() {
      if (this.shoppingTab === 'components') {
        return buildKitchenShoppingGroups(this.componentKitchenGroups, this.store.getters['kitchens/kitchens'] || [])
      }
      return this.shoppingGroups
    },
    /** Groupes affichés + montant à payer par fournisseur (même prix que le Résumé commande). */
    suppliersPanelGroups() {
      return withSupplierAmounts(this.displayedShoppingGroups, {
        marketPriceFor: (item) => {
          const ref = findStockReference(item, this.ingredients, this.components, this.menuItems)
          const mpId = item.marketPriceId || ref?.marketPriceId || ref?.marketPrice?.id || null
          return resolveMarketPrice({ name: item.itemName, marketPriceId: mpId }, this.marketPrices)
        },
        packagingFor: (item, qty) => this.packagingForItem(item, qty),
      })
    },
    shoppingSupplierGroups() {
      const supplierMap = new Map()

      // Lignes stockage exclues : leur achat passe par le réassort injecté après
      // netting (storageRefillLines), un seul chemin vers l'achat.
      this.restockRows.filter((row) => !isStorageRestockLine(row)).forEach((row) => {
        const reference = findStockReference(
          row,
          this.ingredients,
          this.components,
          this.menuItems,
        )
        // Fiche sans fournisseur : celui du Market Price, comme le réassort stockage
        // et le mode ingrédients (sinon le même article se scinde en deux groupes).
        const referenceMpId = reference?.marketPriceId || reference?.marketPrice?.id || null
        const referenceMp = referenceMpId ? this.marketPrices.find((m) => m.id === referenceMpId) : null
        const mpSupplierId =
          reference?.supplierId ||
          reference?.supplier?.id ||
          reference?.supplier ||
          referenceMp?.supplierId ||
          referenceMp?.supplier?.id ||
          '__unknown_supplier__'
        // Catalogue /suppliers complet d'abord (le store analyse n'en a qu'un
        // sous-ensemble), comme resolveIngredientSupplier.
        const mpSupplier =
          this.bomSuppliers.find((s) => s.id === mpSupplierId) ||
          this.suppliers.find((s) => s.id === mpSupplierId)
        const mpSupplierName =
          mpSupplier?.name ||
          referenceMp?.supplierRel?.name ||
          referenceMp?.supplier?.name ||
          null
        // Sans fournisseur, un article fabriqué en cuisine (composant ou Menu Item
        // « Ready for sale = Yes ») se commande auprès de sa cuisine.
        const kitchenGroup = mpSupplierName
          ? null
          : resolveKitchenGroup(
              reference,
              this.isComponentRow(row),
              this.store.getters['kitchens/kitchens'] || [],
              { local: this.t('srKitchenLocal'), undefined: this.t('srKitchenUndefined') },
            )
        const supplierId = kitchenGroup ? kitchenGroup.supplierId : mpSupplierId
        const supplier = kitchenGroup ? null : mpSupplier
        const resolvedName = kitchenGroup ? kitchenGroup.supplierName : mpSupplierName
        // Pas de nom inventé : fournisseur introuvable = « Fournisseur non défini ».
        const supplierName = resolvedName || this.t('srSupplierUndefined')

        if (!supplierMap.has(supplierId)) {
          supplierMap.set(supplierId, {
            supplierId,
            supplierName,
            supplierUndefined: !resolvedName,
            supplierEmail: kitchenGroup
              ? kitchenGroup.supplierEmail
              : supplier?.email || supplier?.contactEmail || supplier?.contact?.email || '',
            supplierPhone: kitchenGroup
              ? kitchenGroup.supplierPhone
              : supplier?.phone || supplier?.telephone || supplier?.contactPhone || supplier?.contact?.phone || '',
            itemMap: new Map(),
          })
        }

        const group = supplierMap.get(supplierId)
        const item = group.itemMap.get(row.itemKey) || {
          itemKey: row.itemKey,
          itemName: row.itemName,
          unit: row.unit,
          quantity: 0,
          packaging: row.packaging,
          shopNames: [],
          // Identité pour le matching Storage (feuille de course) + diagnostic.
          itemId: row.itemId || null,
          sourceId: row.sourceId || null,
          predicted: 0,
          shopOnHand: 0,
        }
        item.quantity += row.restockQuantity
        // Diagnostic : besoin prédit (avant stock) et restant compté DANS les shops.
        // En mode produits finis, item.quantity est DÉJÀ net du stock shop
        // (Σ restockQuantity) — ces deux champs ne servent qu'à l'affichage.
        item.predicted += Number(row.targetQuantity) || 0
        item.shopOnHand += Number(row.remainingQuantity) || 0
        if (!item.shopNames.includes(row.shopName)) item.shopNames.push(row.shopName)
        item.packaging = this.packagingForItem(row, item.quantity)
        group.itemMap.set(row.itemKey, item)
      })

      const groups = Array.from(supplierMap.values())
        .map((group) => ({
          supplierId: group.supplierId,
          supplierName: group.supplierName,
          supplierUndefined: group.supplierUndefined,
          supplierEmail: group.supplierEmail,
          supplierPhone: group.supplierPhone,
          items: Array.from(group.itemMap.values()).sort((a, b) =>
            String(a.itemName).localeCompare(String(b.itemName)),
          ),
        }))
        .sort((a, b) => String(a.supplierName).localeCompare(String(b.supplierName)))

      const q = (this.shoppingSearch || '').trim().toLowerCase()
      if (!q) return groups
      return groups
        .map((group) => ({
          ...group,
          items: group.items.filter((item) => {
            const haystack = [group.supplierName, item.itemName, ...(item.shopNames || [])]
              .filter(Boolean)
              .join(' ')
              .toLowerCase()
            return haystack.includes(q)
          }),
        }))
        .filter((group) => group.items.length > 0)
    },
    /**
     * Demande au niveau MENU ITEM (avant explosion), par PDV — entrée du BOM.
     * Même boucle objectiveEvents que stockRowsRaw, mais s'arrête au plat
     * (buildMenuItemDemand) au lieu d'éclater en composants.
     */
    menuItemDemandRows() {
      const byKey = new Map()
      this.objectiveEvents.forEach((event) => {
        const meta = this.objectiveSource === 'sales' ? null : this.predictionMetaByEventId[event.id]
        const records =
          this.objectiveSource === 'sales'
            ? this.referenceSalesRecords
            : this.predictionRecordsByEventId[event.id] || []
        const configuration = this.resolveConfigForRecords(
          event,
          records,
          meta?.configuration,
          meta?.menuConfig,
        )
        if (!configuration) return
        const selectedMenuItems = meta?.menuConfig
          ? meta.menuConfig
          : deriveSelectedMenuItemsByShop(configuration, records)
        const demand = buildMenuItemDemand({
          configuration,
          menuItems: this.menuItems,
          predictedRecords: records,
          selectedMenuItems,
          quantityAdjustments: meta?.quantityAdjustments || undefined,
          closedShopNames: this.closedShopNames,
          unavailableItems: this.unavailableStockItems,
        })
        demand.forEach((d) => {
          const key = `${d.shopId}|||${d.menuItemId}`
          const prev = byKey.get(key)
          if (prev) prev.quantity += d.quantity
          else byKey.set(key, { ...d })
        })
      })
      return Array.from(byKey.values())
    },
    /**
     * Menu items vendus dont la recette manque alors que la feuille de course
     * vivante est affichée en mode ingrédients (clé triée, '' si rien à charger).
     * Après un rechargement, l'état « générée » est restauré sans passer par
     * « Générer » : sans ce déclencheur, chaque plat restait « Sans fournisseur
     * (ingrédients manquants) », et la feuille enregistrée aussi.
     */
    missingRecipeIdsKey() {
      if (this.loadedPlan || !this.shoppingGenerated || this.shoppingMode !== 'ingredients') return ''
      const ids = new Set(this.menuItemDemandRows.map((d) => d.menuItemId).filter(Boolean))
      return [...ids].filter((id) => !this.recipeByMenuItemId[id]).sort().join(',')
    },
    /**
     * Onglet « Composants par cuisine » : lignes d'étape 1 qui sont des composants,
     * quantité = « À commander » de l'étape 1 (stockOrderByItem : vivante, ou
     * figée dans la photo si un plan est chargé), groupées par cuisine du
     * composant. Libellé colis = celui de l'étape 1 (buyInfo). PdV : uniquement
     * en calcul vivant (la photo d'un plan ne les porte pas).
     */
    componentKitchenGroups() {
      if (this.shoppingTab !== 'components' || !this.shoppingGenerated) return []
      const orders = this.componentOrders.map((order) => {
        const buy = this.buyInfo(order.source)
        const shopNames = this.loadedPlan
          ? []
          : [...new Set((this.stockShopRowsByItem[order.itemKey] || []).map((r) => r.shopName).filter(Boolean))]
        return { ...order, orderMain: buy.main, orderSub: buy.sub, shopNames }
      })
      return groupComponentOrdersByKitchen(orders, {
        labels: { local: this.t('srKitchenLocal'), undefined: this.t('srKitchenUndefined') },
        search: this.shoppingSearch,
      })
    },
    /** CA prédit HT des versions sélectionnées (même valeur que les cartes de version), pour la marge. */
    storagePredictedRevenue() {
      if (this.objectiveSource !== 'forecast') return null
      return selectedPredictedRevenue(this.predictedEvents, this.selectedEventIds, this.selectedScenarioByEventId)
    },
    /** Catalogue des composants (recettes hydratées si disponibles). */
    componentCatalog() {
      return mergeFreshComponents(this.components, this.hydratedComponents)
    },
    /** Composants à commander de l'étape 1 (avec leur définition), base du résumé et de la carte. */
    componentOrders() {
      return collectComponentOrders({
        rows: this.stockSettingsRows,
        components: this.componentCatalog,
        orderByItem: this.stockOrderByItem,
        kitchens: this.store.getters['kitchens/kitchens'] || [],
      })
    },
    /** Lignes de l'onglet STOCK : vivantes, ou photo figée du plan chargé. */
    summaryStorageLines() {
      return this.loadedPlan ? this.restockRows.filter((row) => row.elementType === 'storage') : this.liveStorageRestockRows
    },
    /** Carte COMMANDE COMPOSANTS : cuisine, « À commander » de l'étape 1, coût (unitCost x quantité). */
    componentOrdersPanel() {
      return buildComponentOrdersPanel(this.componentOrders, {
        quantityLabel: (order) => this.buyInfo(order.source).main,
        labels: { local: this.t('srKitchenLocal'), undefined: this.t('srKitchenUndefined') },
      })
    },
    /** Résumé commande (colonne droite, étape 1) : logique dans utils/restockStorageSummary. */
    storageSummary() {
      const shopRowsByItem = this.loadedPlan
        ? groupRowsByItemKey(this.restockRows.filter((row) => row.elementType !== 'storage'))
        : this.stockShopRowsByItem
      const storageRows = this.circuitStorageGroups.flatMap((g) => g.rows)
      return buildStorageSummary({
        rows: this.stockSettingsRows,
        orderByItem: this.stockOrderByItem,
        excluded: this.stockExcluded,
        // Les composants ne s'achètent pas à un fournisseur : leurs ingrédients les remplacent.
        excludeRow: (row) => this.isComponentRow(row),
        extraDemands: componentIngredientDemands(this.componentOrders, this.componentCatalog),
        includeStorage: this.summaryIncludeStorage,
        storageLines: this.summaryStorageLines,
        marketPriceFor: (row) => {
          const ref = findStockReference(row, this.ingredients, this.components, this.menuItems)
          const mpId = row.marketPriceId || ref?.marketPriceId || ref?.marketPrice?.id || null
          return resolveMarketPrice({ name: row.itemName, marketPriceId: mpId }, this.marketPrices)
        },
        packagingFor: (row, qty) => this.packagingForItem(row, qty),
        buyLabel: (row) => this.buyInfo(row).main,
        quantityLabel: (row, qty) => this.buyInfoForQuantity(row, qty).main,
        shopRowsByItem,
        storageRows,
        // Transferts entre PDV : état vivant du circuit, absent quand un plan figé est chargé.
        transfersByItem: this.loadedPlan ? {} : this.restockCircuit.transfersByItem,
      })
    },
    /** Feuille de course en mode INGRÉDIENTS : explosion BOM groupée par fournisseur. */
    ingredientRequirementGroups() {
      return buildIngredientRequirements({
        demand: this.menuItemDemandRows,
        recipeByMenuItemId: this.recipeByMenuItemId,
        // BUG-292-01 : sans ce catalogue hydraté, l'éclatement composant →
        // ingrédients est inerte et la feuille de course s'arrête au composant.
        components: this.componentCatalog,
        resolveSupplier: (line) => this.resolveIngredientSupplier(line),
      })
    },
    /** Demande ingrédients filtrée par la recherche (affichage). */
    shoppingIngredientGroups() {
      const groups = this.ingredientRequirementGroups
      const q = (this.shoppingSearch || '').trim().toLowerCase()
      if (!q) return groups
      return groups
        .map((group) => ({
          ...group,
          items: group.items.filter((item) => {
            const haystack = [group.supplierName, item.itemName, ...(item.shopNames || [])]
              .filter(Boolean)
              .join(' ')
              .toLowerCase()
            return haystack.includes(q)
          }),
        }))
        .filter((group) => group.items.length > 0)
    },
    /**
     * Groupes bruts (avant soustraction du stock) selon le mode.
     * Produits finis = déjà net du stock shop (via restockRows) ; ingrédients =
     * demande théorique brute (aucune soustraction).
     */
    shoppingGroupsRaw() {
      return this.shoppingMode === 'ingredients'
        ? this.shoppingIngredientGroups
        : this.shoppingSupplierGroups
    },
    /**
     * Feuille de course NETTE = besoin − stock. Deux niveaux (Règle métier) :
     *  - stock DANS les shops → réduit le besoin (déjà fait en produits finis ;
     *    agrégé sur tous les shops et soustrait ici en ingrédients) ;
     *  - stock EN STORAGE (réserve centrale) → réduit la quantité à acheter.
     * Le Storage ne touche jamais le restock d'un shop précis. Chaque comptage
     * Storage consommé est marqué ; les non consommés (stock présent mais sans
     * item prédit) remontent dans `unmatchedStorage` (jamais jetés en silence).
     * Retour : { groups (item.quantity = quantité à acheter), unmatchedStorage }.
     */
    nettedShopping() {
      const rawGroups = this.shoppingGroupsRaw
      const storagePool = preparePool(this.aggregateCountsForElements(this.storageElementIds))

      const groups = rawGroups
        .map((group) => ({
          ...group,
          items: group.items
            .map((item) => {
              // Netting du scénario : produits finis (achat du circuit article) ou
              // ingrédients (achat du circuit ingrédient, stock PDV additionné).
              const { restockNeed, shopOnHand, predicted, storageOnHand, buyQuantity } =
                this.restockScenario.netShoppingItem(item)
              // Le pool des réserves ne sert plus qu'à marquer le stock rattaché
              // (unmatchedStorage) ; l'achat vient toujours du circuit.
              consumeFromPool(item, storagePool)
              return {
                ...item,
                predicted,
                shopOnHand,
                storageOnHand,
                // Part du besoin couverte sans achat (réserves, transferts) ; la
                // vue la lit en priorité, storageOnHand reste pour le rejeu des plans.
                coveredWithoutPurchase: storageOnHand,
                restockNeed,
                buyQuantity,
                // La quantité affichée / exportée = ce qu'il reste à acheter.
                quantity: buyQuantity,
                // Packaging recalculé sur la quantité NETTE (packedCount juste) ;
                // renvoie null pour un item non emballé → comportement inchangé.
                packaging: this.packagingForItem(item, buyQuantity),
              }
            })
            // Un article entièrement couvert par le stock (buy = 0) sort de la
            // liste de courses (mais son comptage Storage reste « consommé »).
            .filter((item) => item.buyQuantity > 0),
        }))
        .filter((group) => group.items.length > 0)

      const unmatchedStorage = storagePool.filter((e) => !e.matched && e.qty > 0)

      // fiche 314-01 — réapprovisionnement des ESPACES DE STOCKAGE : demande
      // ADDITIVE, injectée APRÈS consumeFromPool (jamais avant : le pool
      // netterait sa propre demande de refill → double comptage). Le nécessaire
      // vient du circuit (tampon − (restant − prélevé)) : ce que l'achat a retiré
      // au titre d'une réserve est racheté ici (grain ingrédient en mode
      // ingrédients, grain article en produits finis).
      const refills = this.storageRefillLines
      // itemKey de ligne stockage → itemKey de l'article qui porte son réassort
      // (figé en coefficients `refill`, cf. storageRefillCoeffs).
      const refillTargets = {}
      if (refills.length) {
        const bySupplier = new Map(groups.map((g) => [g.supplierId, g]))
        refills.forEach((line) => {
          const sup = line.supplier || {}
          // Article déjà acheté pour les PDV : le stockage suit le même fournisseur.
          let group = findPurchaseFor(groups, line)?.group || bySupplier.get(sup.supplierId)
          if (!group) {
            group = {
              supplierId: sup.supplierId,
              supplierName: sup.supplierName,
              supplierEmail: sup.supplierEmail || '',
              supplierPhone: sup.supplierPhone || '',
              items: [],
            }
            bySupplier.set(sup.supplierId, group)
            groups.push(group)
          }
          // Upsert : si l'article est déjà acheté (besoin PDV), on AJOUTE le
          // refill à sa quantité ; sinon nouvelle ligne marquée fromStorage.
          const existing = group.items.find(
            (it) =>
              (line.itemId &&
                (String(it.itemId) === String(line.itemId) ||
                  String(it.sourceId) === String(line.itemId))) ||
              normalizeStr(it.itemName) === normalizeStr(line.itemName),
          )
          if (existing) {
            existing.quantity += line.storageRefill
            existing.buyQuantity = existing.quantity
            existing.storageRefill = (existing.storageRefill || 0) + line.storageRefill
            existing.fromStorage = true
            if (line.storageName && !(existing.shopNames || []).includes(line.storageName)) {
              existing.shopNames = [...(existing.shopNames || []), line.storageName]
            }
            existing.packaging = this.packagingForItem(existing, existing.quantity)
            refillTargets[line.itemKey] = existing.itemKey
          } else {
            const item = {
              itemKey: line.itemKey,
              itemName: line.itemName,
              unit: line.unit,
              itemId: line.itemId,
              sourceId: line.sourceId,
              quantity: line.storageRefill,
              buyQuantity: line.storageRefill,
              restockNeed: line.storageRefill,
              predicted: line.storageRefill,
              shopOnHand: 0,
              storageOnHand: 0,
              storageRefill: line.storageRefill,
              fromStorage: true,
              fromStorageOnly: true,
              shopNames: line.storageName ? [line.storageName] : [],
              packaging: null,
            }
            item.packaging = this.packagingForItem(item, item.quantity)
            group.items.push(item)
            refillTargets[line.itemKey] = item.itemKey
          }
        })
        // Groupes ajoutés en fin de liste : on re-trie comme les groupes amont.
        groups.sort((a, b) => String(a.supplierName).localeCompare(String(b.supplierName)))
      }

      return { groups, unmatchedStorage, refillTargets }
    },
    /** Étape 3 — feuille de course nette VIVANTE. */
    liveShoppingGroups() {
      return this.nettedShopping.groups
    },
    /**
     * Étape 3 affichée : rejeu de la PHOTO (deltas de corrections × coefficients
     * de recette figés, netting Storage et packaging rejoués sur les valeurs
     * figées — jamais le catalogue vivant), sinon calcul vivant. La recherche
     * est appliquée après coup en mode plan (le mode vivant la porte plus haut,
     * dans shoppingSupplierGroups / shoppingIngredientGroups).
     */
    shoppingGroups() {
      if (!this.loadedPlan) return this.liveShoppingGroups
      const groups = recomputeShoppingFromOverrides(this.loadedPlan, this.lineOverrides)
      const q = (this.shoppingSearch || '').trim().toLowerCase()
      if (!q) return groups
      return groups
        .map((group) => ({
          ...group,
          items: group.items.filter((item) => {
            const haystack = [group.supplierName, item.itemName, ...(item.shopNames || [])]
              .filter(Boolean)
              .join(' ')
              .toLowerCase()
            return haystack.includes(q)
          }),
        }))
        .filter((group) => group.items.length > 0)
    },
    /**
     * Storage non rattaché affiché à l'étape 3 : figé dans meta pour un plan
     * chargé (une photo n'est jamais recalculée), vivant sinon.
     */
    displayedUnmatchedStorage() {
      if (this.loadedPlan) return this.loadedPlan.meta?.unmatchedStorage || []
      return this.nettedShopping.unmatchedStorage
    },
    /** Onglets Feuille de course et Ventilation actifs : commande générée ou ouverte. */
    ordersUnlocked() {
      return !!this.restockGenerated && !!this.shoppingGenerated
    },
    /** Droit d'écriture sur les plans (BUG-19 : restockBoard seul = lecture). */
    canWritePlans() {
      const can = this.store.getters['auth/can']
      return typeof can === 'function' ? !!can('front.fb.restock') : false
    },
    /** Métadonnées du plan chargé (bandeau) — nom depuis la liste si dispo. */
    loadedPlanMeta() {
      if (!this.loadedPlanId) return null
      return (
        (this.plans || []).find((p) => p.id === this.loadedPlanId) ||
        { id: this.loadedPlanId, name: this.loadedPlan?.name || '' }
      )
    },
    /** Nom du plan en cours de modification (bannière). */
    editingPlanName() {
      if (!this.editingPlanId) return ''
      return (this.plans || []).find((p) => p.id === this.editingPlanId)?.name || ''
    },
    confirmedRestockCount() {
      return this.restockRows.filter((row) => this.isRestocked(row.rowKey)).length
    },
    shoppingItemsCount() {
      return this.displayedShoppingGroups.reduce((sum, g) => sum + (g.items?.length || 0), 0)
    },
    restockCompletionRatio() {
      if (!this.restockRows.length) return 0
      return this.confirmedRestockCount / this.restockRows.length
    },
    /** Snapshot persisté dans la DB locale (entrées + sorties durables). */
    restockPersistSnapshot() {
      return {
        objectiveSource: this.objectiveSource,
        referenceEventId: this.referenceEventId,
        selectedEventIds: this.selectedEventIds,
        stockAdjustments: this.stockAdjustments,
        restockedRows: this.restockedRows,
        restockGenerated: this.restockGenerated,
        shoppingGenerated: this.shoppingGenerated,
        restockViewMode: this.restockViewMode,
        currentStep: this.currentStep,
        stockExcluded: this.stockExcluded,
        // Chantier 388 : % par PDV (extras du PUT, blob jsonb opaque).
        stockShopPercents: this.stockShopPercents,
        // Envoyé dans les `extras` du PUT (restock.api.js) : un backend plus
        // ancien en whitelist stricte retombe sur le noyau sans lui.
        loadedPlanId: this.loadedPlanId,
        // Commande en modification (étape 1 depuis une commande) : survit au refresh.
        editingPlanId: this.editingPlanId,
        // fiche 314-01 / maquette 14-08 — état de l'onglet Espaces de stockage
        // (extras aussi : blob jsonb opaque, aucun changement backend).
        storagePercents: this.storagePercents,
        storageGlobalPercent: this.storageGlobalPercent,
        storageGlobalEnabled: this.storageGlobalEnabled,
        sourceInventoryEventId: this.sourceInventoryEventId,
      }
    },
    overviewMetrics() {
      const shops = new Set(this.restockRows.filter((row) => !isStorageRestockLine(row)).map((row) => row.shopId)).size
      return [
        {
          label: this.t('srMetricEvents'),
          value: this.selectedEvents.length,
          icon: 'mdi-calendar-star',
          color: 'primary',
        },
        {
          label: this.t('srMetricStockItems'),
          value: this.stockSettingsRows.length,
          icon: 'mdi-package-variant-closed',
          color: 'grey',
        },
        {
          label: this.t('srMetricShopsToDeliver'),
          value: shops,
          icon: 'mdi-store',
          color: 'grey',
        },
        {
          label: this.t('srMetricConfirmed'),
          value: `${this.confirmedRestockCount}/${this.restockRows.length}`,
          icon: 'mdi-checkbox-marked-circle-outline',
          color: 'success',
        },
      ]
    },
  },
  watch: {
    // Composants arrivés après loadAll (backend lent) : relance l'hydratation des
    // recettes, sinon ensureComponentsHydrated restait no-op (liste vide à l'appel).
    'components.length'(n) {
      if (n) this.ensureComponentsHydrated()
    },
    // Catalogue renouvelé dans le store (retour sur la page) : recettes à relire.
    components(_fresh, previous) {
      if (!previous?.length) return
      this.componentsHydrated = false
      this.ensureComponentsHydrated()
    },
    // Évènement d'objectif d'une autre config : PdV fermés et assignation menu
    // sont propres à la config (cache par config dans loadRestockShopAssignment).
    objectiveEvents() {
      this.loadRestockShopAssignment()
    },
    missingRecipeIdsKey(key) {
      if (key) this.ensureRecipesLoaded()
    },
    // Les 3 routes de l'espace sont keepAlive : au changement d'espace, le
    // composant survit — sans ce watcher, un plan de l'espace X resterait
    // affiché sur l'espace Y. On repart en mode vivant + liste de plans vierge.
    'route.params.spaceId'(spaceId, previous) {
      if (!spaceId || spaceId === previous) return
      this.editingPlanId = null
      this.detachPlan({ silent: true })
      this.plansApi.reset()
      this.entryPlanHandled = false
      this.planDupDecision = null
      if (this.plansAvailable !== false) {
        // Hors Event Predict, l'espace s'ouvre sur sa dernière commande sauvegardée.
        Promise.resolve(this.plansApi.refresh(spaceId))
          .then(() => this.openLatestPlanOnEntry())
          .catch(() => {})
      }
      // Inventaire source : liste et choix sont scopés à l'espace.
      this.sourceInventoryEventId = null
      this.inventoryReconciliations = []
      this.loadInventoryReconciliations(spaceId)
    },
    // Choix persisté dont le document n'existe plus (supprimé côté serveur) →
    // retour silencieux à la cascade automatique.
    sourceInventoryOptions(options) {
      if (!this.sourceInventoryEventId) return
      if (this.inventoryReconciliationsLoading) return
      if (!this.inventoryReconciliations.length) return
      const known = options.some((o) => o.value === this.sourceInventoryEventId)
      if (!known) this.sourceInventoryEventId = null
    },
    selectedEventIds: {
      deep: true,
      handler() {
        this.refreshSelectedPredictions()
        this.resetGeneratedOutputs()
        this.loadPreviousInventory()
      },
    },
    stockSettingsSignature() {
      this.ensureStockItemDefaults()
    },
    // Les listes rétrécissent (recherche, filtres, régénération) → on reste
    // sur une page valide.
    restockPageCount(count) {
      if (this.restockPage > count) this.restockPage = count
    },
    shoppingPageCount(count) {
      if (this.shoppingPage > count) this.shoppingPage = count
    },
    restockSearch() {
      this.restockPage = 1
    },
    // Notifications cloche des seuils min/max storage : déclenchées quand la
    // liste d'alertes change (données inventaire/builder résolues), dédupées
    // par montage de vue (_storageAlertsNotified, non réactif).
    storageAlertSignature() {
      this.emitStorageAlertNotifications()
    },
    // Deep-link cloche pendant que l'instance keepAlive est vivante (mounted ne
    // re-tourne pas) : appliquer ?step= / ?tab=storage. Garde route.name
    // OBLIGATOIRE — une instance keepAlive observe toutes les routes.
    'route.query'(q) {
      if (this.route.name !== 'space-restock') return
      const step = this.reachableStep(SLUG_STEPS[q?.step])
      if (step && step !== this.currentStep) this.goToStep(step)
      if (q?.tab === 'storage') this.stockTab = 'storage'
      // Écran déjà vivant (keepAlive) : nouvelle arrivée depuis Event Predict pour un match.
      if (q?.from === 'predict' && q?.event && this.entryPlanHandled) this.onPredictArrivalAlive(q)
    },
    restockViewMode() {
      this.restockPage = 1
    },
    restockEventFilter() {
      this.restockPage = 1
    },
    restockEventOptions(options) {
      // L'event filtré a quitté la sélection (ou n'a plus de lignes) → retour à « tous ».
      if (this.restockEventFilter && !options.some((o) => o.id === this.restockEventFilter)) {
        this.restockEventFilter = null
      }
    },
    objectiveSource() {
      this.resetGeneratedOutputs()
      this.loadReferenceSales()
      // BUG-296-01 — le countsEventId dépend du mode (forecast/reference) :
      // sans rechargement, la ventilation étape 1 garde l'inventaire de
      // l'ancien ancrage.
      this.loadPreviousInventory()
    },
    referenceEventId() {
      this.loadReferenceSales()
    },
    // Persistance DB locale : tout changement d'état réarmement est sauvegardé.
    restockPersistSnapshot: {
      deep: true,
      handler(snapshot) {
        this.persistRestockState(snapshot)
      },
    },
    // Avertit le compteur UNE fois que le catalogue produits est incomplet pour
    // cet espace : les quantités prévues s'affichent (fallback feuille) mais
    // recettes / packaging / liste de courses sont dégradés. immediate pour
    // couvrir le cas déjà-dégradé au montage.
    forecastCatalogDegraded: {
      immediate: true,
      handler(isDegraded) {
        if (isDegraded && !this._warnedCatalogDegraded) {
          this._warnedCatalogDegraded = true
          this.showSnackbar(this.t('srSnackCatalogDegraded'), 'warning')
        }
      },
    },
  },
  created() {
    // Dédup des notifications de seuils storage : une par (espace, élément,
    // item, type de seuil) et par montage de vue. Set NON réactif (pattern
    // _restockPutTimer) — keepAlive : survit aux allers-retours d'onglets,
    // se vide à la vraie re-navigation.
    this._storageAlertsNotified = new Set()
    // Une seule exécution en vol par clé (utils/singleFlight.js) : inventaire précédent et
    // lectures réseau du lot « assignation menu par PdV ». Non réactif.
    this._previousInventoryFlight = createSingleFlight()
    this._assignmentFlight = createSingleFlight()
    // Lectures réseau de l'inventaire précédent (stock Logistique, inventaires par event) : au
    // chargement, loadPreviousInventory tourne 3 fois de suite avec les mêmes paramètres ; en
    // production chaque tour relisait tout (~1,2 s pour le stock Logistique). Un résultat récent
    // (15 s) est réutilisé, sauf demande « fraîche » (utils/recentFlight.js). Non réactif.
    this._recentReads = createRecentFlight({ ttlMs: 15000 })
  },
  async mounted() {
    // Active le Teleport une fois la cible du v-app-bar parent présente dans le DOM.
    this.$nextTick(() => { this.headerReady = true })
    // Historique des plans (best-effort, jamais bloquant) : un 404 = module
    // backend absent → panneau masqué (plansAvailable = false).
    const mountSpaceId = this.route.params?.spaceId
    const plansReady = mountSpaceId ? this.plansApi.refresh(mountSpaceId) : Promise.resolve()
    // GET restock-state ne dépend que de l'espace : on le lance maintenant, il est consommé par
    // restoreRestockState (à la fin de loadAll) au lieu d'être attendu en série à ce moment-là.
    this._restockStatePrefetch = startRestockStatePrefetch(mountSpaceId, RESTOCK_STATE_IO)
    // Sélecteur « Inventaire source » : liste des inventaires sauvegardés.
    if (mountSpaceId) this.loadInventoryReconciliations(mountSpaceId)
    // Cuisines (e-mail / téléphone de l'onglet Composants) : cache 15 min du module.
    this.store.dispatch('kitchens/fetchKitchens').catch(() => {})
    await this.loadAll()
    await plansReady
    // Commande en modification restaurée mais supprimée entre-temps : on l'oublie.
    if (this.editingPlanId && !(this.plans || []).some((p) => p.id === this.editingPlanId)) this.editingPlanId = null
    await this.openLatestPlanOnEntry()
    // Assistant : le panneau de l'étape active doit s'afficher déplié. L'URL
    // (?step=) prime sur l'étape restaurée (deep-link / refresh / partage).
    const urlStep = this.reachableStep(SLUG_STEPS[this.route.query?.step])
    this.goToStep(urlStep || this.currentStep)
    // Deep-link cloche (?tab=storage) : atterrir sur l'onglet Espaces de
    // stockage de l'étape 1.
    if (this.route.query?.tab === 'storage') this.stockTab = 'storage'
    // Flux Inventaire → Sauvegarder : on arrive avec ?action=shopping pour
    // générer directement la feuille de course (par fournisseur / ingrédient).
    if (this.route.query?.action === 'shopping') {
      await this.autoGenerateShopping()
    }
  },
  activated() {
    // keepAlive : l'écran Inventaire partage inventory.inventoryCounts et le
    // vide (clearContext) ou l'écrase (loadInventory pre/post). Au retour sur
    // le réarmement, on resynchronise le pool Storage de l'étape 1 — sinon
    // « À commander » diverge avant/après la génération de l'étape 2 (qui
    // recharge l'inventaire via generateRestockTable). Première activation
    // ignorée : elle tire en même temps que mounted(), et loadAll() appelle
    // déjà loadPreviousInventory(). Le store dédoublonne les appels en vol.
    // Retour sur l'écran : lecture neuve (le stock Logistique a pu bouger entre-temps).
    if (this._restockActivatedOnce) this.loadPreviousInventory({ fresh: true })
    else this._restockActivatedOnce = true
  },
  beforeUnmount() {
    // Annule un PUT /restock-state en attente → pas d'appel sur composant démonté.
    clearTimeout(this._restockPutTimer)
    clearTimeout(this._planCorrectionsTimer)
  },
  methods: {
    openStorageSpots(product) {
      if (!product?.name || !this.storageSpaceId) return
      this.storageSpotsProduct = product
      this.storageSpotsOpen = true
    },
    /** Fermeture du drawer : relit l'inventaire (tampons, réassort, résumé commande). */
    /** « Paramétrer » d'un stockage sans tampon : drawer des stocks tampons de ce stockage. */
    openStorageBuffers(group) {
      if (!group?.elementId || !this.storageSpaceId) return
      this.storageBuffersTarget = { elementId: String(group.elementId), name: group.elementName }
      this.storageBuffersOpen = true
    },
    onStorageSpotsClosed() {
      this.loadStorageInventory(this.storageSpaceId, { force: true })
    },
    async loadAll() {
      this.loading = true
      try {
        const spaceId = this.route.params?.spaceId
        // Force loadSpace si l'espace diffère OU si le catalogue menuItems est
        // vide (buildStockRequirements en a besoin pour les recettes ; sinon 0 ligne).
        if (spaceId && (
          !this.currentSpace ||
          String(this.currentSpace.id) !== String(spaceId) ||
          !this.menuItems.length ||
          // Catalogue recette absent ou en échec : loadSpace le recharge (le cache
          // « fresh » de 15 min ne le réutilise pas tant qu'il n'est pas complet).
          !this.store.state.analyse?.recipeCatalogLoaded
        )) {
          await this.store.dispatch('analyse/loadSpace', spaceId)
        }
        // Stock Logistique : il ne dépend pas des catalogues, seulement des ids de config. On rejoue
        // les ids lus à la dernière visite de cet espace dès la fin de la phase 1, au lieu d'attendre
        // la chaîne summary, versions BDD, sélection (utils/restockEarlyLogistic.js). Même clé de
        // partage que loadLogisticRemaining : mémoire juste = un seul appel, fausse = l'appel normal repart.
        startEarlyLogisticRead({
          spaceId,
          configIds: typeof window !== 'undefined' ? recallLogisticConfigIds(window.localStorage, spaceId) : [],
          validConfigIds: (this.configurations || []).map((cfg) => cfg.id),
          recentReads: this._recentReads,
          loadIndex: loadLogisticRemainingIndex,
        })
        this.store.dispatch('inventory/loadMarketPrices')
        this.store.dispatch('inventory/loadPackagingTypes')
        // Noms de type / catégorie des Market Price (filtres de l'étape 1, cache TTL).
        this.store.dispatch('marketPriceTypes/fetchMarketPriceTypes').catch(() => {})
        this.store.dispatch('marketPriceCategories/fetchMarketPriceCategories').catch(() => {})
        // fiche 314-01 — stock tampon des espaces de stockage (builder state,
        // TTL 15 min). Après loadSpace : l'id résolu prime sur le slug d'URL.
        this.loadStorageInventory(this.currentSpace?.id || spaceId)
        // fiche 314-01 — noms fournisseurs dès l'étape 1 (chips + drawer).
        this.ensureBomSuppliers()
        // Recettes des composants dès l'étape 1 (ingrédients du résumé commande).
        this.ensureComponentsHydrated()

        // #7 — si on arrive depuis l'inventaire/predict avec ?event=<id> et que
        // c'est un event passé, on le prend comme référence d'objectif.
        const queryEventId = this.route?.query?.event || null
        // Date prévue de l'évènement passée depuis EventPredict (?date=ISO).
        const queryDate = this.route?.query?.date || null
        if (queryDate) this.plannedEventDate = queryDate
        // Matchs à venir prédits : un seul summary API (repli local si échec), puis les
        // versions de ces matchs pour que chaque carte ait ses scénarios et son CA prédit.
        const hasLocalPrediction = (id) =>
          localDb.getEventPredictVersions(id).length > 0 || this.hasSavedPrediction(id)
        this.predictedEventIds = await resolvePredictedEventIds(
          this.futureEvents.map((e) => e.id),
          hasLocalPrediction,
        )
        await this.syncBddVersions(this.predictedEventIds)
        // Seuls les ids de la liste (matchs à venir prédits) sont sélectionnables :
        // un ?event= ou un cookie vers un match passé est ignoré.
        const listedIds = new Set(this.predictedEvents.map((e) => e.id))
        const queryListed = !!queryEventId && listedIds.has(queryEventId)
        // Fallback sans ?event= : dernier event prédit mémorisé (cookie local).
        let cookieEvent = null
        if (!queryEventId) {
          const last = localDb.getLastPredictedEvent(this.route?.params?.spaceId)
          if (last?.eventId && listedIds.has(last.eventId)) cookieEvent = last
        }
        const queryEventIsPast = !!queryEventId &&
          this.pastEvents.some((e) => String(e.id) === String(queryEventId))
        // Nav explicite (liste / cookie) prime sur l'état persisté.
        const hasNavEvent = queryListed || !!cookieEvent

        // Référence ventes (mode masqué, non touché) : event passé.
        if (queryEventIsPast) {
          this.referenceEventId = queryEventId
        }
        if (!this.referenceEventId && this.pastEvents.length) {
          this.referenceEventId = this.pastEvents[this.pastEvents.length - 1].id
        }
        if (queryListed && !this.selectedEventIds.includes(queryEventId)) {
          this.selectedEventIds = [queryEventId]
          this.objectiveSource = 'forecast'
          this.ensureDefaultScenario(queryEventId)
        } else if (cookieEvent && !this.selectedEventIds.includes(cookieEvent.eventId)) {
          this.selectedEventIds = [cookieEvent.eventId]
          this.objectiveSource = 'forecast'
          this.ensureDefaultScenario(cookieEvent.eventId)
          if (!this.plannedEventDate && cookieEvent.date) this.plannedEventDate = cookieEvent.date
        }
        // Défaut si rien : le prochain match prédit (1er de la liste).
        if (!this.selectedEventIds.length && this.predictedEvents.length) {
          this.selectedEventIds = [this.predictedEvents[0].id]
          this.objectiveSource = 'forecast'
          this.ensureDefaultScenario(this.predictedEvents[0].id)
        }
        // Date prévue par défaut = date de l'event sélectionné si pas de ?date=.
        if (!this.plannedEventDate && this.selectedEventIds.length) {
          const ev = this.events.find((e) => String(e.id) === String(this.selectedEventIds[0]))
          if (ev) this.plannedEventDate = ev.eventDate || ev.date || null
        }
        // Le catalogue (menuItems, composants, coûts) arrive en PHASE 2 (enrichissement
        // async de loadSpace), APRÈS l'await. Sans lui, buildStockRequirements ne trouve
        // aucune recette → 0 ligne. Le squelette reste jusqu'à « prêt » : chaque
        // ressource est arrivée ou en échec définitif (bandeau + Réessayer), plus de
        // coupure à 6 s sur un catalogue partiel.
        await this.catalogApi.waitUntilReady()
        // Les composants sont là : recettes dès l'étape 1 (no-op si déjà fait).
        this.ensureComponentsHydrated()
        // Les versions BDD des matchs prédits sont déjà rapatriées (plus haut), AVANT le calcul.
        this.refreshSelectedPredictions()
        // Assignation menu par shop (NestJS) → split « non rattachés » en step 2.
        this.loadRestockShopAssignment()
        // Pas de « fresh » ici : au premier chargement rien n'est gardé, et un chargement
        // « frais » ne rejoindrait pas une lecture déjà en vol (appels en plus).
        await this.loadPreviousInventory()
        this.ensureStockItemDefaults()
        // DB locale : restaure l'état réarmement persisté (sélection, ajustements,
        // lignes confirmées, tableaux générés) — survit au reload sans backend.
        // Une nav explicite (?event=) prime : on ne réécrit pas objectif/sélection.
        await this.restoreRestockState({ keepNavSelection: hasNavEvent })
      } catch (err) {
        this.showSnackbar(err?.message || this.t('srSnackLoadError'), 'error')
      } finally {
        this.stateRestoreDone = true
        this.loading = false
      }
    },
    /** Bouton « Réessayer » du bandeau : ne relance que les ressources en échec. */
    async retryCatalogLoad() {
      if (this.catalogRetrying) return
      this.catalogRetrying = true
      try {
        await this.catalogApi.retryFailed(this.route.params?.spaceId)
        this.ensureComponentsHydrated()
      } finally {
        this.catalogRetrying = false
      }
    },
    /**
     * Restaure l'état réarmement depuis la DB locale (localStorage).
     * @param {{keepNavSelection?: boolean}} [opts] keepNavSelection : arrivée
     *   via ?event= explicite → on NE réécrit PAS objectif/sélection/référence
     *   (sinon l'état persité écrase la nav et la page devient inactionnable).
     */
    async restoreRestockState(opts = {}) {
      const spaceId = this.route.params?.spaceId
      // 1) Source autoritaire : API (sauf démo / API déjà tombée cette session). Réutilise la
      // lecture lancée au montage si elle existe pour cet espace, sinon appel direct.
      const prefetch = this._restockStatePrefetch || null
      this._restockStatePrefetch = null
      let saved = await readRestockState({ spaceId, prefetch, ...RESTOCK_STATE_IO }) // null si aucun état en BDD
      // 2) Fallback localStorage (API null / down / démo).
      if (!saved) saved = localDb.getRestockState(spaceId)
      if (!saved) return
      // Miroir localStorage (cas où l'état vient de l'API).
      localDb.setRestockState(spaceId, saved)
      this.restoringState = true
      // Arrivée via ?event= (Event Predict) : la commande de la dernière session appartient à un
      // autre match. Ne pas la restaurer (loadedPlanId / editingPlanId), sinon « Mettre à jour »
      // réécrit cette commande avec le match ouvert. La question remplacer / créer est posée
      // par openLatestPlanOnEntry (?from=predict).
      const restorePlan = !opts.keepNavSelection
      if (restorePlan && saved.loadedPlanId) this.entryPlanHandled = true
      else if (restorePlan && saved.editingPlanId) {
        this.editingPlanId = saved.editingPlanId
        this.entryPlanHandled = true
      }
      // 1) Entrées (priment sur les défauts auto résolus ci-dessus), SAUF si
      //    une navigation explicite ?event= a déjà fixé objectif + sélection.
      if (!opts.keepNavSelection) {
        if (saved.objectiveSource) this.objectiveSource = saved.objectiveSource
        if (saved.referenceEventId != null) this.referenceEventId = saved.referenceEventId
        if (Array.isArray(saved.selectedEventIds)) {
          // Jamais d'id absent de la liste (match passé ou sans prédiction).
          const listed = new Set(this.predictedEvents.map((e) => e.id))
          const kept = saved.selectedEventIds.filter((id) => listed.has(id))
          if (kept.length) this.selectedEventIds = kept
        }
      }
      if (saved.stockAdjustments) this.stockAdjustments = { ...saved.stockAdjustments }
      // Chantier 388 : état antérieur sans le champ → aucun réglage PDV.
      this.stockShopPercents = { ...(saved.stockShopPercents || {}) }
      // `saved.stockPackedModes` (legacy) IGNORÉ volontairement : le latch
      // « affiché en pièces » seedé quand le conditionnement ne se résolvait pas
      // bloquait les packs après coup (fiche 344-01) — packaging résolu = packs.
      if (saved.stockExcluded) this.stockExcluded = { ...saved.stockExcluded }
      // NE PAS lire `saved.storageAdjustments` (legacy absolu, fiche 314-01,
      // abandonné 14/08 au profit des %) — les lignes retombent sur 100 %.
      if (saved.storagePercents) this.storagePercents = { ...saved.storagePercents }
      if (saved.storageGlobalPercent != null) {
        this.storageGlobalPercent = normalizeStoragePercent(saved.storageGlobalPercent)
      }
      if (typeof saved.storageGlobalEnabled === 'boolean') {
        this.storageGlobalEnabled = saved.storageGlobalEnabled
      }
      if (saved.sourceInventoryEventId != null) {
        this.sourceInventoryEventId = saved.sourceInventoryEventId
      }
      // Vue « Par shop » masquée : un état persisté `'shop'` (utilisateur qui
      // l'avait sélectionnée avant) ne doit PAS la ressusciter — sans la bascule
      // dans l'UI, il n'aurait aucun moyen d'en sortir.
      if (saved.restockViewMode === 'item') this.restockViewMode = 'item'
      // 2) Sorties : après le flush des watchers (selectedEventIds → reset),
      // on restaure lignes confirmées + état généré, puis on lève le guard.
      this.$nextTick(() => {
        if (saved.restockedRows) this.restockedRows = { ...saved.restockedRows }
        if (typeof saved.restockGenerated === 'boolean') this.restockGenerated = saved.restockGenerated
        if (typeof saved.shoppingGenerated === 'boolean') this.shoppingGenerated = saved.shoppingGenerated
        // Assistant : l'étape sauvegardée n'est PLUS restaurée (demande user
        // 2026-07-06) — toujours démarrer à l'étape 1 (Stock). Seul un
        // deep-link explicite ?step= (géré au mounted) ouvre plus loin.
        // `saved.currentStep` reste persisté pour compat, mais ignoré ici.
        this.$nextTick(() => {
          this.restoringState = false
          // F5 avec un plan chargé : on le recharge (404 → effacé + snackbar,
          // géré dans loadPlan). Après la levée du guard, sinon la restauration
          // du plan serait elle-même re-persistée en boucle.
          if (restorePlan && saved.loadedPlanId) {
            this.entryPlanHandled = true
            this.loadPlan(saved.loadedPlanId)
          }
        })
      })
    },
    /**
     * Persiste l'état réarmement : localStorage immédiat (0 perte) + PUT API
     * débouncé 500 ms. localStorage reste le fallback offline ; l'API est la
     * source autoritaire au prochain chargement.
     */
    persistRestockState(snapshot) {
      if (this.restoringState || !this.stateRestoreDone) return
      const spaceId = this.route.params?.spaceId
      // 1) localStorage immédiat : aucun état perdu si l'onglet se ferme avant 500 ms.
      localDb.setRestockState(spaceId, snapshot)
      // 2) PUT API débouncé (sauf démo / API down).
      if (!spaceId || isDemoMode() || isRestockApiDown()) return
      clearTimeout(this._restockPutTimer)
      this._restockPutTimer = setTimeout(() => {
        putRestockState(spaceId, snapshot).catch((err) => {
          onRestockApiError(err)
          // BUG-019 : un 4xx (typiquement 403 permissions — rôles « Technicien
          // Logistic » / « PDV Superviseur », cf. fiche backend BUG-31) était
          // avalé en silence : l'état SEMBLE sauvegardé (localStorage) mais ne
          // traverse jamais vers l'API → perte de travail au changement de
          // machine. On alerte UNE fois par session (le PUT part à chaque
          // frappe débouncée — pas de spam).
          const status = err?.response?.status
          if (status === 401 || status === 403) {
            if (!this._restockPermissionAlerted) {
              this._restockPermissionAlerted = true
              this.snackbarText = this.t('srSnackSaveForbidden')
              this.snackbarColor = 'error'
              this.snackbar = true
            }
          }
        })
      }, 500)
    },
    // ------------------------------------------------------------------
    // Plans de réappro nommés (RestockPlan, ADR-0005)
    // ------------------------------------------------------------------
    /**
     * Charge un plan : réapplique les ENTRÉES (rejouables), puis pose la PHOTO
     * après le flush des watchers. `loadingPlan` neutralise
     * resetGeneratedOutputs et ensureStockItemDefaults pendant toute la pose —
     * sans ces gardes le plan se détruit lui-même (watchers selectedEventIds
     * et stockSettingsSignature).
     */
    async loadPlan(planId) {
      if (!planId || this.loadingPlan) return
      this.loadingPlan = true
      clearTimeout(this._planCorrectionsTimer)
      try {
        let plan = null
        try {
          plan = await this.plansApi.load(planId)
        } catch (err) {
          this.showSnackbar(this.t('srSnackPlanLoadError'), 'error')
          return
        }
        if (!plan) {
          // Supprimé (autre onglet / autre tenant) → mode vivant, sans plan.
          this.loadedPlanId = null
          this.loadedPlan = null
          this.lineOverrides = {}
          this.planDirty = false
          this.editingPlanId = null
          this.showSnackbar(this.t('srSnackPlanGone'), 'warning')
          return
        }
        // 1) Entrées — rejouées telles quelles (elles restent utiles au
        //    détachement : l'utilisateur retrouve sa sélection).
        this.objectiveSource = plan.objectiveSource || 'forecast'
        this.referenceEventId = plan.referenceEventId ?? null
        this.selectedEventIds = Array.isArray(plan.selectedEventIds) ? [...plan.selectedEventIds] : []
        this.selectedScenarioByEventId = { ...(plan.scenarioByEventId || {}) }
        this.stockAdjustments = { ...(plan.stockAdjustments || {}) }
        // `plan.stockPackedModes` (legacy) IGNORÉ — cf. fiche 344-01 : le format
        // packs/pièces se déduit du conditionnement résolu, plus d'un mode figé.
        this.stockExcluded = { ...(plan.stockExcluded || {}) }
        this.shoppingMode = plan.shoppingMode || 'finished'
        // État storage figé avec le plan (meta.storage, 14-08). Plans
        // antérieurs sans ce bloc → défauts sains.
        const metaStorage = plan.meta?.storage || {}
        this.storagePercents = { ...(metaStorage.percents || {}) }
        this.storageGlobalPercent = normalizeStoragePercent(metaStorage.globalPercent)
        this.storageGlobalEnabled = metaStorage.globalEnabled !== false
        this.sourceInventoryEventId = metaStorage.sourceInventoryEventId ?? null
        // Chantier 388 : % par PDV (meta.stockShop). Plans antérieurs → {}.
        this.stockShopPercents = planStockShopPercents(plan)
        await this.$nextTick()
        // 2) Photo — posée après le flush des watchers d'entrées.
        this.loadedPlan = plan
        this.loadedPlanId = plan.id
        this.lineOverrides = { ...(plan.lineOverrides || {}) }
        this.restockedRows = { ...(plan.restockedRows || {}) }
        this.restockGenerated = true
        this.shoppingGenerated = true
        this.planDirty = false
        // Un plan chargé (autre plan, annulation ou sauvegarde auto) met fin à la modification.
        this.editingPlanId = null
        this.goToStep(2)
        this.showSnackbar(this.t('srSnackPlanLoaded'), 'success')
        await this.$nextTick()
      } finally {
        // Double nextTick (pattern restoringState) : la garde doit survivre au
        // flush des watchers déclenchés par la pose de la photo.
        this.$nextTick(() => { this.loadingPlan = false })
      }
    },
    /** Détache le plan (le document stocké reste intact) → mode vivant. */
    detachPlan({ silent = false } = {}) {
      const hadPlan = !!this.loadedPlanId
      clearTimeout(this._planCorrectionsTimer)
      this.loadedPlanId = null
      this.loadedPlan = null
      this.lineOverrides = {}
      this.planDirty = false
      if (hadPlan && !silent) this.showSnackbar(this.t('srSnackPlanDetached'), 'info')
    },
    /**
     * Garde de mutation invalidante quand un plan est chargé (règle ADR-0005 :
     * une photo n'est jamais recalculée en silence). Au niveau des CONTRÔLES
     * (entrée des handlers, avant mutation), pas dans les watchers — un watcher
     * se déclenche après la mutation, et un rollback le re-déclencherait.
     * @returns {Promise<boolean>} true = continuer (plan détaché), false = annuler
     */
    guardPlanEdit() {
      if (!this.loadedPlanId) return Promise.resolve(true)
      return new Promise((resolve) => {
        this.planGuardDialog = { show: true, resolver: resolve }
      })
    },
    /** Issue du dialogue de conflit : 'save' | 'discard' | 'cancel'. */
    async resolvePlanGuard(choice) {
      const resolver = this.planGuardDialog.resolver
      this.planGuardDialog = { show: false, resolver: null }
      if (choice === 'cancel') {
        if (resolver) resolver(false)
        return
      }
      if (choice === 'save') {
        const saved = await this.updateLoadedPlan()
        if (!saved) {
          if (resolver) resolver(false)
          return
        }
      }
      this.detachPlan({ silent: true })
      if (resolver) resolver(true)
    },
    /** Payload complet depuis l'état VIVANT (photo au moment de la sauvegarde). */
    buildPlanPayload() {
      const components = this.componentCatalog
      const restockRows = this.liveRestockRows
      return buildPlanSnapshot({
        stockRows: this.liveStockSettingsRows,
        restockRows,
        shoppingGroups: this.liveShoppingGroups,
        recipeCoeffs: {
          ...buildRecipeCoeffs({ restockRows, shoppingMode: this.shoppingMode, components }),
          ...storageRefillCoeffs(restockRows, this.nettedShopping.refillTargets),
        },
        unmatchedStorage: this.nettedShopping.unmatchedStorage,
        inputs: {
          objectiveSource: this.objectiveSource,
          referenceEventId: this.referenceEventId,
          selectedEventIds: this.selectedEventIds,
          scenarioByEventId: this.selectedScenarioByEventId,
          stockAdjustments: this.stockAdjustments,
          stockExcluded: this.stockExcluded,
          // Chantier 388 → meta.stockShop.percents.
          stockShopPercents: this.stockShopPercents,
          restockedRows: this.restockedRows,
          shoppingMode: this.shoppingMode,
          snapshotAt: new Date().toISOString(),
          // Onglet Espaces de stockage (maquette 14-08) → meta.storage.
          storagePercents: this.storagePercents,
          storageGlobalPercent: this.storageGlobalPercent,
          storageGlobalEnabled: this.storageGlobalEnabled,
          sourceInventoryEventId: this.sourceInventoryEventId,
        },
        events: this.selectedEvents,
        // BUG-296-01 — ventilation étape 1 figée avec le plan.
        stockOutcomes: this.stockOutcomeByItem,
        // « À commander » figé par article — TOUJOURS le calcul vivant
        // (liveStockOrderByItem), jamais stockOrderByItem : plan chargé, ce
        // dernier relit la photo et figerait des valeurs vides.
        orderQuantities: this.liveStockOrderByItem,
      })
    },
    /**
     * Sauvegarde automatique après « Générer la Commande » (demande Bertrand) :
     * crée le plan (nom par défaut = 1er événement) ou, si l'utilisateur est en
     * train de modifier un plan (bouton « Modifier »), le réécrit en entier sans
     * changer son nom. Échec → la génération reste affichée en mode vivant.
     */
    async autosavePlan() {
      let action = planAutosaveAction({
        canWrite: this.canWritePlans,
        plansAvailable: this.plansAvailable,
        editingPlanId: this.editingPlanId,
      })
      if (action === 'none' || this.planAutosaving || this.planDupDialog.show) return
      const spaceId = this.route.params?.spaceId
      let editingId = this.editingPlanId
      let chosenName = ''
      // Une commande existe déjà pour ce jeu d'events : remplacer (confirmé) ou nommer une nouvelle.
      const remembered = this.planDupDecision
      this.planDupDecision = null
      if (action === 'create' && remembered && remembered.key === eventSetKey(this.selectedEventIds)) {
        chosenName = remembered.name
      } else if (action === 'create') {
        const decision = await this.askPlanDuplicate()
        if (decision.choice === 'cancel') return
        if (decision.choice === 'replace') {
          action = 'update'
          editingId = decision.planId
        } else if (decision.choice === 'create') {
          chosenName = decision.name
        }
      }
      this.planAutosaving = true
      try {
        // La photo fige la feuille de course : jamais avec des recettes absentes.
        if (this.shoppingMode === 'ingredients') await this.ensureRecipesLoaded()
        await this.ensureBomSuppliers()
        const snapshot = this.buildPlanPayload()
        const payload = action === 'create'
          ? {
              name: chosenName || defaultPlanName(this.selectedEvents, (e) => this.eventLabel(e)) || this.t('srPlanUnnamed'),
              ...snapshot,
            }
          : snapshot
        if (estimateSnapshotBytes(payload) > PLAN_MAX_BYTES) {
          this.showSnackbar(this.t('srSnackPlanTooLarge'), 'error')
          return
        }
        let planId = editingId
        if (action === 'create') {
          const created = await this.plansApi.create(spaceId, payload)
          planId = created?.id
        } else {
          await this.plansApi.update(editingId, payload, spaceId)
        }
        // Le plan sauvegardé devient le plan chargé (photo = état actuel).
        if (planId) await this.loadPlan(planId)
        this.editingPlanId = null
        this.showSnackbar(this.t('srSnackPlanSaved'), 'success')
      } catch (err) {
        if (action === 'update' && err?.response?.status === 404) {
          this.editingPlanId = null
          this.showSnackbar(this.t('srSnackPlanGone'), 'warning')
        } else {
          this.showSnackbar(this.t('srSnackPlanSaveError'), 'error')
        }
      } finally {
        this.planAutosaving = false
      }
    },
    /**
     * Ouvre le dialogue « cette commande existe déjà » si une commande couvre exactement
     * le jeu d'events sélectionné. Résout { choice: 'none' } sans doublon, sinon
     * { choice: 'replace', planId } | { choice: 'create', name } | { choice: 'cancel' }.
     */
    askPlanDuplicate() {
      const matches = findPlansForEvents(this.plans, this.selectedEventIds)
      if (!matches.length) return Promise.resolve({ choice: 'none' })
      const base = defaultPlanName(this.selectedEvents, (e) => this.eventLabel(e)) || this.t('srPlanUnnamed')
      return new Promise((resolve) => {
        this.planDupDialog = {
          show: true,
          existing: matches[0],
          suggestedName: suggestPlanName(base, this.plans, this.t('srPlanUnnamed')),
          resolver: resolve,
        }
      })
    },
    /**
     * Arrivée depuis Event Predict (?event=) : si une commande couvre déjà ce jeu d'events,
     * on demande tout de suite remplacer / créer. La décision est mémorisée et appliquée à
     * la génération (pas de seconde question).
     * Remplacer = la commande existante passe en modification (bandeau + mise à jour).
     * Créer = le nom saisi sera celui de la nouvelle commande.
     */
    async checkDuplicateOnPredictArrival() {
      if (this.loadedPlanId || this.editingPlanId || !this.canWritePlans) return
      const decision = await this.askPlanDuplicate()
      if (decision.choice === 'replace') {
        this.editingPlanId = decision.planId
        this.planDupDecision = null
      } else if (decision.choice === 'create') {
        this.planDupDecision = { key: eventSetKey(this.selectedEventIds), name: decision.name }
      }
    },
    resolvePlanDuplicate(decision) {
      const resolver = this.planDupDialog.resolver
      this.planDupDialog = { show: false, existing: null, suggestedName: '', resolver: null }
      if (resolver) resolver(decision)
    },
    /**
     * Bouton « + » du bandeau : démarre une NOUVELLE commande pour la sélection courante.
     * La commande chargée ou en modification est détachée (jamais écrasée) et la prochaine
     * génération en crée une nouvelle, sans question remplacer / créer : le choix est fait.
     */
    startNewOrder() {
      if (!this.canWritePlans) return
      clearTimeout(this._planCorrectionsTimer)
      this.editingPlanId = null
      this.detachPlan({ silent: true })
      const base = defaultPlanName(this.selectedEvents, (e) => this.eventLabel(e)) || this.t('srPlanUnnamed')
      this.planDupDecision = {
        key: eventSetKey(this.selectedEventIds),
        name: suggestPlanName(base, this.plans, this.t('srPlanUnnamed')),
      }
      this.goToStep(1)
      this.showSnackbar(this.t('srSnackNewOrder'), 'info')
    },
    /**
     * Arrivée depuis Event Predict sur un écran déjà vivant : mounted() ne rejoue pas, la
     * commande chargée ou en modification est celle de la visite précédente (autre match).
     * On la détache avant tout, pour qu'« Mettre à jour » n'écrive jamais dessus, puis on
     * pose la question remplacer / créer pour le match ouvert.
     */
    async onPredictArrivalAlive(q) {
      const { from, ...rest } = q
      this.router.replace({ query: rest }).catch(() => {})
      const action = predictArrivalAction({
        eventId: q.event,
        selectedEventIds: this.selectedEventIds,
        listedIds: new Set(this.predictedEvents.map((e) => e.id)),
      })
      if (action === 'ignore') return
      if (action === 'switch') {
        this.editingPlanId = null
        this.planDupDecision = null
        this.detachPlan({ silent: true })
        this.selectedEventIds = [q.event]
        this.objectiveSource = 'forecast'
        this.ensureDefaultScenario(q.event)
        if (q.date) this.plannedEventDate = q.date
        this.goToStep(1)
      }
      await this.checkDuplicateOnPredictArrival()
    },
    /**
     * Ouverture de Commandes hors Event Predict (menu, lien direct) : charge la dernière
     * commande sauvegardée, elle est mise en évidence dans la liste. Aucune création ici.
     * Depuis Event Predict (?event=) ou un deep-link, on ne touche à rien : le doublon est
     * traité à la génération (askPlanDuplicate).
     */
    async openLatestPlanOnEntry() {
      if (this.entryPlanHandled) return
      this.entryPlanHandled = true
      const q = this.route.query || {}
      // Arrivée depuis Event Predict : le scénario (jeu d'events) a-t-il déjà une commande ?
      if (q.from === 'predict') {
        // Le marqueur est consommé : un rechargement de page ne reposera pas la question.
        const { from, ...rest } = q
        this.router.replace({ query: rest }).catch(() => {})
        await this.checkDuplicateOnPredictArrival()
        return
      }
      if (q.date || q.step || q.action || q.tab) return
      if (this.loadedPlanId || this.editingPlanId || this.loadingPlan) return
      const latest = latestPlan(this.plans)
      if (latest?.id) await this.loadPlan(latest.id)
    },
    /**
     * Étape 1 : génère la commande (ventilation ET feuille de course) puis
     * sauvegarde le plan automatiquement. La feuille est générée sans naviguer :
     * la sauvegarde recharge le plan et atterrit sur la ventilation.
     */
    /** Un lien ?step= vers Ventilation ou Feuille de course sans commande retombe sur l'étape 1. */
    reachableStep(step) {
      if (!step) return step
      return step !== 1 && !this.ordersUnlocked ? 1 : step
    },
    async generateOrder() {
      const generated = await this.generateRestockTable()
      if (!generated) return
      await this.generateShoppingList({ navigate: false })
      await this.autosavePlan()
    },
    /**
     * Clic sur un onglet. Revenir à « Éléments à stocker » alors qu'une commande
     * est ouverte la détache pour la rendre modifiable (editLoadedPlan).
     */
    /**
     * Bouton « Mettre à jour la Commande » de la barre d'onglets (tous les onglets).
     * Commande ouverte : passe en modification (même chemin que l'ancien « Modifier »)
     * puis met à jour la commande en un seul clic. Sinon : génère la commande.
     */
    async onOrderAction() {
      // Commande ouverte : elle passe en modification puis est régénérée et réenregistrée
      // dans le même geste (un seul clic, retour Bertrand 2026-11-10).
      if (this.loadedPlanId) {
        await this.editLoadedPlan()
        if (this.loadedPlanId || !this.editingPlanId) return
      }
      if (this.canGenerate) await this.generateOrder()
    },
    async onWorkflowTab(step) {
      if (step === this.currentStep) return
      if (step === 1 && this.loadedPlanId) {
        await this.editLoadedPlan()
        if (this.currentStep !== 1) this.goToStep(1)
        return
      }
      this.goToStep(step)
    },
    /** Bouton « Modifier » : détache le plan (entrées conservées) et revient à l'étape 1. */
    async editLoadedPlan() {
      const planId = this.loadedPlanId
      if (!planId || !this.canWritePlans) return
      clearTimeout(this._planCorrectionsTimer)
      // Corrections de l'étape 2 en attente : on les enregistre avant de détacher.
      if (this.planDirty) await this.updateLoadedPlan({ silent: true })
      if (this.loadedPlanId !== planId) return // plan supprimé entre-temps
      this.editingPlanId = planId
      this.detachPlan({ silent: true })
      this.goToStep(1)
    },
    /** « Annuler » la modification : recharge le plan tel qu'enregistré. */
    async cancelPlanEdit() {
      const planId = this.editingPlanId
      if (!planId) return
      await this.loadPlan(planId)
      this.editingPlanId = null
    },
    /** Correction sur le plan chargé : enregistrement automatique différé (1,5 s). */
    markPlanDirty() {
      this.planDirty = true
      clearTimeout(this._planCorrectionsTimer)
      this._planCorrectionsTimer = setTimeout(() => {
        if (this.loadedPlanId && this.planDirty) this.updateLoadedPlan({ silent: true })
      }, PLAN_CORRECTIONS_DEBOUNCE_MS)
    },
    /**
     * « Mettre à jour » un plan chargé : persiste corrections + confirmations.
     * La photo elle-même ne bouge pas (document figé) — seuls lineOverrides et
     * restockedRows sont réécrits.
     * @returns {Promise<boolean>} succès
     */
    async updateLoadedPlan({ silent = false } = {}) {
      const planId = this.loadedPlanId
      if (!planId) return false
      clearTimeout(this._planCorrectionsTimer)
      // Remis à faux AVANT l'appel : une correction saisie pendant la requête
      // repose planDirty et programme un nouvel enregistrement.
      this.planDirty = false
      try {
        const updated = await this.plansApi.update(
          planId,
          { lineOverrides: this.lineOverrides, restockedRows: this.restockedRows },
          this.route.params?.spaceId,
        )
        if (updated && this.loadedPlanId === planId) {
          this.loadedPlan = { ...this.loadedPlan, lineOverrides: { ...this.lineOverrides } }
        }
        if (!silent) this.showSnackbar(this.t('srSnackPlanUpdated'), 'success')
        return true
      } catch (err) {
        if (this.loadedPlanId === planId) this.planDirty = true
        if (err?.response?.status === 404) {
          this.detachPlan({ silent: true })
          this.showSnackbar(this.t('srSnackPlanGone'), 'warning')
        } else {
          this.showSnackbar(this.t('srSnackPlanSaveError'), 'error')
        }
        return false
      }
    },
    /** Correction « À déposer » sur une ligne du plan chargé, en UNITÉS. */
    setLineOverride(rowKey, value) {
      if (!this.loadedPlanId) return
      const next = { ...this.lineOverrides }
      const n = Number(value)
      if (value === null || value === '' || !Number.isFinite(n) || n < 0) delete next[rowKey]
      else next[rowKey] = n
      this.lineOverrides = next
      this.markPlanDirty()
    },
    /**
     * Valeur du champ « À déposer » d'un plan chargé : en PAQUETS quand le
     * conditionnement se résout, en unités sinon. L'override est stocké en
     * unités (tout l'aval y travaille) — la conversion vit ici seule.
     */
    depositFieldValue(row) {
      const stored = this.effectiveRestockQuantity(row)
      if (!this.depositPackSize(row)) return stored
      return packCountForQuantity(stored, row.packaging)
    },
    /** Saisie en paquets → override stocké en unités (n × taille du colis). */
    setLineOverridePacks(row, value) {
      const packSize = this.depositPackSize(row)
      if (!packSize) {
        this.setLineOverride(row.rowKey, value)
        return
      }
      const packs = Number(value)
      if (value === null || value === '' || !Number.isFinite(packs) || packs < 0) {
        this.setLineOverride(row.rowKey, null)
        return
      }
      this.setLineOverride(row.rowKey, Math.round(packs) * packSize)
    },
    async renamePlan({ id, name }) {
      try {
        await this.plansApi.update(id, { name }, this.route.params?.spaceId)
        if (this.loadedPlan?.id === id) this.loadedPlan = { ...this.loadedPlan, name }
        this.showSnackbar(this.t('srSnackPlanRenamed'), 'success')
      } catch (err) {
        this.showSnackbar(this.t('srSnackPlanSaveError'), 'error')
      }
    },
    /**
     * Lot 3 — retry explicite après un échec de chargement de la liste (réseau
     * coupé / 5xx). Le composable ne retente jamais tout seul : sans ce bouton,
     * l'échec restait définitif jusqu'au prochain changement d'espace.
     */
    refreshPlans() {
      const spaceId = this.route.params?.spaceId
      if (spaceId) this.plansApi.refresh(spaceId)
    },
    async duplicatePlanAction(planId) {
      try {
        await this.plansApi.duplicate(planId, this.route.params?.spaceId)
        this.showSnackbar(this.t('srSnackPlanDuplicated'), 'success')
      } catch (err) {
        this.showSnackbar(this.t('srSnackPlanSaveError'), 'error')
      }
    },
    async deletePlanAction(planId) {
      try {
        await this.plansApi.remove(planId, this.route.params?.spaceId)
        if (this.loadedPlanId === planId) this.detachPlan({ silent: true })
        if (this.editingPlanId === planId) this.editingPlanId = null
        this.showSnackbar(this.t('srSnackPlanDeleted'), 'success')
      } catch (err) {
        this.showSnackbar(this.t('srSnackPlanSaveError'), 'error')
      }
    },
    goBack() {
      const spaceId = this.route.params?.spaceId
      if (window.history.length > 1) this.router.back()
      else if (spaceId) this.router.push({ name: 'space-analyse', params: { spaceId } })
      else this.router.push('/spaces')
    },
    onToolboxSelect(value) {
      const tool = TOOLBOX_ITEMS.find((item) => item.value === value)
      if (tool) this.navigateToTool(tool)
    },
    navigateToTool(tool) {
      if (tool.value === 'restock') return
      const spaceId = this.route.params.spaceId
      if (tool.value === 'analyse') {
        safePush(this.router, { name: 'space-analyse', params: { spaceId } })
      } else if (tool.value === 'space-inventory') {
        // Propage l'event courant : Space Inventory dérive TOUTE sa config (périmètre
        // PdV + clé de comptage) de ?event= via resolveEventContext. Sans lui, l'écran
        // retombe en empty-state « Ouvrir depuis Event Predict ». Miroir du sens inverse
        // (inventory → restock passe déjà ?event=).
        const ev = this.selectedEventId || null
        safePush(this.router, {
          name: 'space-inventory',
          params: { spaceId },
          query: ev ? { event: ev } : {},
        })
      } else if (tool.value === 'space-pre-inventory') {
        const ev = this.selectedEventId || null
        safePush(this.router, {
          name: 'space-pre-inventory',
          params: { spaceId },
          query: ev ? { event: ev } : {},
        })
      } else if (tool.value === 'logistic') {
        const ev = this.selectedEventId || null
        safePush(this.router, {
          name: 'space-logistic',
          params: { spaceId },
          query: ev ? { event: ev } : {},
        })
      } else if (tool.value === 'live') {
        // Live = route DÉDIÉE `space-live` (pas un mode `?toolbox=`, cf.
        // router/index.js) : sans cette branche le `else` ci-dessous envoyait
        // sur Analyse avec un toolbox inconnu.
        safePush(this.router, { name: 'space-live', params: { spaceId } })
      } else if (tool.value === 'cost-tracking') {
        safePush(this.router, { name: 'space-cost-tracking', params: { spaceId } })
      } else if (tool.value === 'pos') {
        const ev = this.selectedEventId || null
        safePush(this.router, { name: 'space-pos', params: { spaceId }, query: ev ? { event: ev } : {} })
      } else {
        safePush(this.router, {
          name: 'space-analyse',
          params: { spaceId },
          query: { toolbox: tool.value },
        })
      }
    },
    /**
     * Candidats spaceId pour lire les records persistés : EventPredict a pu
     * écrire la clé avec l'id URL (route param) OU l'id interne du space. On
     * essaie les deux (l'URL slug peut différer de currentSpace.id).
     */
    spaceIdCandidates() {
      return [this.route?.params?.spaceId, this.currentSpace?.id].filter(Boolean)
    },
    /** Lit les records persistés en essayant les deux spaceId. */
    readSavedRecords(eventId, versionId) {
      for (const sid of this.spaceIdCandidates()) {
        const v = localDb.getPredictedRecords(sid, eventId, versionId)
        if (v?.records?.length) return v
      }
      return null
    },
    /** Meilleurs records persistés toutes versions (fallback si `current` vide). */
    readAnySavedRecords(eventId) {
      for (const sid of this.spaceIdCandidates()) {
        const v = localDb.getAnyPredictedRecords(sid, eventId)
        if (v?.records?.length) return v
      }
      return null
    },
    /** Vrai si l'évènement a des records de prédiction persistés (toute clé space). */
    hasSavedPrediction(eventId) {
      return this.spaceIdCandidates().some(
        (sid) =>
          !!localDb.getPredictedRecords(sid, eventId, 'current') ||
          !!localDb.getAnyPredictedRecords(sid, eventId),
      )
    },
    /** Versions d'un event : BDD rapatriée (réactif) > miroir localStorage. */
    versionsForEvent(eventId) {
      const bdd = this.bddVersionsByEventId[eventId]
      if (Array.isArray(bdd) && bdd.length) return bdd
      return localDb.getEventPredictVersions(eventId)
    },
    /**
     * Nombre d'unités prédites global d'un scénario (version) = somme des
     * quantités de ses `predictedRecords` (shop×item). 0 si le backend n'a pas
     * (encore) échoé predictedRecords → le picker masque alors le compteur.
     */
    scenarioTotalUnits(version) {
      // Même périmètre que le réarmement : les PdV de la menuConfig du scénario.
      const recs = restrictRecordsToMenuConfig(version?.predictedRecords, version?.menuConfig)
      let sum = 0
      recs.forEach((r) => {
        sum += Number(r.totalQuantity ?? r.adjustedQuantity ?? r.quantity ?? r.qty) || 0
      })
      return Math.round(sum)
    },
    /** Id de la version par défaut : BDD (isDefault) > localStorage. */
    defaultVersionIdForEvent(eventId) {
      const bdd = this.bddVersionsByEventId[eventId]
      if (Array.isArray(bdd) && bdd.length) {
        const def = bdd.find((v) => v.isDefault)
        if (def) return def.id
      }
      return localDb.getEventPredictDefaultVersionId(eventId)
    },
    /** Version active d'un event : scénario choisi > défaut > 1re version. */
    activeVersionForEvent(eventId) {
      const list = this.versionsForEvent(eventId)
      if (!list.length) return null
      const selId = this.selectedScenarioByEventId[eventId]
      const defId = this.defaultVersionIdForEvent(eventId)
      return list.find((v) => v.id === selId) || list.find((v) => v.id === defId) || list[0]
    },
    /** Mappe une ligne API EventPredictVersion → objet version front (light). */
    mapBddVersion(d, localById) {
      if (!d) return null
      return {
        id: d.id,
        name: d.name,
        menuConfig: d.menuConfig || {},
        quantityAdjustments: d.quantityAdjustments || {},
        // manualQuantities : colonne BDD (EventPredictVersion, migration
        // 20260625000000) prioritaire — cross-device ; miroir localStorage en
        // repli pour les versions sauvées avant la migration.
        manualQuantities:
          d.manualQuantities || (localById.get(d.id) || {}).manualQuantities || {},
        selectedPredictionEventIds: d.selectedPredictionEventIds || [],
        // Quantités prédites par item (shop+menuItemId) persistées en BDD par
        // EventPredict. Source cross-device : lue par refreshSelectedPredictions
        // avant toute reconstruction. `[]` tant que le backend ne l'expose pas.
        predictedRecords: Array.isArray(d.predictedRecords) ? d.predictedRecords : [],
        totalRevenue: d.totalRevenue || 0,
        adjustedTotalRevenue: d.adjustedTotalRevenue || 0,
        isDefault: !!d.isDefault,
      }
    },
    /**
     * Rapatrie les versions depuis la BDD (best-effort) pour les events donnés et
     * met à jour `bddVersionsByEventId` (réactif) + le miroir localStorage. Ne
     * jette jamais : sur échec API on garde le localStorage existant.
     */
    async syncBddVersions(eventIds) {
      const ids = [...new Set((eventIds || []).filter(Boolean))]
      if (!ids.length) return
      const map = { ...this.bddVersionsByEventId }
      await Promise.all(ids.map(async (id) => {
        try {
          const rows = await listEventPredictVersions(id)
          if (!Array.isArray(rows) || !rows.length) return
          const localById = new Map(localDb.getEventPredictVersions(id).map((v) => [v.id, v]))
          const mapped = rows.map((r) => this.mapBddVersion(r, localById)).filter(Boolean)
          if (!mapped.length) return
          map[id] = mapped
          const def = mapped.find((v) => v.isDefault)?.id ?? localDb.getEventPredictDefaultVersionId(id)
          localDb.setEventPredictVersionsMirror(id, mapped, def)
        } catch (_) { /* API down → on garde le miroir localStorage */ }
      }))
      this.bddVersionsByEventId = map
    },
    /**
     * Injecte les quantités MANUELLES d'une version (items prédit=0, absents du
     * recompute) en records DÉJÀ AJUSTÉS par le % de la version — même
     * sémantique que `manualQuantityRecords` (EventPredictView) : une ligne
     * `isManual: true` porte sa quantité finale, et buildStockRequirements /
     * buildMenuItemDemand neutralisent le % dessus (fiche 311_02 — l'ancien
     * commentaire « aucun % pour ces items → 100% » était faux : le slider
     * fan-out shop écrit bien des % sur les couples manuels).
     */
    withManualRecords(records, version) {
      const mq = version?.manualQuantities || {}
      const cfg = version?.menuConfig || {}
      if (!Object.keys(mq).length || !Object.keys(cfg).length) return records
      const adjMap = version?.quantityAdjustments || {}
      // Couple « présent » = réellement prévu (au moins une unité sur le total) : un
      // couple à 0,3 unité ne masque plus la quantité manuelle (retour Bertrand 2026-10-07).
      const present = predictedShopItemKeys(records)
      const out = records.slice()
      for (const shopId of Object.keys(cfg)) {
        for (const menuItemId of (cfg[shopId] || [])) {
          const rawQty = Number(mq[`${shopId}-${menuItemId}`]) || 0
          const adjPct = Number(adjMap[`${shopId}-${menuItemId}`] ?? 100)
          const qty = Math.round((rawQty * adjPct) / 100)
          if (qty <= 0) continue
          if (present.has(`${shopId}|${menuItemId}`)) continue
          const mi = this.menuItems.find((m) => String(m.id) === String(menuItemId))
          out.push({
            shopId,
            shop: shopId,
            menuItemId,
            itemName: mi?.name || null,
            quantity: qty,
            totalQuantity: qty,
            revenue: 0,
            totalRevenue: 0,
            isPredictive: true,
            isManual: true,
          })
        }
      }
      return out
    },
    /** Une ligne réarmement est-elle rattachée au menu assigné de son shop ? */
    restockRowAssigned(row) {
      // Un stockage n'a pas de menu : son réassort n'est jamais « non rattaché ».
      if (isStorageRestockLine(row)) return true
      const set =
        this.restockAssignmentByName instanceof Map
          ? this.restockAssignmentByName.get(normalizeStr(row.shopName))
          : null
      if (!set) return !this.restockAssignmentActive // shop sans menu → non rattaché si feature active
      const ids = []
      if (Array.isArray(row.sources)) {
        for (const s of row.sources) if (s && s.menuItemId) ids.push(s.menuItemId)
      }
      if (row.menuItemId) ids.push(row.menuItemId)
      if (row.id) ids.push(row.id)
      if (ids.some((id) => set.ids.has(id))) return true
      const best = findBestMatch({ name: row.itemName, basePrice: null }, set.items)
      return !!(best && (best.matchScore || 0) >= 70)
    },
    toggleRestockUnmapped(shopId) {
      this.restockUnmappedOpen = {
        ...this.restockUnmappedOpen,
        [shopId]: !this.restockUnmappedOpen[shopId],
      }
    },
    /** Charge l'assignation menu par shop (NestJS getShopMenus), keyée par nom. */
    async loadRestockShopAssignment({ force = false } = {}) {
      const token = (this._restockAssignmentToken = (this._restockAssignmentToken || 0) + 1)
      if (force) {
        this._restockAssignmentCache = null
        this._restockClosedCache = null
        this._restockUnavailableCache = null
      }
      const spaceId = this.currentSpace?.id || this.route?.params?.spaceId
      const ev = (this.objectiveEvents && this.objectiveEvents[0]) || null
      const cfg = ev
        ? this.configurationForEvent(ev)
        : this.configurations.find((c) => c.id !== 'cfg-all') || this.configurations[0] || null
      const cfgId = cfg?.id || null
      if (!spaceId || !cfgId) {
        this.restockAssignmentByName = null
        this.closedShopNames = []
        this.unavailableStockItems = null
        return
      }
      const cache = this._restockAssignmentCache || (this._restockAssignmentCache = {})
      const closedCache = this._restockClosedCache || (this._restockClosedCache = {})
      const unavailCache = this._restockUnavailableCache || (this._restockUnavailableCache = {})
      if (cache[cfgId]) {
        this.restockAssignmentByName = cache[cfgId]
        this.closedShopNames = closedCache[cfgId] || []
        this.unavailableStockItems = unavailCache[cfgId] || null
        return
      }
      const rows = ((await this.store.dispatch('spaceShops/fetchForSpace', { spaceId, forceRefresh: force }).catch(() => [])) || []).filter(
        (r) => (r?.configId ?? r?._raw?.configId) === cfgId,
      )
      // Un chargement plus récent (autre évènement) a pris le relais : on abandonne.
      if (token !== this._restockAssignmentToken) return
      // Statut ouvert/fermé (même formule autoritaire qu'EventPredict isOpenByShop :
      // ouvert = isOpen===true OU menuItemsCount>0). Les fermés sont exclus du
      // réarmement (« on ne vend pas sur des points fermés »).
      const closed = rows
        .filter((r) => !(r?.isOpen === true || Number(r?.menuItemsCount) > 0))
        .map((r) => r?.name ?? r?.shopName ?? '')
        .filter(Boolean)
      closedCache[cfgId] = closed
      this.closedShopNames = closed
      // eslint-disable-next-line no-console
      console.log(`[RESTOCK] PdV fermés exclus du réarmement (${closed.length}) : [${closed.join(', ')}]`)
      if (!rows.length) {
        this.restockAssignmentByName = null
        this.unavailableStockItems = null
        return
      }
      try {
        // Assignation par shop via le store `shopMenuItems` (single-flight +
        // cache TTL keyé `shopId::configId`) PARTAGÉ avec EventPredict +
        // Inventory → dédup + cache : évite le burst /space-menu/shop (429).
        // Cap 3 (au lieu de Promise.all non borné) pour la concurrence backend.
        // LOT D'ABORD : 2 appels pour toute la configuration (articles activés par PdV +
        // disponibilité de l'espace) au lieu de 2 appels par PdV (66 PdV = 132 appels, 429
        // et retentatives). La boucle par PdV ci-dessous ne sert plus que de repli quand le
        // lot échoue ou revient vide (cf. utils/restockShopAssignmentBatch.js).
        // Les deux GET du lot sont fusionnés quand un identique est déjà en vol (appels
        // successifs de cette méthode) ; `force` relit le serveur.
        const batchResults = await loadRestockAssignmentBatch({
          spaceId,
          configId: cfgId,
          rows,
          ...mergeInFlightAssignmentFetchers({
            flight: this._assignmentFlight,
            fetchBatch: (s, c) => getConfigShopMenuItemsLight(s, c),
            fetchSpaceItems: getSpaceMenuItemsWithAvailability,
            force,
          }),
        })
        if (token !== this._restockAssignmentToken) return
        const results = batchResults || new Array(rows.length)
        if (!batchResults) await runWithConcurrency(rows, 3, async (r) => {
          const idx = rows.indexOf(r)
          const shopId = String(r?.id ?? r?._id ?? r?.shopId ?? '')
          const name = r?.name ?? r?.shopName ?? ''
          if (!shopId) { results[idx] = { name, items: [], unavailable: [] }; return }
          // BUG-291-02 — `shopMenuItems` (GET /space-menu/shop/:id) ne porte PAS
          // `available` : la disponibilité serveur vient de l'endpoint LÉGER
          // /items, via le store `shopMenuAvailability`. Même clé de cache
          // (`shopId::configId`) et même TTL 15 min que ceux qu'EventPredict
          // remplit → sur un parcours Predict → Réarmement, servi par le cache.
          // Dans la MÊME boucle plafonnée à 3 : pas de nouveau parallélisme.
          // Try INDÉPENDANT du fetch lourd (v2) : un échec de `shopMenuItems` ne
          // doit pas emporter la disponibilité avec lui, ni l'inverse.
          let unavailable = []
          try {
            await this.store.dispatch('shopMenuAvailability/fetchForShop', { shopId, configId: cfgId, forceRefresh: force })
            const availFor = this.store.getters['shopMenuAvailability/forShop']
            const rowsAvail = typeof availFor === 'function' ? availFor(shopId, cfgId) || [] : []
            // `available === false` STRICT : un backend antérieur qui n'enverrait
            // pas le champ ne doit pas vider le réarmement.
            unavailable = rowsAvail.filter((it) => it && it.available === false)
          } catch (_) {
            /* disponibilité indisponible → on n'exclut rien (comportement antérieur) */
          }
          try {
            await this.store.dispatch('shopMenuItems/fetchForShop', { shopId, configId: cfgId, forceRefresh: force })
            const forShop = this.store.getters['shopMenuItems/forShop']
            const items = typeof forShop === 'function' ? forShop(shopId, cfgId) || [] : []
            results[idx] = { name, items, unavailable }
          } catch (_) {
            results[idx] = { name, items: [], unavailable }
          }
        })
        const map = new Map()
        // Union PLATE au niveau espace (v2) : `available` est par espace — chaque
        // shop renvoie le même verdict pour un article donné, et un index plat ne
        // dépend plus d'aucune jointure par nom de shop (cf. `unavailableStockItems`).
        const unavailIds = new Set()
        const unavailNames = new Set()
        for (const { name, items: rawItems, unavailable } of results) {
          const items = Array.isArray(rawItems) ? rawItems : []
          for (const it of unavailable || []) {
            unavailIds.add(String(it.id))
            if (it.name) unavailNames.add(it.name)
          }
          const enabled = items.filter((it) => it && it.enabled === true)
          if (!enabled.length) continue
          const key = normalizeStr(name)
          if (!key) continue
          map.set(key, {
            ids: new Set(enabled.map((it) => it.id)),
            items: enabled.map((it) => ({ id: it.id, name: it.name, basePrice: it.basePrice })),
          })
        }
        const unavailableStockItems = unavailIds.size
          ? { ids: [...unavailIds], names: [...unavailNames] }
          : null
        if (token !== this._restockAssignmentToken) return
        cache[cfgId] = map
        unavailCache[cfgId] = unavailableStockItems
        this.restockAssignmentByName = map
        this.unavailableStockItems = unavailableStockItems
        // eslint-disable-next-line no-console
        console.log(
          `[RESTOCK] assignation NestJS chargée : ${map.size}/${rows.length} shops avec menu ; ${unavailIds.size} article(s) non produisible(s) exclus${unavailNames.size ? ` : [${[...unavailNames].join(', ')}]` : ''}`,
        )
      } catch (e) {
        // eslint-disable-next-line no-console
        console.warn('[RESTOCK] chargement assignation échoué:', e?.message)
        this.restockAssignmentByName = null
        this.unavailableStockItems = null
      }
    },
    refreshSelectedPredictions() {
      const next = {}
      const meta = {}
      const selectedIds = new Set(this.selectedEventIds)
      const pastIds = new Set(this.pastEvents.map((event) => event.id))
      const actualRecords = this.shopGranularData.filter(
        (record) => !record.isPredictive && pastIds.has(record.eventId),
      )

      // Vrai dès qu'un event retombe sur la reconstruction shop-level (sans
      // menuItemId) → quantités par item indisponibles : on prévient l'utilisateur.
      let degraded = false

      // Itère TOUS les events (pas seulement futurs) : un event prédit peut être
      // daté dans le passé mais avoir des records persistés.
      this.events.forEach((event) => {
        if (!selectedIds.has(event.id)) return
        const ver = this.activeVersionForEvent(event.id)
        // 1) PRIORITÉ : records pré-calculés par EventPredict (pont localStorage,
        //    par scénario/version). Marche sans API. Fallback sur 'current'.
        const versionId = this.selectedScenarioByEventId[event.id] || 'current'
        const saved =
          this.readSavedRecords(event.id, versionId) ||
          this.readSavedRecords(event.id, 'current') ||
          this.readAnySavedRecords(event.id)
        if (saved?.records?.length) {
          next[event.id] = saved.records
          meta[event.id] = {
            quantityAdjustments: saved.quantityAdjustments || {},
            menuConfig: saved.menuConfig || null,
            configuration: saved.configuration || null,
          }
          return
        }
        // 2) BDD : la version active rapatriée porte ses quantités par item
        //    (predictedRecords, même agrégat que le pont). Indépendant du
        //    localStorage → marche cross-device / autre session. Préféré à la
        //    reconstruction shop-level (qui n'a pas la granularité item).
        if (Array.isArray(ver?.predictedRecords) && ver.predictedRecords.length) {
          next[event.id] = ver.predictedRecords
          meta[event.id] = {
            quantityAdjustments: ver.quantityAdjustments || {},
            menuConfig: ver.menuConfig || null,
            configuration: null,
          }
          return
        }
        // 3) DERNIER RECOURS : reconstruire depuis la VERSION active. Reproduit le
        //    scénario (mêmes events sources, mêmes %) MAIS depuis shopGranularData
        //    qui est shop-level → souvent sans menuItemId → quantités par item
        //    absentes. D'où l'avertissement `degraded`.
        const existingPredictive = this.shopGranularData.filter(
          (record) => record.eventId === event.id && record.isPredictive,
        )
        const baseRecords = actualRecords.length
          ? actualRecords
          : this.shopGranularData.filter((r) => !r.isPredictive)
        const forced =
          ver?.selectedPredictionEventIds && ver.selectedPredictionEventIds.length
            ? ver.selectedPredictionEventIds
            : undefined
        const generated = generatePredictionsForEvent(event, this.pastEvents, baseRecords, forced)
        let recs = generated.length ? generated : existingPredictive
        // Records BRUTS (les % sont appliqués par buildStockRequirements via meta).
        recs = this.withManualRecords(recs, ver)
        next[event.id] = recs
        // Si aucun record n'a de menuItemId, buildStockRequirements (somme par
        // shop+menuItemId) ne matchera rien → quantités vides : on le signale.
        if (recs.length && !recs.some((r) => r.menuItemId || r.mappedMenuItemId || r.itemId)) {
          degraded = true
        }
        if (ver) {
          meta[event.id] = {
            quantityAdjustments: ver.quantityAdjustments || {},
            menuConfig: ver.menuConfig || null,
            configuration: null,
          }
        }
      })

      // Périmètre du scénario : seuls les PdV de sa menuConfig (ceux qu'Event Predict
      // affiche, PdV du Space Menu de la config du match). Les records portent aussi
      // les PdV ayant vendu pendant les matchs de référence sans être ouverts pour
      // celui-ci : ils étaient réarmés à tort (PAUC/CAEN, 1664 : 94,1 L au lieu de 72,8 L).
      Object.keys(next).forEach((eventId) => {
        next[eventId] = restrictRecordsToMenuConfig(next[eventId], meta[eventId]?.menuConfig)
      })
      this.predictionRecordsByEventId = next
      this.predictionMetaByEventId = meta
      this.ensureStockItemDefaults()

      // Avertit UNE fois par session : on n'a pas pu obtenir les quantités par
      // item (ni pont localStorage, ni predictedRecords BDD) → rouvrir EventPredict.
      if (degraded && !this._warnedPredictionDegraded) {
        this._warnedPredictionDegraded = true
        this.showSnackbar(this.t('srSnackPredictionDegraded'), 'warning')
      }
    },
    /**
     * Scénario par défaut d'un évènement = version active/défaut, sinon la 1re
     * version (sinon le v-chip-group `mandatory` resterait sans sélection).
     */
    ensureDefaultScenario(id) {
      if (!id || this.selectedScenarioByEventId[id]) return
      const def =
        this.defaultVersionIdForEvent(id) ||
        this.versionsForEvent(id)[0]?.id ||
        null
      if (def) this.selectedScenarioByEventId = { ...this.selectedScenarioByEventId, [id]: def }
    },
    /**
     * Sélection MULTIPLE d'évènements prédits : clic = toggle. L'objectif (target)
     * devient la SOMME des besoins de tous les évènements cochés (stockRowsRaw
     * agrège déjà par shop+item sur objectiveEvents). Chaque évènement garde son
     * scénario (version) propre dans selectedScenarioByEventId.
     */
    async selectEvent(id) {
      if (!(await this.guardPlanEdit())) return
      if (!id) { this.selectedEventIds = []; return }
      if (this.selectedEventIds.includes(id)) {
        this.selectedEventIds = this.selectedEventIds.filter((eid) => eid !== id)
        return
      }
      this.selectedEventIds = [...this.selectedEventIds, id]
      this.ensureDefaultScenario(id)
      // Versions BDD de l'event fraîchement coché (best-effort, seuls les events
      // sélectionnés au mount sont déjà synchronisés) → scénario par défaut et
      // prédictions réévalués une fois rapatriées.
      this.syncBddVersions([id]).then(() => {
        this.ensureDefaultScenario(id)
        this.refreshSelectedPredictions()
      })
      // Date prévue = date de l'évènement si pas déjà fournie par ?date=.
      if (!this.plannedEventDate) {
        const ev = this.events.find((e) => String(e.id) === String(id))
        if (ev) this.plannedEventDate = ev.eventDate || ev.date || null
      }
    },
    /** Changement de scénario (version) → relit les records → quantités MAJ. */
    async selectScenario(eventId, versionId) {
      if (!(await this.guardPlanEdit())) return
      this.selectedScenarioByEventId = { ...this.selectedScenarioByEventId, [eventId]: versionId }
      this.resetGeneratedOutputs()
      this.refreshSelectedPredictions()
    },
    async loadReferenceSales() {
      // Règle 3 : agrège les ventes de l'event de référence par menu item + PDV.
      if (this.objectiveSource !== 'sales' || !this.referenceEvent) {
        this.referenceSalesRecords = []
        return
      }
      const spaceId = this.currentSpace?.id || this.route.params?.spaceId
      const ev = this.referenceEvent
      const fromDate = ev.eventDate || ev.date || ev.startDate
      const toDate = ev.eventEndDate || ev.endDate || fromDate
      this.referenceSalesLoading = true
      this.referenceSalesDegraded = false
      this.referenceSalesError = null
      try {
        const [salesRes, mappings] = await Promise.all([
          fetchReferenceSales(spaceId, { fromDate, toDate }),
          getShopElementMappings(spaceId).catch(() => []),
        ])
        this.referenceSalesDegraded = !!salesRes.degraded
        this.referenceSalesError = salesRes.error || null
        this.referenceSalesRecords = aggregateSalesToPredictedRecords(salesRes.rows, {
          mappings,
          menuItems: this.menuItems,
        })
        this.resetGeneratedOutputs()
        this.ensureStockItemDefaults()
        await this.loadPreviousInventory()
      } catch (err) {
        this.referenceSalesError = err?.message || 'sales-error'
        this.referenceSalesRecords = []
      } finally {
        this.referenceSalesLoading = false
      }
    },
    configurationForEvent(event) {
      if (!event) return null
      // Config embarquée sur l'event : acceptée SEULEMENT si son id existe
      // encore dans la liste fraîche (une config hard-delete côté backend reste
      // sérialisée sur l'event → ne pas la ressusciter).
      const embeddedId = event.configuration?.id
      if (embeddedId && this.configurations.some((cfg) => cfg.id === embeddedId)) {
        return event.configuration
      }
      if (event.configurationId) {
        const found = this.configurations.find((cfg) => cfg.id === event.configurationId)
        if (found) return found
      }
      return this.configurations.find((cfg) => cfg.id !== 'cfg-all') || this.configurations[0] || null
    },
    /** Vrai si la config contient au moins un shop référencé par les records. */
    configContainsRecordShops(configuration, records) {
      const elements = collectFbElements(configuration)
      if (!elements.length) return false
      const elementKeys = new Set()
      elements.forEach((el) => {
        [el.id, el.registryId, el.name, el.shopName]
          .filter(Boolean)
          .forEach((k) => elementKeys.add(String(k)))
      })
      return (records || []).some((r) =>
        [r.shopId, r.elementId, r.shop, r.shopName, r.elementName, r.registryId]
          .filter(Boolean)
          .some((k) => elementKeys.has(String(k))),
      )
    },
    /**
     * Résout la config pour buildStockRequirements en garantissant qu'elle
     * CONTIENT les shops des records. Ordre : config persistée par EventPredict →
     * config par défaut de l'event → balayage de TOUTES les configs du store pour
     * trouver celle qui contient les shops (le fallback par défaut peut renvoyer
     * une config homonyme vide).
     */
    resolveConfigForRecords(event, records, metaConfig, menuConfig) {
      // metaConfig = config embarquée dans la version EventPredict. Rejetée si
      // elle porte un id ABSENT de la liste fraîche (= config supprimée
      // sérialisée). Une config valide (id présent) ou sans id / synthétique
      // reste acceptée : elle peut porter le layout `data.elements` que l'API
      // /configurations ne renvoie pas.
      const metaId = metaConfig?.id
      const metaDeleted =
        !!metaId &&
        metaId !== 'synthetic-restock' &&
        !this.configurations.some((cfg) => cfg.id === metaId)
      if (metaConfig && !metaDeleted && this.configContainsRecordShops(metaConfig, records)) return metaConfig
      const def = this.configurationForEvent(event)
      if (def && this.configContainsRecordShops(def, records)) return def
      const match = this.configurations.find((cfg) => this.configContainsRecordShops(cfg, records))
      if (match) return match
      // Dernier recours : aucune config (store/meta) ne contient ces shops — ex.
      // configs renvoyées par l'API SANS `data.elements`. On reconstruit une
      // config synthétique depuis les records + menuConfig. Le packaging au niveau
      // shop est perdu, mais les items + recettes (menuItems) restent corrects.
      const synth = this.buildSyntheticConfig(records, menuConfig)
      // Dernier recours : synthétique si elle a des shops, sinon la config
      // par défaut VALIDÉE (jamais la metaConfig morte).
      return collectFbElements(synth).length ? synth : (def || null)
    },
    /** Config synthétique (shops = ids/noms des records + clés menuConfig). */
    buildSyntheticConfig(records, menuConfig) {
      const byShop = new Map()
      const add = (id, name) => {
        const key = String(id || '')
        if (!key || byShop.has(key)) return
        byShop.set(key, { id: key, name: name || key, type: 'shop', components: [] })
      }
      ;(records || []).forEach((r) => add(r.shopId || r.elementId || r.shop, r.shop || r.shopName || r.elementName))
      Object.keys(menuConfig || {}).forEach((sid) => add(sid, sid))
      return {
        id: 'synthetic-restock',
        name: this.t('srSyntheticConfigName'),
        data: { floors: [{ elements: Array.from(byShop.values()) }] },
      }
    },
    configurationNameForEvent(event) {
      return this.configurationForEvent(event)?.name || ''
    },
    eventLabel(event) {
      return event?.eventName || event?.name || this.t('srEventFallback')
    },
    eventDateLabel(event) {
      return formatDateMedium(event?.eventDate || event?.date)
    },
    resetGeneratedOutputs() {
      // Garde loadPlan : poser selectedEventIds déclenche le watcher qui
      // arrive ici et viderait restockedRows + drapeaux fraîchement restaurés
      // → le plan chargé se détruirait lui-même.
      if (this.loadingPlan) return
      this.restockGenerated = false
      this.shoppingGenerated = false
      this.restockedRows = {}
    },
    ensureStockItemDefaults() {
      // Garde loadPlan : le watcher stockSettingsSignature ÉCRIT
      // stockAdjustments et écraserait les valeurs du plan.
      if (this.loadingPlan) return
      const adjustments = { ...this.stockAdjustments }
      this.stockSettingsRows.forEach((row) => {
        if (adjustments[row.itemKey] == null) adjustments[row.itemKey] = 100
      })
      this.stockAdjustments = adjustments
    },
    recipeComponentsForStockItem(item) {
      const normalize = (value) => String(value || '').trim().toLowerCase()
      const ids = new Set([item?.itemId, item?.sourceId].filter(Boolean).map(String))
      const itemName = normalize(item?.itemName)
      const recipe = (this.menuItems || []).find((menuItem) =>
        ids.has(String(menuItem?.id)) ||
        ids.has(String(menuItem?.sourceId)) ||
        normalize(menuItem?.name) === itemName,
      )
      if (!recipe) return []

      const rawParts = [
        ...(Array.isArray(recipe.components) ? recipe.components : []),
        ...(Array.isArray(recipe.ingredients) ? recipe.ingredients : []),
        ...(Array.isArray(recipe.comboItems) ? recipe.comboItems : []),
      ]
      const seen = new Set()
      return rawParts.reduce((parts, component, index) => {
        const name =
          component?.name ||
          component?.itemName ||
          component?.menuItemName ||
          component?.componentName ||
          component?.marketPriceItemName
        if (!name || normalize(name) === itemName) return parts
        const key = String(component?.id || component?.sourceId || `${name}-${index}`)
        if (seen.has(key)) return parts
        seen.add(key)
        parts.push({
          key,
          name,
          quantity: component?.numberOfUnits ?? component?.quantity ?? component?.qty ?? null,
          unit: component?.unit || component?.measurementUnit || '',
        })
        return parts
      }, []).slice(0, 8)
    },
    isStockSelected(itemKey) {
      return !this.stockExcluded[itemKey]
    },
    async setStockSelected(itemKey, checked) {
      if (!(await this.guardPlanEdit())) return
      const next = { ...this.stockExcluded }
      if (checked) delete next[itemKey]
      else next[itemKey] = true
      this.stockExcluded = next
    },
    async toggleAllStock(select) {
      if (!(await this.guardPlanEdit())) return
      if (select) {
        this.stockExcluded = {}
      } else {
        const next = {}
        this.stockSettingsRows.forEach((r) => { next[r.itemKey] = true })
        this.stockExcluded = next
      }
    },
    stockAdjustment(itemKey) {
      return Number(this.stockAdjustments[itemKey] ?? 100)
    },
    /** Part remplie (en %) de la piste rouge du curseur, même borne max que l'input. */
    stockSliderFill(itemKey) {
      const value = this.stockAdjustment(itemKey)
      const max = Math.max(200, value)
      return `${Math.min(100, Math.max(0, (value / max) * 100))}%`
    },
    /** Champ de valeur libre : n'écrit que si la valeur a changé (même règle
     *  qu'Event Predict, commitIfChanged). */
    commitPercentIfChanged(value, current, apply) {
      if (value == null || !Number.isFinite(Number(value))) return
      if (current != null && Number(value) === Number(current)) return
      apply(Math.max(0, Number(value)))
    },
    async setStockAdjustment(itemKey, value) {
      if (!(await this.guardPlanEdit())) return
      this.stockAdjustments = {
        ...this.stockAdjustments,
        [itemKey]: Number(value) || 0,
      }
      // Chantier 388 : le curseur de la carte remet tous les PDV de l'article
      // au même % (règle Event Predict, handleItemAdjustment).
      this.stockShopPercents = clearItemShopPercents(this.stockShopPercents, itemKey)
      this.resetGeneratedOutputs()
    },
    async applyStockAdjustmentToAll(percent) {
      if (!(await this.guardPlanEdit())) return
      const next = { ...this.stockAdjustments }
      this.stockSettingsRows.forEach((row) => {
        next[row.itemKey] = Number(percent) || 0
      })
      this.stockAdjustments = next
      // Raccourcis 80 / 100 / 120 et Reset : réglages PDV effacés aussi.
      this.stockShopPercents = {}
      this.resetGeneratedOutputs()
    },
    // ── Chantier 388 : répartition du besoin par PDV (drawer article) ────────
    /** Vrai quand les PDV de l'article n'ont pas tous le même % (« Mixte »). */
    /** Prévision brute de la ligne (avant curseur et tampon). */
    stockPredicted(item) {
      return this.stockOutcomeByItem[item.itemKey]?.predictedQuantity ?? item.totalQuantity
    },
    hasPdvBuffer(itemKey) {
      return (this.stockBufferByItem[itemKey] || 0) > 0
    },
    isStockAdjustmentMixed(itemKey) {
      const shopIds = (this.stockShopRowsByItem[itemKey] || []).map((row) => row.shopId)
      return isItemPercentMixed(this.stockShopPercents, this.stockAdjustments[itemKey], shopIds, itemKey)
    },
    /** Bouton PDV de la carte : article inclus et servi par au moins 2 PDV. */
    canOpenStockShops(itemKey) {
      return !this.stockExcluded[itemKey] && (this.stockShopRowsByItem[itemKey] || []).length > 1
    },
    /**
     * Plan chargé : la garde passe AVANT l'ouverture. Le drawer (z-index 2200)
     * recouvrirait le dialogue de garde s'il s'ouvrait pendant un glissement
     * de curseur, et il affiche le calcul vivant, pas la photo du plan.
     */
    async openStockShops(itemKey) {
      if (!(await this.guardPlanEdit())) return
      this.shopsDrawerItemKey = itemKey
    },
    setStockShopsDrawerOpen(open) {
      if (!open) this.shopsDrawerItemKey = null
    },
    async setStockShopPercent({ shopId, value }) {
      const itemKey = this.shopsDrawerItemKey
      if (itemKey == null || !(await this.guardPlanEdit())) return
      const percent = normalizeShopPercent(value) ?? 0
      this.stockShopPercents = {
        ...this.stockShopPercents,
        [shopPercentKey(shopId, itemKey)]: percent,
      }
      this.resetGeneratedOutputs()
    },
    /** Réinitialisation d'un PDV : retour au % de l'article. */
    async clearStockShopPercent({ shopId }) {
      const itemKey = this.shopsDrawerItemKey
      if (itemKey == null || !(await this.guardPlanEdit())) return
      const next = { ...this.stockShopPercents }
      delete next[shopPercentKey(shopId, itemKey)]
      this.stockShopPercents = next
      this.resetGeneratedOutputs()
    },
    resetStockAdjustments() {
      this.applyStockAdjustmentToAll(100)
    },
    // ── fiche 314-01 — onglet Espaces de stockage ────────────────────────────
    /** Override en % (0–200) du nécessaire d'une ligne storage. */
    async setStoragePercent(key, value) {
      if (!(await this.guardPlanEdit())) return
      this.storagePercents = {
        ...this.storagePercents,
        [key]: normalizeStoragePercent(value),
      }
      this.resetGeneratedOutputs()
    },
    /** Case de la carte STOCK : décochée = 0 %, recochée = retour au défaut (100 % ou global). */
    setStorageIncluded(key, included) {
      return included ? this.clearStoragePercent(key) : this.setStoragePercent(key, 0)
    },
    /** Retour au défaut (100 % ou global actif) pour une ligne storage. */
    async clearStoragePercent(key) {
      if (!(await this.guardPlanEdit())) return
      const next = { ...this.storagePercents }
      delete next[key]
      this.storagePercents = next
      this.resetGeneratedOutputs()
    },
    /** « Ajustement Global » storage — % des lignes sans réglage individuel. */
    async setStorageGlobalPercent(value) {
      if (!(await this.guardPlanEdit())) return
      this.storageGlobalPercent = normalizeStoragePercent(value)
      this.resetGeneratedOutputs()
    },
    async toggleStorageGlobal(enabled) {
      if (!(await this.guardPlanEdit())) return
      this.storageGlobalEnabled = Boolean(enabled)
      this.resetGeneratedOutputs()
    },
    async resetStorageGlobal() {
      if (!(await this.guardPlanEdit())) return
      this.storageGlobalPercent = 100
      this.resetGeneratedOutputs()
    },
    /** Liste des inventaires sauvegardés (réconciliations) — best-effort,
     *  jamais bloquant : KO → le sélecteur ne montre que « Automatique ». */
    async loadInventoryReconciliations(spaceId) {
      if (!spaceId) return
      this.inventoryReconciliationsLoading = true
      try {
        const rows = await listInventoryReconciliations(spaceId)
        this.inventoryReconciliations = Array.isArray(rows) ? rows : []
      } catch (e) {
        this.inventoryReconciliations = []
      } finally {
        this.inventoryReconciliationsLoading = false
      }
    },
    /** Changement d'inventaire source (bandeau). Handler explicite, pas de
     *  v-model : guardPlanEdit doit pouvoir refuser AVANT mutation. */
    async onSourceInventoryChange(value) {
      const next = value || null
      if (next === this.sourceInventoryEventId) return
      if (!(await this.guardPlanEdit())) return
      this.sourceInventoryEventId = next
      this.resetGeneratedOutputs()
      await this.loadPreviousInventory()
    },
    /** Pousse dans la cloche les alertes de seuils encore jamais notifiées ce
     *  montage. Ne tire que sur données résolues — pas pendant un chargement,
     *  un restore d'état ou le chargement d'un plan. */
    emitStorageAlertNotifications() {
      if (this.storageInventoryLoading || this.previousInventoryLoading) return
      if (this.restoringState || this.loadingPlan) return
      const spaceId = this.storageSpaceId || this.route.params?.spaceId || ''
      this.storageAlertsList.forEach((alert) => {
        const key = `${spaceId}:${alert.dedupeKey}`
        if (this._storageAlertsNotified.has(key)) return
        this._storageAlertsNotified.add(key)
        notify({
          type: 'inventory',
          // titleKey : traduit au rendu (suit la langue) ; le message reste la
          // donnée brute item (espace), non traduisible.
          titleKey: alert.kind === 'nearMax' ? 'srNotifStorageNearMax' : 'srNotifStorageNearMin',
          message: alert.elementName ? `${alert.name} (${alert.elementName})` : alert.name,
          // Cible du clic (resolveNotificationRoute) : réarmement, onglet storage.
          meta: { spaceId, target: 'restock-storage' },
        })
      })
    },
    /** « À commander » d'une ligne storage — même rendu que buyInfo (étape 1). */
    storageBuyInfo(row) {
      if (!(row.required > 0)) {
        return {
          main: this.t('srBuyNothing'),
          sub: this.t('srBuyNothingHint'),
          covered: true,
          unknown: false,
        }
      }
      // Même résolution que storagePackagingByKey (Market Prices inclus) : sans
      // ça « À commander » restait en unités brutes sur les réserves libres,
      // alors que la ligne juste au-dessus affichait déjà ses colis.
      const packaging = computePackagingForQuantity(
        { itemId: row.menuItemId || undefined, itemName: row.name, unit: row.unit },
        row.required,
        this.ingredients,
        this.components,
        this.menuItems,
        this.marketPrices,
      )
      if (!packaging) {
        return {
          main: this.formatLooseQuantity(row.required, row.unit),
          sub: this.t('srBuyNoPackaging'),
          covered: false,
          unknown: false,
        }
      }
      const covered = coveredQuantityForPackaging(packaging)
      const loose = Math.max(0, roundForUnit(covered - row.required, row.unit))
      const parts = [`= ${this.formatLooseQuantity(covered, row.unit)}`]
      if (loose > 0) {
        parts.push(`${this.formatLooseQuantity(loose, row.unit)} ${this.t('srBuyLooseAfter')}`)
      }
      return {
        main: this.formatPackedQuantity(packaging, row.unit),
        sub: parts.join(' · '),
        covered: false,
        unknown: false,
      }
    },
    /**
     * Format du colis d'une ligne storage : « 1 pack = 24 Pc ». Rappelé UNE
     * fois par ligne (chantier 317) — l'ancienne conversion par valeur répétait
     * « (41,7 packs de 24 Pc) » sur le curseur, le tampon et le nécessaire, et
     * se faisait tronquer dès que le bouton Reset apparaissait. La conversion
     * complète reste sur « À commander » (storageBuyInfo), seule quantité
     * réellement achetée.
     * Chaîne vide si le conditionnement ne se résout pas — la ligne garde alors
     * ses unités brutes, sans chip vide.
     */
    /**
     * Tampon d'une ligne storage affiché en colis (« 12 fûts de 20 L (240 L) »). `row.buffer` reste
     * en unités de base, comme le restant : seul l'affichage change, le calcul du nécessaire non.
     * Sans conditionnement connu sur le Market Price : unités brutes, comme avant.
     */
    storageBufferText(row) {
      return this.bufferText(row.buffer, { name: row.name, marketPriceId: row.marketPriceId }, row.unit)
    },
    /** Tampon (unités de base) d'une carte, en conditionnement du Market Price, sinon en unité réelle. */
    bufferText(units, ref, unit) {
      const mp = resolveMarketPrice(ref, this.marketPrices)
      return bufferDisplayText(units, mp, this.t, this.locale, this.formatLooseQuantity(units, unit))
    },
    storagePackFormat(row) {
      const packaging = this.storagePackagingByKey[row.key]
      if (!packSizeForPackaging(packaging)) return ''
      const type = pluralizePackLabel(
        packaging.packagingType || this.t('srDepositPackSuffix'),
        1,
      )
      const size = this.depositPackSizeLabel({ packaging, unit: row.unit })
      if (!size) return ''
      return this.t('srStoragePackFormat')
        .replace('{pack}', type)
        .replace('{size}', size)
    },
    /**
     * Catalogue /suppliers complet (id → nom/contact). Extrait
     * d'ensureRecipesLoaded : l'étape 1 en a besoin AVANT la feuille de course
     * (chips fournisseur + drawer d'édition — sans lui, le select du drawer
     * affiche l'id brut du fournisseur).
     */
    async ensureBomSuppliers() {
      if (this.bomSuppliers.length) return
      try {
        const res = await getSuppliers()
        this.bomSuppliers = Array.isArray(res) ? res : res?.data || []
      } catch (e) {
        console.warn('[restock] getSuppliers échoué:', e?.message)
      }
    },
    // ── fiche 314-01 — édition Market Price depuis l'étape 1 ─────────────────
    async openSupplierEdit(marketPriceRow) {
      if (!this.canEditMarketPrices || !marketPriceRow) return
      // Le drawer mappe supplierId → nom via la liste passée en prop : la
      // garantir chargée avant l'ouverture (sinon l'id brut s'affiche).
      await this.ensureBomSuppliers()
      // Options Good Type/Category : le drawer COPIE les props à l'ouverture
      // (localGoodTypeOptions) → charger AVANT d'ouvrir, pas après. Cache TTL :
      // coût nul dès la 2e ouverture.
      await Promise.allSettled([
        this.store.dispatch('marketPriceTypes/fetchMarketPriceTypes'),
        this.store.dispatch('productCategories/fetchProductCategories'),
      ])
      this.supplierEditRow = marketPriceRow
      this.supplierEditDialog = true
    },
    async onSupplierSaved() {
      this.supplierEditDialog = false
      this.supplierEditRow = null
      // Le nom fournisseur affiché (et les groupes de l'étape 3) suivent le
      // catalogue prix : invalidation + rechargement forcé.
      this.store.dispatch('inventory/invalidateMarketPrices')
      await this.store.dispatch('inventory/loadMarketPrices')
    },
    // Chantier 388 : `shopId` fourni, le réglage PDV du drawer prime sur le %
    // de l'article ; sans `shopId`, % de l'article (comportement historique).
    adjustedQuantity(quantity, unit, itemKey, shopId) {
      const percent = shopId == null
        ? this.stockAdjustment(itemKey)
        : effectiveShopPercent({
          shopPercents: this.stockShopPercents,
          itemPercents: this.stockAdjustments,
          shopId,
          itemKey,
        })
      return roundForUnit((Number(quantity) || 0) * (percent / 100), unit)
    },
    packagingForItem(item, quantity) {
      // 4e pool `marketPrices` OBLIGATOIRE (BUG-342-01, « Saucisse de
      // Francfort » en pièces) : les articles dont le conditionnement ne vit
      // que sur la ligne d'achat ne se résolvaient jamais ici, alors que
      // storagePackagingByKey et buyInfo, dans ce même fichier, passaient déjà
      // le pool.
      return computePackagingForQuantity(
        item,
        quantity,
        this.ingredients,
        this.components,
        this.menuItems,
        this.marketPrices,
      )
    },
    remainingQuantityForRow(row, packaging) {
      // Restant = stock Logistic (StockLevel − ventes, retour client
      // 2026-09-02) en priorité ; repli Inventory (Règle 3, comptage courant ou
      // snapshot event précédent) quand Logistic n'a rien pour cette ligne
      // (config pas chargé, article jamais mouvementé côté Logistic).
      //
      // IMPORTANT : keyé UNIQUEMENT sur row.shopId (l'élément F&B). Le stock
      // Storage n'est JAMAIS lu ici — il n'est pas physiquement dans ce shop et
      // ne réduit donc jamais le besoin d'un shop précis. Le Storage est déduit
      // au niveau de la feuille de course centrale (cf. nettedShopping).
      const logisticQty = lookupLogisticRemaining(this.logisticRemainingIndex, row.shopId, row.itemName)
      if (logisticQty != null) return logisticQty

      const live = this.storeInventoryCounts?.[row.shopId] || {}
      const prev = this.previousInventoryCounts?.[row.shopId] || {}
      const count =
        live[row.itemId] ||
        (row.sourceId ? live[row.sourceId] : null) ||
        prev[row.itemId] ||
        (row.sourceId ? prev[row.sourceId] : null)
      if (!count) return 0

      const direct = count.totalUnits ?? count.quantity ?? count.totalQuantity
      if (direct != null && Number.isFinite(Number(direct))) return Number(direct)

      const reference = findStockReference(row, this.ingredients, this.components, this.menuItems)
      // Mode unité réelle : contenance effective 1, le comptage est déjà en unités.
      if (isUnitModeReference(reference) || isUnitModeReference(row)) return countedRemaining(count, 1)
      const packSize = Number(
        packaging?.packagingUnitNumber ||
          reference?.inventoryQuantityPackaged ||
          reference?.packagingUnitNumber ||
          1,
      ) || 1
      // Formule partagée (src/utils/shoppingList.js) : packed*qtyPackaged + loose.
      return countedRemaining(count, packSize)
    },
    /**
     * Restant compté pour un itemId brut (comptage Storage/shop agrégé, sans row
     * de stock). Même formule que remainingQuantityForRow mais l'identité se
     * limite à l'itemId (résolu via findStockReference pour le packSize).
     */
    remainingFromCount(count, itemId) {
      if (!count) return 0
      const direct = count.totalUnits ?? count.quantity ?? count.totalQuantity
      if (direct != null && Number.isFinite(Number(direct))) return Number(direct)
      const reference = findStockReference(
        { itemId },
        this.ingredients,
        this.components,
        this.menuItems,
      )
      if (isUnitModeReference(reference)) return countedRemaining(count, 1)
      const packSize =
        Number(
          reference?.inventoryQuantityPackaged || reference?.packagingUnitNumber || 1,
        ) || 1
      return countedRemaining(count, packSize)
    },
    /**
     * Agrège le restant de plusieurs éléments (Storage ou shops) en une liste
     * d'entrées de stock identifiées, prête pour le matching :
     * `[{ itemId, sourceId, marketPriceId, name, unit, qty }]`.
     * Logistic en priorité, ÉLÉMENT PAR ÉLÉMENT (identité par nom, cf.
     * useLogisticRemaining) ; repli comptage Inventory (Règle 3, identité par
     * itemId via findStockReference) pour les seuls éléments que Logistic ne
     * couvre pas encore (config jamais chargé côté Logistic pour cet élément).
     */
    aggregateCountsForElements(ids) {
      const list = ids || []
      const logisticKeys = Object.keys(this.logisticRemainingIndex || {})
      const withLogistic = list.filter((elId) => logisticKeys.some((k) => k.startsWith(`${elId}::`)))
      const withoutLogistic = list.filter((elId) => !withLogistic.includes(elId))

      const map = new Map()
      logisticPoolEntriesForElements(this.logisticRemainingIndex, withLogistic).forEach((entry) => {
        const key = normalizeStr(entry.name)
        const prev = map.get(key)
        if (prev) prev.qty += entry.qty
        else map.set(key, entry)
      })

      withoutLogistic.forEach((elId) => {
        const bucket = this.storeInventoryCounts?.[elId] || {}
        Object.entries(bucket).forEach(([itemId, count]) => {
          if (!count) return
          const qty = this.remainingFromCount(count, itemId)
          if (!(qty > 0)) return
          const ref = findStockReference(
            { itemId },
            this.ingredients,
            this.components,
            this.menuItems,
          )
          const name = ref?.name || ref?.itemName || ''
          const key = name ? normalizeStr(name) : `__id:${itemId}`
          const prev = map.get(key)
          if (prev) {
            prev.qty += qty
            return
          }
          map.set(key, {
            itemId: String(itemId),
            sourceId: ref?.sourceId != null ? String(ref.sourceId) : null,
            marketPriceId: ref?.marketPriceId != null ? String(ref.marketPriceId) : null,
            name,
            unit: ref?.unit || '',
            qty,
          })
        })
      })
      return Array.from(map.values())
    },
    /**
     * Restant Logistic (retour client 2026-09-02) : chargé pour chaque config
     * objectif résolu, indépendamment de l'Inventaire source. `await`é en tête
     * de `loadPreviousInventory`, les deux sources de restant se rafraîchissent
     * ensemble à chaque appel existant (génération, changement d'event/scénario,
     * changement d'Inventaire source, etc.), sans multiplier les points d'appel.
     */
    async loadLogisticRemaining(spaceId, { fresh = false } = {}) {
      // Anti-race : loadPreviousInventory est appelé depuis 8 endroits, parfois
      // en rafale (changement d'event puis de scénario). Sans garde, une
      // réponse lente peut arriver APRÈS une plus récente et écraser un index à
      // jour avec un index obsolète (même défense que store/modules/logistics
      // `_stockSeq`, ici scopée à l'instance puisqu'on n'écrit pas ce store).
      const mySeq = (this._logisticRemainingSeq = (this._logisticRemainingSeq || 0) + 1)
      if (!spaceId) {
        if (mySeq === this._logisticRemainingSeq) this.logisticRemainingIndex = {}
        return
      }
      const configIds = Array.from(this.resolvedObjectiveConfigIds || [])
      // Même espace, mêmes configs : une lecture récente suffit (l'index n'est que lu).
      const { index } = await this._recentReads.run(
        logisticReadKey(spaceId, configIds),
        () => loadLogisticRemainingIndex({ spaceId, configIds }),
        { fresh },
      )
      // Mémoire de la lecture réussie, rejouée au démarrage suivant (jamais bloquant, jamais en échec).
      if (typeof window !== 'undefined') rememberLogisticConfigIds(window.localStorage, spaceId, configIds)
      if (mySeq === this._logisticRemainingSeq) this.logisticRemainingIndex = index
    },
    /**
     * @param {{fresh?: boolean}} [opts] fresh : ignore les lectures récentes gardées (génération,
     *   retour sur l'écran, chargement complet). Sans lui, les relectures rapprochées du
     *   chargement (watchers) réutilisent le résultat d'il y a moins de 15 s.
     */
    async loadPreviousInventory({ fresh = false } = {}) {
      const spaceId = this.route.params?.spaceId
      // Règle 3 : alimente inventoryStore.inventoryCounts (source canonique du
      // restant DE REPLI, Logistic est désormais la source primaire).
      // Mode Ventes → counts de l'event de référence ; mode Prévision →
      // counts de l'EVENT SÉLECTIONNÉ (celui qu'on vient de compter côté
      // Inventaire — charger l'event précédent écrasait ces comptages et
      // affichait REMAINING=0). Le snapshot event précédent reste disponible en
      // fallback via previousInventoryCounts plus bas.
      // Inventaire source explicite (maquette 14-08) : le choix du bandeau
      // prime sur la résolution implicite (référence / event sélectionné).
      const countsEventId =
        this.sourceInventoryEventId ||
        (this.objectiveSource === 'sales'
          ? this.referenceEventId
          : this.selectedEvents[0]?.id || null)
      // Choix explicite → l'event choisi devient la source du snapshot ET du
      // libellé du bandeau ; sinon cascade historique (event précédent).
      const previousEvent = this.sourceInventoryEventId
        ? this.events.find((e) => e.id === this.sourceInventoryEventId) || null
        : this.resolvePreviousEvent()
      // Appels identiques en vol (watchers, génération, chargement initial) : un seul
      // déroulé partagé. Seul ce qui est en vol est fusionné, jamais un résultat terminé
      // (generateRestockTable relit des données fraîches).
      const key = buildPreviousInventoryKey({
        spaceId,
        configIds: this.resolvedObjectiveConfigIds,
        countsEventId,
        sourceInventoryEventId: this.sourceInventoryEventId,
        objectiveSource: this.objectiveSource,
        selectedEventIds: this.selectedEvents.map((e) => e.id),
        previousEventId: previousEvent?.id,
      })
      // Une demande fraîche ne rejoint jamais une exécution en vol qui pourrait réutiliser un résultat gardé.
      return this._previousInventoryFlight.run(fresh ? `${key}|fresh` : key, () =>
        this.runPreviousInventoryLoad({ spaceId, countsEventId, previousEvent, fresh }),
      )
    },
    /** Lectures de l'inventaire précédent en parallèle (utils/restockPreviousInventory.js). */
    async runPreviousInventoryLoad({ spaceId, countsEventId, previousEvent, fresh = false }) {
      const skipPrevious = !spaceId || (this.objectiveSource !== 'sales' && !this.selectedEvents.length)
      // Lectures réseau réutilisables quelques secondes (mêmes paramètres = même réponse).
      const recent = (key, read) => this._recentReads.run(key, read, { fresh })
      const { counts, sourceEvent } = await readPreviousInventorySources({
        readLogistic: () => this.loadLogisticRemaining(spaceId, { fresh }),
        // Le store garde son fallback localStorage si l'API échoue.
        // Même événement, même espace : le GET n'est relancé qu'après 15 s ou sur demande fraîche
        // (le store garde les comptages du premier chargement). Un chargement en erreur n'est
        // jamais gardé : on lève pour que la lecture suivante réessaie.
        readStoreCounts: () =>
          spaceId
            ? recent(`store-counts:${spaceId}:${countsEventId || ''}`, async () => {
                await this.store.dispatch('inventory/loadInventory', { spaceId, eventId: countsEventId || null })
                const failure = this.store.state.inventory?.error
                if (failure) throw new Error(String(failure))
              })
            : null,
        skipPrevious,
        previousEvent,
        useLocalOnly: !!this.store.state.analyse?.fromMock,
        fetchPrevious: (eventId) => recent(`inventory:${spaceId}:${eventId}`, () => apiGetInventory(spaceId, eventId)),
        fetchLatest: () => recent(`inventory-latest:${spaceId}`, () => apiGetLatestInventory(spaceId)),
        readLocal: (eventId) => this.readLocalInventory(spaceId, eventId),
        extractCounts: extractInventoryCounts,
        findEventById: (id) => this.events.find((event) => event.id === id) || null,
        setLoading: (loading) => { this.previousInventoryLoading = loading },
      })
      this.previousInventoryCounts = counts
      this.previousInventoryEvent = sourceEvent || null
    },
    readLocalInventory(spaceId, eventId) {
      try {
        const raw = localStorage.getItem(localDb.inventoryCountsKey(spaceId, eventId))
        return raw ? JSON.parse(raw) : {}
      } catch (_) {
        return {}
      }
    },
    resolvePreviousEvent() {
      const selectedDates = this.selectedEvents
        .map((event) => dateOnlyTs(event.eventDate || event.date))
        .filter((ts) => ts != null)
      if (!selectedDates.length) return null
      const earliest = Math.min(...selectedDates)
      return [...this.events]
        .filter((event) => {
          const ts = dateOnlyTs(event.eventDate || event.date)
          return ts != null && ts < earliest
        })
        .sort((a, b) => dateOnlyTs(b.eventDate || b.date) - dateOnlyTs(a.eventDate || a.date))[0] || null
    },
    /**
     * Navigation de l'assistant (wizard). Force le panneau ciblé à être déplié
     * (le pas actif ne doit jamais s'afficher replié) et fixe l'étape courante.
     */
    goToStep(step) {
      if (step < 1 || step > 3) return
      this.currentStep = step
      if (step === 1) this.collapsed.stock = false
      else if (step === 2) this.collapsed.restock = false
      else if (step === 3) this.collapsed.shopping = false
      this.syncStepToUrl(step)
    },
    /** Reflète l'étape courante dans l'URL (?step=stock|restock|shopping). */
    syncStepToUrl(step) {
      const slug = STEP_SLUGS[step]
      if (!slug || this.route.query.step === slug) return
      this.router
        .replace({ query: { ...this.route.query, step: slug } })
        .catch(() => {}) // ignore NavigationDuplicated
    },
    /** @returns {Promise<boolean>} true = commande générée (sert à la sauvegarde auto). */
    async generateRestockTable() {
      if (!this.canGenerate) return false
      // Régénérer = recalculer en vivant → invalide la photo du plan chargé.
      if (!(await this.guardPlanEdit())) return false
      // Génération : toujours des données fraîches (jamais un résultat gardé).
      await this.loadPreviousInventory({ fresh: true })
      this.restockGenerated = true
      this.shoppingGenerated = false
      this.showSnackbar(this.t('srSnackRestockGenerated'), 'success')
      // Avance l'assistant vers l'étape Réarmement (panneau déplié).
      this.goToStep(2)
      return true
    },
    async generateShoppingList({ navigate = true } = {}) {
      if (!this.canGenerate) return
      if (!(await this.guardPlanEdit())) return
      if (!this.restockGenerated) await this.generateRestockTable()
      // Fournisseurs de l'espace : départagent les homonymes des lignes de stockage.
      await this.ensureBomSuppliers()
      this.shoppingGenerated = true
      // Mode ingrédients : hydrate les recettes (détail /menu-items/:id) avant
      // d'afficher l'explosion BOM.
      if (this.shoppingMode === 'ingredients') await this.ensureRecipesLoaded()
      // Génération groupée (navigate: false) : le message de la commande suffit.
      if (navigate) this.showSnackbar(this.t('srSnackShoppingGenerated'), 'success')
      // Avance l'assistant vers l'étape Feuille de course (panneau déplié).
      if (navigate) this.goToStep(3)
    },
    /** Bascule produits finis / ingrédients ; hydrate les recettes au besoin. */
    async setShoppingMode(mode) {
      // La photo d'un plan ne contient les groupes que pour le mode sauvegardé :
      // il n'existe AUCUNE donnée figée pour l'autre → mutation invalidante.
      if (mode !== this.shoppingMode && !(await this.guardPlanEdit())) return
      this.shoppingTab = 'suppliers'
      this.shoppingMode = mode
      if (mode === 'ingredients' && this.shoppingGenerated) await this.ensureRecipesLoaded()
    },
    /**
     * Ligne d'étape 1 qui est un composant (MenuComponent) : même test que
     * collectComponentOrders (resolveComponentDef sur le catalogue), lignes stockage exclues.
     */
    isComponentRow(row) {
      if (!row || row.elementType === 'storage') return false
      return !!resolveComponentDef({ sourceId: row.sourceId ?? row.itemId ?? null, name: row.itemName }, this.componentCatalog)
    },
    /**
     * Recettes (subComponents) des composants : nécessaires dès l'étape 1 (ingrédients
     * du résumé commande), pas seulement pour la feuille de course. Une seule fois.
     */
    async ensureComponentsHydrated() {
      if (this.componentsHydrated || !this.components.length) return
      this.componentsHydrated = true
      try {
        // Pas de `mergeSubComponentsFromCatalog` ici : il n'y a qu'UN catalogue
        // (`store.analyse.components`), et le fusionner avec lui-même serait un
        // no-op qui se lirait comme une étape utile. Ce catalogue est déjà hydraté
        // quand il vient de `useSpaceData` (vague 2b → `SET_COMPONENTS`) : dans ce
        // cas `hydrateSubComponents` ne déclenche aucun appel. Le fetch ne sert
        // qu'au chemin legacy (`utils/api.js`, liste brute sans `subComponents`).
        const { components: hydrated, hydrated: okCount, missing: koCount } =
          await hydrateSubComponents(this.components, { ingredients: this.ingredients })
        this.hydratedComponents = hydrated
        console.log(
          `[restock] recettes composants : ${hydrated.filter((c) => c?.subComponents?.length).length}/${hydrated.length} avec subComponents ` +
            `(détail : ${okCount} hydratés, ${koCount} sans recette)`,
        )
      } catch (e) {
        console.warn('[restock] hydratation composants échouée:', e?.message)
        this.hydratedComponents = this.components
      }
    },
    /**
     * Charge les recettes détaillées manquantes pour les menu items vendus/prédits.
     * La liste /menu-items ne porte pas ingredients/components/packagings : on lit
     * le détail /menu-items/:id (relations nichées) en parallèle, puis on cache.
     */
    ensureRecipesLoaded() {
      // Un seul chargement à la fois (déclencheur automatique + Générer + sauvegarde).
      if (!this.recipesInFlight) {
        this.recipesInFlight = this.loadMissingRecipes().finally(() => {
          this.recipesInFlight = null
        })
      }
      return this.recipesInFlight
    },
    async loadMissingRecipes() {
      // Le mapping ingrédient → fournisseur passe par : marketPrice.supplierId
      // (market prices) → /suppliers (nom). Garantit les deux chargés.
      try {
        await this.store.dispatch('inventory/loadMarketPrices')
      } catch (e) {
        console.warn('[restock] loadMarketPrices échoué:', e?.message)
      }
      await this.ensureBomSuppliers()
      // BUG-292-01 : recette des COMPOSANTS (échec toléré, voir ensureComponentsHydrated).
      await this.ensureComponentsHydrated()
      const ids = Array.from(
        new Set(this.menuItemDemandRows.map((d) => d.menuItemId).filter(Boolean)),
      )
      const missing = ids.filter((id) => !this.recipeByMenuItemId[id])
      if (!missing.length) return
      this.recipesLoading = true
      try {
        // BUG-294-01 — UN appel batch au lieu de N × GET /menu-items/:id : le
        // fan-out (~40 requêtes simultanées) déclenchait le TenantThrottlerGuard
        // (429) et chaque échec était caché comme « recette vide » → faux groupe
        // « Sans fournisseur (ingrédients manquants) », jamais retenté.
        // ⚠️ ids vide = TOUT le tenant côté backend — le guard !missing.length
        // ci-dessus est indispensable.
        const res = await getMenuItemRecipes(missing)
        const payload = res?.data || res
        const items = Array.isArray(payload?.items) ? payload.items : []
        const next = { ...this.recipeByMenuItemId }
        const returned = new Set()
        items.forEach((dto) => {
          if (!dto?.id) return
          returned.add(dto.id)
          next[dto.id] = normalizeRecipeFromBatch(dto)
        })
        // Id demandé mais absent de la réponse = item supprimé / hors tenant :
        // vraie absence de recette → cache vide LÉGITIME (produit fini), pas un
        // échec réseau.
        missing.forEach((id) => {
          if (!returned.has(id)) next[id] = { numberOfPiecesRecipe: 1, lines: [] }
        })
        this.mergeBomSuppliers(payload?.suppliers)
        this.recipeByMenuItemId = next
      } catch (e) {
        // Batch KO (500, timeout…) : repli détail per-id BORNÉ. Anti-poison :
        // aucun échec réseau n'est écrit comme « recette vide ».
        console.warn('[restock] batch recettes échoué — repli per-id borné:', e?.message)
        await this.loadRecipesFallback(missing)
      } finally {
        this.recipesLoading = false
      }
    },
    /** Fusionne les fournisseurs renvoyés par le batch dans bomSuppliers (dédupe par id). */
    mergeBomSuppliers(suppliers) {
      if (!Array.isArray(suppliers) || !suppliers.length) return
      const known = new Set(this.bomSuppliers.map((s) => s?.id))
      const added = suppliers.filter((s) => s?.id && !known.has(s.id))
      if (added.length) this.bomSuppliers = [...this.bomSuppliers, ...added]
    },
    /**
     * Repli si le batch échoue : détail /menu-items/:id avec concurrence bornée
     * à 4 (sous le seuil du TenantThrottlerGuard). Un id en échec n'est PAS
     * caché : absent de recipeByMenuItemId, il sera retenté au prochain
     * « Générer » — c'est l'état « à retenter », pas une recette vide.
     */
    async loadRecipesFallback(ids) {
      const next = { ...this.recipeByMenuItemId }
      let failed = 0
      await runWithConcurrency(ids, 4, async (id) => {
        try {
          const res = await getMenuItemById(id)
          const detail = res?.data || res
          if (detail) next[id] = normalizeRecipe(detail)
          else failed += 1
        } catch (e) {
          failed += 1
          console.warn('[restock] recette détail échouée:', id, e?.message)
        }
      })
      this.recipeByMenuItemId = next
      if (failed) this.showSnackbar(this.t('srSnackRecipesPartial'), 'warning')
    },
    /**
     * Résout le fournisseur d'une ligne d'ingrédient BOM par la chaîne réelle :
     *   ingredient → marketPriceId → marketPrice.supplierId → supplier
     * Sources, par ordre : (1) supplier déjà capté à l'hydratation (marketPrice
     * niché), (2) market price du store par marketPriceId, (3) ingrédient du
     * catalogue → son marketPriceId → market price. Le nom/contact vient du
     * marketPrice niché si présent, sinon du catalogue suppliers.
     */
    resolveIngredientSupplier(line) {
      // Plat sans recette exploitable (vrai produit fini type Coca/chips, OU
      // recette absente en base) : pas de matière à commander, pas de fournisseur
      // → groupe dédié « Sans fournisseur (ingrédients manquants) » (distinct
      // d'un ingrédient au mapping fournisseur cassé, qui reste « non défini »).
      if (line.itemType === 'MenuItem') {
        return {
          supplierId: '__finished__',
          supplierName: this.t('srNoSupplierGroup'),
          supplierEmail: '',
          supplierPhone: '',
        }
      }
      let supplierId = line.supplierId
      let supplierName = line.supplierName
      let mp = null

      // marketPriceId : depuis la recette, sinon via l'ingrédient du catalogue.
      // Une ligne issue d'un composant porte l'id de l'Ingredient dans
      // marketPriceId (clé d'agrégation) : s'il ne désigne aucun market price,
      // on repasse par l'ingrédient du catalogue.
      if (line.marketPriceId) {
        mp = this.marketPrices.find((m) => m.id === line.marketPriceId) || null
      }
      if (!mp) {
        const ids = [line.sourceId, line.key, line.marketPriceId].filter(Boolean)
        const ing = this.ingredients.find((i) => ids.includes(i.id))
        if (ing?.marketPriceId) mp = this.marketPrices.find((m) => m.id === ing.marketPriceId) || null
      }
      if (!supplierId && mp) supplierId = mp.supplierId || mp.supplier?.id || mp.supplier
      if (!supplierName && mp) supplierName = mp.supplierRel?.name || mp.supplier?.name || mp.supplierName

      supplierId = supplierId || '__unknown_supplier__'
      // Catalogue /suppliers d'abord (complet), puis store analyse en secours.
      const supplier =
        this.bomSuppliers.find((s) => s.id === supplierId) ||
        this.suppliers.find((s) => s.id === supplierId)
      return {
        supplierId,
        supplierName: supplierName || supplier?.name || this.t('srSupplierUndefined'),
        supplierEmail:
          supplier?.email || supplier?.contactEmail || supplier?.contact?.email || mp?.supplier?.email || '',
        supplierPhone:
          supplier?.phone || supplier?.telephone || supplier?.contactPhone || supplier?.contact?.phone || mp?.supplier?.phone || '',
      }
    },
    /**
     * Flux Inventaire → Sauvegarder (?action=shopping). Génère la feuille de
     * course dès que l'objectif + les besoins stock sont prêts (les prédictions
     * sont recalculées par le watcher selectedEventIds, parfois après loadAll),
     * puis défile vers le panneau fournisseurs (boutons Email par fournisseur).
     */
    async autoGenerateShopping() {
      const run = async () => {
        await this.generateShoppingList()
        await this.$nextTick()
        const el = this.$refs.shoppingPanel?.$el || this.$refs.shoppingPanel
        if (el?.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
      if (this.canGenerate) {
        await run()
        return
      }
      // Objectif/prédictions pas encore prêts : on attend canGenerate (max ~4s).
      await new Promise((resolve) => {
        const stop = this.$watch('canGenerate', async (ok) => {
          if (!ok) return
          stop()
          await run()
          resolve()
        })
        setTimeout(() => { stop(); resolve() }, 4000)
      })
    },
    isRestocked(rowKey) {
      return !!this.restockedRows[rowKey]
    },
    setRestocked(rowKey, checked) {
      this.restockedRows = {
        ...this.restockedRows,
        [rowKey]: !!checked,
      }
      // Sur un plan chargé, les confirmations font partie du document
      // (persistées automatiquement, avec lineOverrides).
      if (this.loadedPlanId) this.markPlanDirty()
    },
    markAllVisibleRestocked(checked) {
      const next = { ...this.restockedRows }
      this.filteredRestockRows.forEach((row) => {
        next[row.rowKey] = !!checked
      })
      this.restockedRows = next
      if (this.loadedPlanId) this.markPlanDirty()
    },
    formatLooseQuantity(quantity, unit) {
      const n = roundForUnit(quantity, unit)
      return `${n.toLocaleString('fr-FR')} ${unit || ''}`.trim()
    },
    /** Lot 4 — affichage arrondi au SUPÉRIEUR (à déposer, reste en vrac). */
    formatCeilQuantity(quantity, unit) {
      const n = ceilForUnit(quantity, unit)
      return `${n.toLocaleString('fr-FR')} ${unit || ''}`.trim()
    },
    /**
     * Lot 3 — rang ACHAT de l'étape 1 : ce qu'on achète RÉELLEMENT, dans
     * l'unité où le fournisseur vend, et le vrac que l'arrondi au colis laisse.
     *
     * Règle métier (JLH) : besoin de 3 pains, article vendu par sachet de 50 →
     * on commande 1 sachet, il reste 47 en vrac. Les trois mesures du rang
     * BESOIN disent « voilà ton vrai besoin », celle-ci dit « voilà ce que tu
     * vas réellement acheter ». Un colis qui paraît faux vient d'une quantité
     * par colis erronée sur la FICHE PRODUIT — jamais d'un ajustement ici.
     *
     * @returns {{main: string, sub: string, covered: boolean, unknown: boolean}}
     */
    /** Taille de colis d'une ligne PDV (même règle que le circuit), pour l'affichage. */
    /** Type, contenance et unité du colis de la ligne, pour dire les colis du circuit. */
    circuitPackaging(row, unit) {
      if (!row) return null
      const ref = Number(row.targetQuantity) > 0 ? row.targetQuantity : 1
      const packaging = this.packagingForItem(row, ref)
      return { packagingType: packaging && packaging.packagingType, unitsPerPack: packSizeForPackaging(packaging), unit: unit || row.unit }
    },
    circuitPackSizeOf(row) {
      const ref = Number(row.targetQuantity) > 0 ? row.targetQuantity : 1
      return packSizeForPackaging(this.packagingForItem(row, ref))
    },
    buyInfo(item) {
      const order = this.stockOrderByItem ? this.stockOrderByItem[item.itemKey] : undefined
      // Article décoché, ou plan chargé sans buyQuantity figé (plan
      // sauvegardé avant l'ajout du champ) → « — ».
      if (order == null) {
        return { main: '—', sub: '', covered: false, unknown: true }
      }
      return this.buyInfoForQuantity(item, order)
    },
    /** Libellé « À commander » d'une quantité donnée (ligne fusionnée du résumé commande incluse). */
    buyInfoForQuantity(item, order) {
      if (!(order > 0)) {
        return {
          main: this.t('srBuyNothing'),
          sub: this.t('srBuyNothingHint'),
          covered: true,
          unknown: false,
        }
      }
      const packaging = this.packagingForItem(item, order)
      if (!packaging) {
        // Pas de conditionnement au catalogue : on commande en vrac et on le
        // DIT, pour que le trou soit corrigé dans la fiche produit.
        return {
          main: this.formatLooseQuantity(order, item.unit),
          sub: this.t('srBuyNoPackaging'),
          covered: false,
          unknown: false,
        }
      }
      const covered = coveredQuantityForPackaging(packaging)
      const loose = Math.max(0, roundForUnit(covered - order, item.unit))
      const parts = [`= ${this.formatLooseQuantity(covered, item.unit)}`]
      if (loose > 0) {
        parts.push(`${this.formatLooseQuantity(loose, item.unit)} ${this.t('srBuyLooseAfter')}`)
      }
      return {
        main: this.formatPackedQuantity(packaging, item.unit, { inline: true }),
        sub: parts.join(' · '),
        covered: false,
        unknown: false,
      }
    },
    /**
     * Lot 5 (JLH) — explication du conditionnement, sur « À déposer » (le seul
     * endroit où le colis a un sens : la Prévision, elle, reste en unités de
     * recette). Null si la ligne n'a pas de conditionnement au catalogue.
     */
    depositHelp(row) {
      const p = row && row.packaging
      if (!p || !p.packedCount) return null
      // `gap` n'est PAS figé dans le snapshot (freezeRestockLine) : on le dérive
      // de la cible et du restant, tous deux figés — l'infobulle reste donc juste
      // sur un plan chargé comme sur un calcul vivant.
      const gap = Math.max(0, (Number(row.targetQuantity) || 0) - (Number(row.remainingQuantity) || 0))
      return this.t('srDepositHelpBody')
        // Accordé comme la cellule : « Carton de 6 bouteilles » au singulier
        // (on décrit UN colis), « 3 Cartons » accordé sur le compte.
        .replace('{pack}', `${this.depositPackLabelSingular(row)} ${this.t('srDepositHelpOf')} ${this.depositPackSizeLabel(row)}`)
        .replace('{need}', this.formatLooseQuantity(gap, row.unit))
        .replace(
          '{count}',
          `${p.packedCount.toLocaleString('fr-FR')} ${pluralizePackLabel(this.depositPackLabelSingular(row), p.packedCount)}`,
        )
        .replace('{deposited}', this.formatCeilQuantity(row.restockQuantity, row.unit))
        .replace('{loose}', this.formatCeilQuantity(row.surplusLoose, row.unit))
    },
    /**
     * Taille d'un colis en unités de recette, pour convertir paquets ⇄ unités.
     * `coveredQuantityForPackaging` porte déjà la conversion d'unité d'achat
     * (purchaseUnitConversion) : on la dérive d'un colis plutôt que de relire
     * packagingUnitNumber, sinon la conversion est perdue. Null si le
     * conditionnement ne se résout pas → l'affichage reste en unités.
     */
    depositPackSize(row) {
      if (!row || !row.packaging) return null
      return packSizeForPackaging(row.packaging)
    },
    /**
     * Quantité « À déposer » réellement AFFICHÉE pour la ligne : l'override du
     * plan chargé (stocké en unités, cf. setLineOverridePacks) prime sur la
     * quantité calculée. Tout total dérivé (sous-titre paquets, total de
     * groupe) doit lire CETTE valeur, sinon il contredit le champ que
     * l'utilisateur vient d'éditer.
     */
    effectiveRestockQuantity(row) {
      return this.lineOverrides[row.rowKey] ?? row.restockQuantity
    },
    /**
     * Total de PAQUETS d'un groupe article, tous PdV confondus (réunion
     * Bertrand 2026-08-19 : « Blumberger 50 + 27 → 77 packs »). Somme des
     * arrondis PAR LIGNE, pas arrondi de la somme : on dépose des colis
     * entiers par PdV. null si le conditionnement du groupe ne se résout pas
     * (le chip est alors absent, pas un 0 fabriqué).
     */
    groupPackTotal(group) {
      let total = 0
      let found = false
      for (const row of group?.rows || []) {
        if (!this.depositPackSize(row)) continue
        const count = packCountForQuantity(this.effectiveRestockQuantity(row), row.packaging)
        if (count == null) continue
        total += count
        found = true
      }
      return found ? total : null
    },
    /** Libellé du chip de groupe : « 77 Packs de 4 pièces » — type accordé sur
     *  le total, taille au singulier (c'est UN colis qu'on décrit). */
    groupPackTotalLabel(group) {
      const total = this.groupPackTotal(group)
      if (total == null) return ''
      const ref = (group.rows || []).find((r) => this.depositPackSize(r))
      const type = pluralizePackLabel(this.depositPackLabelSingular(ref), total)
      const size = this.depositPackSizeLabel(ref)
      return size ? `${total} ${type} ${this.t('srDepositHelpOf')} ${size}` : `${total} ${type}`
    },
    /**
     * Référence d'achat du groupe article : colonne « Supplier item » du Market
     * Price résolu (réunion Bertrand 2026-08-19 — « la référence du market
     * price qui est dans la recette »). Toutes les lignes d'un groupe désignent
     * le même article : la première référence résolue fait foi. Chaîne vide si
     * le catalogue ne la porte pas — rien d'affiché, pas de « — ».
     */
    marketPriceRefFor(group) {
      const row = (group?.rows || [])[0]
      if (!row) return ''
      // Pool marketPrices OBLIGATOIRE (même règle que packagingForItem,
      // BUG-342-01 ; oubli ici relevé par BUG-344-01) : une ligne libre type
      // « Coca-Cola Cherry - CAN 33CL »
      // n'existe que côté catalogue d'achat — sans le pool, pas de référence.
      // Sûr par construction : dernier pool + deux passes BUG-299-01 (ids avant
      // noms), un Market Price ne gagne que si rien côté recette ne résout.
      const src =
        row.packaging?.source ||
        findStockReference(row, this.ingredients, this.components, this.menuItems, this.marketPrices)
      if (!src) return ''
      return String(src.marketPrice?.supplierItem ?? src.supplierItem ?? '').trim()
    },
    /**
     * « À déposer » exprimé en NOMBRE DE PAQUETS (demande JLH) — c'est l'unité
     * de l'action physique : on ne dépose pas 1,2 sac. Le calcul, lui, reste en
     * unités de recette partout en aval (netting, feuille de course).
     */
    depositPackCount(row) {
      if (!this.depositPackSize(row)) return null
      // Quantité affichée (override du plan compris) — sinon le sous-titre
      // « 3 Cartons » contredit le champ que l'utilisateur vient d'éditer.
      return packCountForQuantity(this.effectiveRestockQuantity(row), row.packaging)
    },
    /** Type de colis, accordé sur le nombre déposé (« 3 Cartons », « 1 Sac »). */
    depositPackLabel(row) {
      return pluralizePackLabel(this.depositPackLabelSingular(row), this.depositPackCount(row))
    },
    /** Type de colis au singulier — « Carton de 6 bouteilles » reste au singulier. */
    depositPackLabelSingular(row) {
      const packaging = row && row.packaging
      return (packaging && packaging.packagingType) || this.t('srDepositPackSuffix')
    },
    /**
     * Conditionnement complet sous le nombre de colis : « Carton de 6 bouteilles
     * · 1,5 kg ». Sans la taille du colis, « 3 Carton » ne dit pas ce qu'on
     * charge dans le camion — et c'est justement la valeur que la fiche produit
     * doit corriger quand le compte paraît faux.
     */
    depositPackDetail(row) {
      const units = this.formatRestockUnits(row)
      const size = this.depositPackSizeLabel(row)
      if (!size) return units
      // « Carton de 6 bouteilles » : le type reste au singulier (c'est UN colis
      // qu'on décrit), seule l'unité de la taille s'accorde.
      return `${this.depositPackLabelSingular(row)} ${this.t('srDepositHelpOf')} ${size} · ${units}`
    },
    /**
     * Taille d'un colis telle qu'elle est écrite sur la fiche produit
     * (« 6 bouteilles », « 0,5 kg »). Chaîne vide si le catalogue ne la porte
     * pas — l'appelant retombe alors sur les seules unités de recette.
     */
    depositPackSizeLabel(row) {
      const packaging = row && row.packaging
      if (!packaging || !packaging.packagingUnitNumber) return ''
      const quantity = Number(packaging.packagingUnitNumber)
      const number = quantity.toLocaleString('fr-FR')
      // Un symbole de mesure (kg, L) est invariable ; un contenant nommé
      // (bouteille, boîte) s'accorde — pluralizePackLabel arbitre.
      const unit = pluralizePackLabel(packaging.packagingUnit || row.unit || '', quantity)
      return `${number} ${unit}`.trim()
    },
    /**
     * Total « À déposer » d'un article sur ses PDV, toujours exact : colis entiers
     * regroupés par type de colis, quantités en vrac regroupées par unité, jointes
     * par « + » si les PDV n'ont pas le même conditionnement (ex. « 3 Fûts + 2 Cartons »).
     */
    formatTotalDeposit(rows) {
      const list = (rows || []).filter((row) => Number(row.restockQuantity) > 0)
      if (!list.length) return this.formatCeilQuantity(0, rows?.[0]?.unit)
      const packs = new Map()
      const loose = new Map()
      for (const row of list) {
        const count = this.depositPackCount(row)
        if (count != null) {
          const singular = this.depositPackLabelSingular(row)
          packs.set(singular, (packs.get(singular) || 0) + count)
        } else {
          const unit = row.unit || ''
          loose.set(unit, (loose.get(unit) || 0) + (Number(this.effectiveRestockQuantity(row)) || 0))
        }
      }
      const parts = []
      for (const [singular, total] of packs) {
        parts.push(`${total.toLocaleString('fr-FR')} ${pluralizePackLabel(singular, total)}`)
      }
      for (const [unit, total] of loose) parts.push(this.formatCeilQuantity(total, unit))
      return parts.join(' + ')
    },
    formatRestockQuantity(row) {
      // Lot 4 — au supérieur : c'est une quantité qu'on dépose physiquement.
      const packCount = this.depositPackCount(row)
      if (packCount != null) {
        return `${packCount.toLocaleString('fr-FR')} ${this.depositPackLabel(row)}`
      }
      return this.formatCeilQuantity(row.restockQuantity, row.unit)
    },
    /** Rappel en unités de recette, en secondaire sous le nombre de paquets. */
    formatRestockUnits(row) {
      return this.formatCeilQuantity(row.restockQuantity, row.unit)
    },
    /** « 3 Cartons de 6 bouteilles » — même accord que « À déposer ». */
    formatPackedQuantity(packaging, unit, { inline = false } = {}) {
      if (!packaging) return ''
      const count = Number(packaging.packedCount || 0)
      const rawType = pluralizePackLabel(packaging.packagingType || this.t('srDepositPackSuffix'), count)
      // inline : bandeau de l'étape 1, le type vient au milieu d'une phrase (« 4 fûts de 30 L »).
      const type = inline ? inlinePackLabel(rawType) : rawType
      const size = this.depositPackSizeLabel({ packaging, unit })
      const label = `${count.toLocaleString('fr-FR')} ${type}`
      return size ? `${label} ${this.t('srDepositHelpOf')} ${size}` : label
    },
    formatShoppingQuantity(item) {
      // Ligne cuisine : libellé colis déjà formaté à l'étape 1 (buyInfo).
      if (item.quantityLabel) return item.quantityLabel
      // Conditionnement résolu = paquets, sans mode figé : l'ancien latch
      // `stockPackedModes` (seedé false quand la résolution échouait, persisté
      // dans snapshots et plans, plus aucune UI pour le lever) gardait table,
      // email et impression en pièces après coup — fiche 344-01.
      if (item.packaging) {
        return this.formatPackedQuantity(item.packaging, item.unit)
      }
      return this.formatLooseQuantity(item.quantity, item.unit)
    },
    /** Onglet Composants : affichage seul, remet la pagination à la première page. */
    openComponentsTab() {
      this.shoppingTab = 'components'
      this.shoppingPage = 1
    },
    /** Quantité brute pour le diagnostic feuille de course (prévu/shop/storage/…). */
    formatDiagQty(value, unit) {
      return this.formatLooseQuantity(Number(value) || 0, unit)
    },
    // Repli de la liste des PdV par article (liste de courses).
    isShopsExpanded(key) {
      return !!this.shopsExpanded[key]
    },
    toggleShops(key) {
      this.shopsExpanded = { ...this.shopsExpanded, [key]: !this.shopsExpanded[key] }
    },
    sourceSummary(row) {
      if (!row.sources?.length) return row.eventNames.join(', ')
      const names = row.sources.map((source) => source.menuItemName)
      return Array.from(new Set(names)).slice(0, 3).join(', ')
    },
    /**
     * BUG-288-01 — parts par menu item d'un article de stock partagé.
     * Fusionne les `sources` par NOM de plat (un même plat peut apparaître via
     * plusieurs lignes de recette) et applique le même ajustement % que
     * `targetQuantity` : la somme des parts reconstitue la colonne BESOIN.
     */
    buildSourceBreakdown(row) {
      if (!row?.sources?.length) return []
      const byName = new Map()
      row.sources.forEach((source) => {
        const name = source.menuItemName || ''
        if (!name) return
        const quantity = this.adjustedQuantity(source.componentQuantity, row.unit, row.itemKey, row.shopId)
        const previous = byName.get(name)
        if (previous) previous.quantity += quantity
        else byName.set(name, { key: name, name, quantity, unit: row.unit })
      })
      return Array.from(byName.values()).sort((a, b) => b.quantity - a.quantity)
    },
    // Plats (menu items) couverts par cet article de stock, agrégés sur toutes
    // les lignes du groupe « par article » → affiché dans l'en-tête du groupe.
    groupSourceSummary(group) {
      const names = []
      ;(group?.rows || []).forEach((row) => {
        ;(row.sources || []).forEach((s) => { if (s?.menuItemName) names.push(s.menuItemName) })
      })
      return Array.from(new Set(names)).slice(0, 3).join(', ')
    },
    exportRestockCsv() {
      if (!this.restockRows.length) return
      const headers = [
        this.t('srCsvShop'),
        this.t('srCsvItem'),
        this.t('srCsvTarget'),
        this.t('srCsvRemaining'),
        this.t('srCsvToDeposit'),
        // Le terrain dépose des paquets : la colonne unités reste (le calcul
        // aval y travaille), les deux colonnes colis s'ajoutent à côté.
        this.t('srCsvPackCount'),
        this.t('srCsvPackType'),
        this.t('srCsvPackSize'),
        this.t('srCsvUnit'),
        this.t('srCsvConfirmed'),
        this.t('srCsvEvents'),
      ]
      const lines = this.restockRows.map((row) => [
        row.shopName,
        row.itemName,
        row.targetQuantity,
        row.remainingQuantity,
        row.restockQuantity,
        this.depositPackCount(row) ?? '',
        this.depositPackCount(row) == null ? '' : this.depositPackLabel(row),
        // Taille d'un colis (« 6 bouteilles ») : sans elle, « 3 Carton » n'est
        // pas exploitable en dehors de l'écran.
        this.depositPackSizeLabel(row),
        row.unit,
        this.isRestocked(row.rowKey) ? this.t('srCsvYes') : this.t('srCsvNo'),
        (row.eventNames || []).join(' | '),
      ])
      this.downloadCsv('restock-table.csv', headers, lines)
    },
    // ── Aperçu fournisseurs (colonne droite) ──────────────────────────────
    scrollToSupplier(supplierId) {
      // Liste paginée : bascule d'abord sur la page qui porte ce fournisseur.
      const index = this.displayedShoppingGroups.findIndex((g) => g.supplierId === supplierId)
      if (index >= 0) this.shoppingPage = Math.floor(index / this.groupPageSize) + 1
      this.$nextTick(() => {
        const el = document.getElementById(`sr-supplier-${supplierId}`)
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
      })
    },
    exportShoppingCsv() {
      if (!this.displayedShoppingGroups.length) return
      const headers = [
        this.t(this.shoppingTab === 'components' ? 'srCsvKitchen' : 'srCsvSupplier'),
        this.t('srCsvItem'),
        this.t('srCsvQuantity'),
        this.t('srCsvUnit'),
        this.t('srColShops'),
      ]
      const lines = []
      this.displayedShoppingGroups.forEach((supplier) => {
        supplier.items.forEach((item) => {
          lines.push([
            supplier.supplierName,
            item.itemName,
            item.quantity,
            item.unit,
            (item.shopNames || []).join(' | '),
          ])
        })
      })
      const slug = this.plannedEventDate ? `-${String(this.plannedEventDate).slice(0, 10)}` : ''
      this.downloadCsv(`shopping-list${slug}.csv`, headers, lines)
    },
    // --- Liste de courses : actions fournisseur (email mailto / appel / impression) ---
    /**
     * Construit un email de commande clair et professionnel.
     * Mise en forme anti-spam : objet précis sans majuscules/points d'exclamation,
     * salutation + contexte + tableau d'articles aligné + demande explicite +
     * signature. Texte brut (limite mailto) mais structuré et lisible.
     * NB : la délivrabilité dépend surtout du compte d'envoi de l'utilisateur
     * (mailto envoie depuis SA messagerie) — ici on soigne le contenu.
     */
    buildSupplierEmail(supplier) {
      // Date prévue de l'évènement si fournie (depuis EventPredict), sinon today.
      const date = this.plannedEventDate
        ? formatDateMedium(this.plannedEventDate)
        : new Date().toLocaleDateString('fr-FR', {
          day: '2-digit', month: 'long', year: 'numeric',
        })
      const subject = `${this.t('srEmailSubjectPrefix')} ${this.spaceLabel} - ${date}`

      const items = supplier.items || []
      // Alignement des quantités en colonne pour une lecture nette.
      const labels = items.map((it) => this.formatShoppingQuantity(it))
      const pad = Math.min(40, Math.max(0, ...items.map((it) => (it.itemName || '').length)))
      const rows = items.map((it, i) => {
        const name = String(it.itemName || '').padEnd(pad, ' ')
        const shops = (it.shopNames || []).length ? `   (${it.shopNames.join(', ')})` : ''
        return `  • ${name}  ${labels[i]}${shops}`
      })

      const body = [
        `${this.t('srEmailGreeting')} ${supplier.supplierName},`,
        '',
        `${this.t('srEmailIntroPrefix')} ${this.spaceLabel}.`,
        '',
        this.t('srEmailItemsHeading'),
        ...rows,
        '',
        this.t('srEmailClosingRequest'),
        '',
        this.t('srEmailSignOff'),
        this.spaceLabel,
      ].join('\n')

      return { subject, body }
    },
    /**
     * Ouvre la messagerie de l'utilisateur (mailto) avec un email pré-rempli.
     * Garde-fou LONGUEUR : un `mailto:` > ~2000 caractères est silencieusement
     * ignoré par le shell OS (Windows/Outlook) — cas des groupes à beaucoup de
     * lignes (ex. « Produits finis »). Au-delà du seuil, on ouvre le mailto SANS
     * body (sujet + destinataire, court → s'ouvre toujours) et on copie le corps
     * complet dans le presse-papier pour un collage manuel.
     */
    async emailSupplier(supplier) {
      const { subject, body } = this.buildSupplierEmail(supplier)
      const to = supplier.supplierEmail || ''
      const base =
        `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}`
      const withBody = `${base}&body=${encodeURIComponent(body)}`

      // 1800 : marge sous la limite ~2000 des handlers mailto.
      let bodyCopied = false
      if (withBody.length > 1800) {
        try {
          await navigator.clipboard.writeText(body)
          bodyCopied = true
        } catch (_) {
          /* presse-papier indisponible (permission/insecure) : on ouvre quand même */
        }
        window.location.href = base
      } else {
        window.location.href = withBody
      }

      // Messages : destinataire manquant prioritaire, puis cas body long
      // (copié → « collez » ; copie ratée → repli Imprimer/Exporter).
      const tooLong = withBody.length > 1800
      if (!to) {
        this.showSnackbar(this.t('srSnackEmailMissing'), 'warning')
      } else if (tooLong && bodyCopied) {
        this.showSnackbar(this.t('srSnackEmailBodyCopied'), 'info')
      } else if (tooLong) {
        this.showSnackbar(this.t('srSnackEmailTooLong'), 'warning')
      }
    },
    /** Ouvre le popup email (colonne Aperçu) : contenu pré-rempli et ÉDITABLE (WYSIWYG). */
    openEmailDialog(group) {
      const { subject, body } = this.buildSupplierEmail(group)
      this.emailDialog = {
        open: true,
        supplierName: group.supplierName || '',
        to: group.supplierEmail || '',
        subject,
        body,
      }
      // Injecte le corps texte dans l'éditeur contenteditable (nl→<br>).
      this.$nextTick(() => {
        const ed = this.$refs.wysiwyg
        if (ed) ed.innerHTML = this.textToHtml(body)
      })
    },
    /** Applique une commande de mise en forme sur la sélection (execCommand). */
    wysiwygCmd(cmd) {
      const ed = this.$refs.wysiwyg
      if (ed) ed.focus()
      document.execCommand(cmd, false, null)
      this.onWysiwygInput()
    },
    /** Synchronise emailDialog.body (texte propre) depuis l'éditeur à chaque saisie. */
    onWysiwygInput() {
      const ed = this.$refs.wysiwyg
      if (ed) this.emailDialog.body = this.htmlToText(ed.innerHTML)
    },
    /** Texte brut → HTML d'affichage (échappe + nl→<br>). */
    textToHtml(text) {
      const esc = String(text || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
      return esc.replace(/\n/g, '<br>')
    },
    /** HTML de l'éditeur → texte propre pour le mailto (br/div/p→\n, li→« • », strip). */
    htmlToText(html) {
      let s = String(html || '')
      s = s.replace(/<\s*br\s*\/?\s*>/gi, '\n')
      s = s.replace(/<\/(div|p)>/gi, '\n')
      s = s.replace(/<li[^>]*>/gi, '  • ')
      s = s.replace(/<\/li>/gi, '\n')
      s = s.replace(/<\/(ul|ol)>/gi, '\n')
      s = s.replace(/<[^>]+>/g, '') // strip tags restants (gras/italique perdus en texte)
      const tmp = document.createElement('textarea')
      tmp.innerHTML = s
      s = tmp.value
      // Compacte les runs de >2 sauts de ligne.
      return s.replace(/\n{3,}/g, '\n\n').replace(/[ \t]+\n/g, '\n')
    },
    /** Envoie l'email éventuellement modifié via mailto (même garde-fou longueur). */
    async confirmSendEmail() {
      const { to, subject, body } = this.emailDialog
      const base = `mailto:${encodeURIComponent(to || '')}?subject=${encodeURIComponent(subject || '')}`
      const withBody = `${base}&body=${encodeURIComponent(body || '')}`

      let bodyCopied = false
      if (withBody.length > 1800) {
        try {
          await navigator.clipboard.writeText(body || '')
          bodyCopied = true
        } catch (_) {
          /* presse-papier indisponible : on ouvre quand même */
        }
        window.location.href = base
      } else {
        window.location.href = withBody
      }

      const tooLong = withBody.length > 1800
      if (!to) {
        this.showSnackbar(this.t('srSnackEmailMissing'), 'warning')
      } else if (tooLong && bodyCopied) {
        this.showSnackbar(this.t('srSnackEmailBodyCopied'), 'info')
      } else if (tooLong) {
        this.showSnackbar(this.t('srSnackEmailTooLong'), 'warning')
      }
      this.emailDialog.open = false
    },
    callSupplier(supplier) {
      if (!supplier.supplierPhone) {
        this.snackbarText = this.t('srSnackPhoneMissing')
        this.snackbarColor = 'warning'
        this.snackbar = true
        return
      }
      window.location.href = `tel:${String(supplier.supplierPhone).replace(/\s+/g, '')}`
    },
    printShoppingList() {
      if (!this.displayedShoppingGroups.length) return
      const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))
      const groupsHtml = this.displayedShoppingGroups.map((g) => {
        const rows = g.items.map((it) =>
          `<tr><td>${esc(it.itemName)}</td><td>${esc(this.formatShoppingQuantity(it))}</td><td>${esc((it.shopNames || []).join(', '))}</td></tr>`,
        ).join('')
        const contact = [g.supplierEmail, g.supplierPhone].filter(Boolean).join(' · ')
        return `<section><h2>${esc(g.supplierName)}${contact ? ` <small>(${esc(contact)})</small>` : ''}</h2>`
          + `<table><thead><tr><th>${esc(this.t('srPrintColArticle'))}</th><th>${esc(this.t('srPrintColQuantityToBuy'))}</th><th>${esc(this.t('srPrintColPos'))}</th></tr></thead>`
          + `<tbody>${rows}</tbody></table></section>`
      }).join('')
      const doc = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(this.t('srPrintListTitle'))} — ${esc(this.spaceLabel)}</title>`
        + '<style>body{font-family:system-ui,Arial,sans-serif;padding:24px;color:#0f172a}h1{font-size:1.3rem;margin:0 0 4px}'
        + '.sub{color:#475569;margin:0 0 18px}section{margin-bottom:18px;page-break-inside:avoid}h2{font-size:1.05rem;margin:0 0 6px}'
        + 'small{font-weight:400;color:#64748b}table{width:100%;border-collapse:collapse;font-size:0.85rem}'
        + 'th,td{border:1px solid #cbd5e1;padding:4px 8px;text-align:left}th{background:#f1f5f9}</style></head><body>'
        + `<h1>${esc(this.t('srPrintListTitle'))}</h1><p class="sub">${esc(this.spaceLabel)}`
        + `${this.referenceEvent ? ` · ${esc(this.eventLabel(this.referenceEvent))}` : ''}`
        + `${this.plannedEventDate ? ` · ${esc(formatDateMedium(this.plannedEventDate))}` : ''}</p>`
        + `${groupsHtml}</body></html>`
      const w = window.open('', '_blank')
      if (!w) {
        this.snackbarText = this.t('srSnackPrintBlocked')
        this.snackbarColor = 'warning'
        this.snackbar = true
        return
      }
      w.document.write(doc)
      w.document.close()
      w.focus()
      w.print()
    },
    downloadCsv(filename, headers, rows) {
      const allRows = [headers, ...rows]
      const csv = allRows
        .map((cols) => cols.map((col) => `"${String(col ?? '').replace(/"/g, '""')}"`).join(';'))
        .join('\n')
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
      this.showSnackbar(`${this.t('srExportGeneratedPrefix')} ${filename} ${this.t('srExportGeneratedSuffix')}`, 'success')
    },
    showSnackbar(text, color = 'success') {
      this.snackbarText = text
      this.snackbarColor = color
      this.snackbar = true
    },
  },
}
</script>

<style scoped>
/* En-tête Dashboard téléporté (nom d'espace + switcher + home), design AnalyseView. */
.sr-dash-header {
  display: flex;
  align-items: center;
  gap: 2px;
  margin-left: 4px;
  min-width: 0;
}
.sr-dash-home :deep(svg) {
  color: rgba(var(--v-theme-on-surface), 0.7);
}
.sr-dash-home:hover :deep(svg) {
  color: #ff3131;
}

/* Réconciliation « non rattachés » (vendus hors menu assigné) — step 2. */
.sr-unmapped-header {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  margin: 0.5rem 0 0.25rem;
  padding: 0.375rem 0.5rem;
  border-top: 1px dashed var(--border, #e5e7eb);
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--destructive, #ff3131);
  cursor: pointer;
  user-select: none;
}
.sr-unmapped-header:hover {
  background: color-mix(in srgb, var(--destructive, #ff3131) 6%, transparent);
}
.sr-table-unmapped {
  border-left: 3px solid var(--destructive, #ff3131);
}
.sr-unmapped-badge {
  display: inline-block;
  margin-left: 0.375rem;
  padding: 0 0.375rem;
  border-radius: 999px;
  font-size: 0.625rem;
  font-weight: 600;
  line-height: 1.1rem;
  color: var(--destructive, #ff3131);
  background: color-mix(in srgb, var(--destructive, #ff3131) 12%, transparent);
}
.space-restock-view {
  max-width: 1520px;
  margin: 0 auto;
  padding: 24px;
  color: #0f172a;
}

.sr-header {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 14px;
  flex-wrap: wrap;
}

/* Bandeau rouge épinglé au scroll (parité .ede-summary EventPredict).
   Classe posée sur <header class="sr-header sticky-header"> — était vide jusqu'ici. */
.sticky-header {
  position: sticky;
  top: 0;
  z-index: 20;
}

.sr-back {
  width: 36px;
  height: 36px;
  border-radius: 8px;
}

.sr-header-text {
  flex: 1 1 260px;
  min-width: 0;
}

.sr-title {
  margin: 0;
  font-size: 1.4rem;
  line-height: 1.2;
  font-weight: 800;
}

.sr-generate-hint {
  display: flex;
  align-items: center;
  margin: 8px 0 0;
  width: 100%;
  font-size: 0.8rem;
  color: #b45309;
}
.sr-sidebar-generate {
  margin-top: 12px;
}
.sr-sidebar-generate-hint {
  display: flex;
  align-items: flex-start;
  margin: 8px 0 0;
  font-size: 0.75rem;
  line-height: 1.35;
  color: #b45309;
}

.sr-subtitle {
  margin: 3px 0 0;
  color: #64748b;
  font-size: 0.85rem;
}

.sr-actions,
.sr-toolbox-nav,
.sr-panel-head-actions,
.sr-segmented,
.sr-slider-wrap {
  display: flex;
  align-items: center;
}

.sr-actions {
  gap: 10px;
  flex-wrap: wrap;
}

.sr-mobile-config-btn {
  display: none;
}

.sr-toolbox-nav {
  gap: 6px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}

.sr-toolnav-btn {
  appearance: none;
  border: 1px solid #e2e8f0;
  background: #fff;
  padding: 5px 12px;
  border-radius: 8px;
  font-size: 0.78rem;
  font-weight: 650;
  color: #475569;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
}

.sr-toolnav-btn:hover {
  background: #f8fafc;
}

.sr-toolnav-btn-active {
  background: #0f172a;
  color: #fff;
  border-color: #0f172a;
  pointer-events: none;
}

.sr-overview {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 16px;
}

.sr-metric {
  display: flex;
  align-items: center;
  gap: 12px;
  border-radius: 8px;
  padding: 16px 18px;
  background: #fff;
}

.sr-metric-value {
  font-size: 1.1rem;
  font-weight: 800;
  line-height: 1.1;
}

.sr-metric-label {
  color: #64748b;
  font-size: 0.74rem;
  font-weight: 650;
}

.sr-loading,
.sr-empty {
  text-align: center;
  color: #64748b;
  padding: 32px 16px;
}

.sr-loading {
  display: grid;
  place-items: center;
  gap: 12px;
  min-height: 300px;
}

.sr-body {
  display: grid;
  grid-template-columns: 292px minmax(0, 1fr) 340px;
  gap: 18px;
  align-items: start;
}

.sr-sidebar {
  /* Colonne à scroll propre (cf. .sr-body > *) — plus de sticky. */
  min-width: 0;
}

/* Les v-card Vuetify ont overflow:hidden : en colonne flex leur min-height
   automatique vaut 0 et elles se compressent au lieu de déborder, la colonne
   n'a alors rien à faire défiler sur un écran peu haut. */
.sr-sidebar > * {
  flex-shrink: 0;
}

.sr-toolbox-select {
  /* Espacement géré par le gap de .wsl-side (parité EventPredict). */
  margin-bottom: 0;
}

/* Assistant : pieds de navigation (le stepper a été remplacé par RestockWorkflowTabs). */
.sr-wizard-nav {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 18px;
  border-top: 1px solid var(--sr-border, #e2e8f0);
  background: var(--sr-subtle, #f8fafc);
}

.sr-wizard-nav-end {
  display: flex;
  align-items: center;
  gap: 12px;
}

/* Pieds d'assistant en grille 3 zones : navigation à gauche, pagination de la
   liste au CENTRE, action à droite. Le collage à l'écran vient du sticky
   global `.sr-wizard-nav` (plus bas), libéré par `overflow: clip` sur
   `.sr-panel`. Sélecteur doublé : bat le display:flex de la règle de base. */
.sr-wizard-nav.sr-wizard-nav-grid {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
}

.sr-wizard-nav-grid .sr-wizard-nav-side {
  min-width: 0;
}

.sr-wizard-nav-grid .sr-wizard-nav-pagination {
  justify-self: center;
}

.sr-wizard-nav-grid > :first-child {
  justify-self: start;
}

.sr-wizard-nav-grid .sr-wizard-nav-end {
  justify-self: end;
}

/* Boutons du pied d'assistant : les `v-btn` bruts héritent du style Vuetify
   (MAJUSCULES + letter-spacing + radius 4px) — hors charte. On les aligne sur
   les boutons de la page (`sr-inline-btn`, `sr-confirm-btn`, `sr-cta-btn`) :
   casse normale, graisse 700, radius de contrôle. */
.sr-wizard-nav :deep(.v-btn) {
  text-transform: none;
  letter-spacing: normal;
  font-weight: 700;
  border-radius: var(--fb-radius-control, 8px);
}

.sr-wizard-nav-hint {
  display: flex;
  align-items: center;
  margin: 0;
  font-size: 0.78rem;
  line-height: 1.3;
  color: #b45309;
}

@media (max-width: 720px) {
  .sr-wizard-nav {
    flex-wrap: wrap;
  }
  .sr-wizard-nav-end {
    flex-wrap: wrap;
  }
}

.sr-panel {
  /* Carte blanche = look EventPredict (radius 18, border #d9e2ec, ombre douce). */
  background: #ffffff;
  border: 1px solid #d9e2ec;
  border-radius: 18px;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04);
  /* clip (pas hidden) : même écrêtage au radius, mais SANS créer de scroll
     container — le pied sticky des 3 étapes colle au bas du viewport. */
  overflow: clip;
  margin-bottom: 16px;
}

.sr-events-head > div:first-child { margin-right: auto; }
.sr-events-body { display: contents; }
.sr-panel-head {
  display: flex;
  justify-content: space-between;
  gap: 14px;
  padding: 16px 18px;
  border-bottom: 1px solid #e2e8f0;
  /* En-tête plat (parité panneau de droite) : plus de pavé gris ; titre h2 déjà kicker. */
  background: transparent;
}

/* En-tête repliable : titre + chevron cliquables. */
.sr-panel-title {
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  user-select: none;
  border-radius: 6px;
  outline: none;
}
.sr-panel-title:focus-visible {
  box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.4);
}
.sr-collapse-icon {
  color: #64748b;
  transition: transform 0.15s ease;
  flex-shrink: 0;
}
.sr-badges {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  margin-left: 4px;
}

/* Titre de section (panneau) = kicker EventPredict (.ep-metrics-kicker). */
.sr-panel-head h2 {
  margin: 0;
  font-size: 0.6875rem;
  font-weight: 800;
  color: #64748b;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  line-height: 1.25;
}
/* Sous-titres de groupe / fournisseur : restent des intitulés lisibles. */
.sr-group-head h3,
.sr-supplier-head h3 {
  margin: 0;
  font-size: 0.98rem;
  line-height: 1.25;
  font-weight: 800;
}

.sr-panel-head p {
  margin: 3px 0 0;
  color: #64748b;
  font-size: 0.78rem;
}

.sr-panel-head-actions {
  justify-content: space-between;
  flex-wrap: wrap;
}

.sr-head-controls {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.sr-inline-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.sr-inline-btn {
  appearance: none;
  border: 1px solid #cbd5e1;
  background: #fff;
  color: #334155;
  border-radius: 7px;
  padding: 4px 9px;
  font-size: 0.74rem;
  font-weight: 700;
  cursor: pointer;
}

.sr-inline-btn:hover:not(:disabled) {
  background: #f8fafc;
  border-color: #94a3b8;
}

.sr-inline-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* fiche 314-01 — onglets étape 1 (PDV à stocker / Espaces de stockage). */
.sr-stock-tabs {
  display: flex;
  gap: 6px;
  padding: 10px 16px 0;
}
.sr-stock-tab-active {
  background: var(--sr-primary);
  border-color: var(--sr-primary);
  color: #fff;
}
.sr-stock-tab-active:hover:not(:disabled) {
  background: var(--sr-primary);
  border-color: var(--sr-primary);
}

/* fiche 314-01 — groupes par espace de stockage. */
/* Chantier 317 — le groupe ne posait qu'un padding : les lignes se touchaient,
   alors que les lignes PDV héritent d'un gap de `.sr-settings-list`. Padding
   horizontal aligné sur cette même liste (12px, et non 16px). */
/* « Ajustement Global » storage (maquette 14-08) : toolbar au-dessus des
   groupes — checkbox d'activation + curseur continu 0–200 %. Réutilise
   .sr-slider / .sr-slider-row / .sr-inline-btn des lignes. */
.sr-storage-global {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
  padding: 8px 12px;
  border-bottom: 1px solid var(--sr-border, #e5e7eb);
}
.sr-storage-global-check {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--sr-text, #111827);
  cursor: pointer;
  white-space: nowrap;
}
.sr-storage-global-slider {
  flex: 1;
  min-width: 220px;
  max-width: 420px;
}
.sr-storage-global-slider .sr-slider:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.sr-storage-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 12px 4px;
  /* Même logique @container que .sr-settings-list. */
  container-type: inline-size;
}
.sr-storage-group-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.85rem;
  font-weight: 700;
  color: #334155;
  margin: 6px 0 4px;
}
.sr-storage-alert {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border-radius: 6px;
  padding: 2px 7px;
  font-size: 0.72rem;
  font-weight: 700;
}
.sr-storage-alert--max {
  background: #fff7ed;
  color: #c2410c;
}

/* fiche 314-01 — Item Supplier Name (étape 1, onglet PDV). */
.sr-setting-supplier {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: #64748b;
  font-size: 0.74rem;
}
.sr-supplier-edit-btn {
  appearance: none;
  border: none;
  background: none;
  padding: 1px;
  cursor: pointer;
  color: #64748b;
  display: inline-flex;
  align-items: center;
}
.sr-supplier-edit-btn:hover {
  color: var(--sr-primary);
}
.sr-supplier-define-btn {
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-top: 4px;
  padding: 2px 8px;
  border: 1px solid var(--sr-primary);
  border-radius: 999px;
  background: none;
  color: var(--sr-primary);
  font-size: 0.74rem;
  font-weight: 500;
  cursor: pointer;
}
.sr-supplier-define-btn:hover {
  background: rgba(255, 49, 49, 0.08);
}

.sr-search {
  width: 260px;
  max-width: 100%;
}
/* Search box alignée Components Library : champ arrondi, fond clair, focus rouge. */
.sr-search :deep(.v-field) {
  border-radius: 10px;
  background: #f9fafb;
  transition: border-color 0.2s ease;
}
.sr-search :deep(.v-field:hover),
.sr-search :deep(.v-field--focused) {
  border-color: var(--sr-primary);
}

.sr-date-picker {
  width: 100%;
  border-bottom: 1px solid #e2e8f0;
}

.sr-objective-source {
  padding: 10px 12px 0;
}

.sr-objective-toggle {
  display: flex;
  gap: 4px;
  background: #f1f5f9;
  border-radius: 8px;
  padding: 3px;
}

.sr-objective-toggle button {
  flex: 1;
  appearance: none;
  border: none;
  background: transparent;
  border-radius: 6px;
  padding: 6px 8px;
  font-size: 12px;
  font-weight: 600;
  color: #64748b;
  cursor: pointer;
}

.sr-objective-toggle button.is-active {
  background: #fff;
  color: var(--sr-primary);
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
}

.sr-reference-event {
  margin-top: 8px;
}

.sr-objective-warning {
  margin: 6px 2px 0;
  font-size: 11px;
  line-height: 1.3;
  color: #b45309;
}

.sr-objective-hint {
  margin: 6px 2px 0;
  font-size: 11px;
  line-height: 1.3;
  color: #64748b;
}

.sr-event-quick-actions {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  padding: 10px 12px 0;
}

.sr-event-quick-actions button {
  appearance: none;
  border: 1px solid #e2e8f0;
  border-radius: 7px;
  background: #fff;
  color: #475569;
  padding: 5px 9px;
  font-size: 0.72rem;
  font-weight: 700;
  cursor: pointer;
}

.sr-event-quick-actions button:hover {
  background: #fff7ed;
  border-color: #fdba74;
  color: #9a3412;
}

.sr-event-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 420px;
  overflow-y: auto;
  padding: 12px;
}

.sr-event-item {
  width: 100%;
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 10px;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  background: #fff;
  color: inherit;
  cursor: pointer;
  text-align: left;
}

.sr-event-item:hover,
.sr-event-item.is-selected {
  border-color: #ff8a50;
  background: #fff7ed;
}

.sr-event-check {
  margin-top: 2px;
}

.sr-event-main {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.sr-event-name {
  font-size: 0.84rem;
  font-weight: 750;
  color: #0f172a;
}

.sr-event-meta {
  font-size: 0.73rem;
  color: #64748b;
}

.sr-step-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--sr-border, #e5e7eb);
  background: var(--sr-surface, #fff);
}

.sr-step-toolbar-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.sr-step-toolbar-label {
  color: var(--sr-muted, #6b7280);
  font-size: 11px;
  font-weight: 700;
}

.sr-inline-btn-select {
  margin-left: 4px;
  border-color: rgba(255, 49, 49, 0.25);
  color: var(--sr-primary, #ff3131);
}

.sr-compositions {
  margin: 14px 16px 2px;
  padding: 12px;
  border: 1px solid var(--sr-border, #e5e7eb);
  border-radius: 12px;
  background: var(--sr-subtle, #f7f7f8);
}

.sr-compositions-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
}

.sr-compositions-head h3 {
  margin: 0;
  color: var(--sr-text, #212121);
  font-size: 13px;
  font-weight: 750;
}

.sr-compositions-head p {
  margin: 2px 0 0;
  color: var(--sr-muted, #6b7280);
  font-size: 11px;
  line-height: 1.35;
}

.sr-compositions-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 24px;
  height: 24px;
  border-radius: 6px;
  background: var(--sr-surface, #fff);
  color: var(--sr-muted, #6b7280);
  font-size: 11px;
  font-weight: 750;
}

.sr-compositions-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 8px;
}

.sr-composition-card {
  padding: 10px;
  border: 1px solid var(--sr-border, #e5e7eb);
  border-radius: 9px;
  background: var(--sr-surface, #fff);
}

.sr-composition-title {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  color: var(--sr-text, #212121);
}

.sr-composition-title strong {
  min-width: 0;
  overflow: hidden;
  font-size: 12px;
  font-weight: 750;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sr-composition-title span {
  margin-left: auto;
  color: var(--sr-muted, #6b7280);
  font-size: 10px;
  white-space: nowrap;
}

.sr-composition-parts {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 8px;
}

.sr-composition-part {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  padding: 4px 6px;
  border-radius: 6px;
  background: var(--sr-subtle, #f7f7f8);
  color: var(--sr-text, #212121);
  font-size: 10px;
}

.sr-composition-part b {
  font-weight: 700;
}

.sr-composition-part em {
  color: var(--sr-muted, #6b7280);
  font-style: normal;
  font-variant-numeric: tabular-nums;
}

.sr-composition-part.is-excluded {
  opacity: 0.45;
  text-decoration: line-through;
}

.sr-settings-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  /* Les lignes réagissent à la largeur de CE conteneur (@container plus bas),
     pas à celle du viewport : la colonne centrale est comprimée par les deux
     rails latéraux — à 1210px de fenêtre elle ne fait que ~460px, largeur
     qu'aucun breakpoint viewport ne sait voir. */
  container-type: inline-size;
}

.sr-setting-row {
  display: grid;
  /* Lot 4 — 2 rangs : [case | nom+compo | curseur], puis la ligne de valeurs
     sur les colonnes 2-3 ; cf. override plus bas. */
  grid-template-columns: 26px minmax(160px, 1fr) minmax(190px, 280px);
  gap: 6px 14px;
  align-items: start;
  padding: 12px;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  background: #fff;
}

/* La grille des lignes storage vit dans la section d'override (chantier 317) :
   ici, tout ce qui concerne `.sr-setting-row` est écrasé plus bas. */

.sr-setting-info {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.sr-setting-info strong {
  font-size: 0.88rem;
}

.sr-setting-info .sr-setting-shops {
  color: #64748b;
  font-size: 0.74rem;
}

.sr-setting-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 8px;
}

.sr-setting-sources {
  overflow: hidden;
  color: var(--sr-muted, #6b7280);
  font-size: 0.7rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sr-include-toggle {
  display: flex;
  align-items: center;
  justify-content: center;
}

/* Lot 4 — les 4 valeurs sur UNE ligne, en rang 2 de la grille (sous le nom et
   le curseur). Les deux rangs BESOIN/ACHAT du Lot 3 prenaient trop de hauteur ;
   la sémantique est portée par l'infobulle. */
.sr-values {
  grid-column: 2 / -1;
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 4px 16px;
  margin-top: 2px;
  padding: 6px 10px;
  border: 1px solid var(--sr-border, #e5e7eb);
  border-radius: 8px;
  background: var(--sr-subtle, #fafafa);
}

.sr-value {
  display: flex;
  align-items: baseline;
  gap: 5px;
  min-width: 0;
}

.sr-value-buy {
  margin-left: auto;
}

.sr-value-label {
  font-size: 0.6875rem;
  color: var(--sr-muted, #6b7280);
}

.sr-value-num {
  font-size: 0.75rem;
  font-weight: 700;
  color: var(--sr-text, #212121);
  font-variant-numeric: tabular-nums;
}

/* Équivalent « Information inventaire » (« (250 Packs de 4 pc) ») en
   secondaire à côté du nombre brut — ne doit pas concurrencer la valeur. */
.sr-pack-equiv {
  color: var(--sr-muted, #6b7280);
  font-size: 0.7rem;
  font-weight: 500;
  white-space: nowrap;
}

/* La largeur du slider storage est réglée dans la section d'override
   (chantier 317) — `.sr-slider-value` y est redéfini à 38px. */

.sr-value-ok {
  color: #16a34a;
}

.sr-value-dash {
  color: var(--sr-faint, #9ca3af);
  font-weight: 400;
}

/* Lot 5 — bandeau « plusieurs évènements cumulés » du panneau Événements. */
.sr-multi-event-hint {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0 16px 12px;
  padding: 8px 10px;
  border: 1px solid var(--sr-border, #e5e7eb);
  border-left: 3px solid var(--sr-primary, #ff3131);
  border-radius: 8px;
  background: var(--sr-subtle, #fafafa);
  font-size: 0.72rem;
  line-height: 1.35;
  color: var(--sr-muted, #6b7280);
}

.sr-multi-event-btn {
  margin-left: auto;
  padding: 3px 8px;
  border: 1px solid var(--sr-border, #e5e7eb);
  border-radius: 6px;
  background: var(--sr-surface, #fff);
  font-size: 0.6875rem;
  font-weight: 600;
  color: var(--sr-text, #212121);
  cursor: pointer;
}

.sr-multi-event-btn:hover {
  border-color: var(--sr-primary, #ff3131);
  color: var(--sr-primary, #ff3131);
}

.sr-values-loading {
  font-style: italic;
  color: var(--sr-faint, #9ca3af);
  font-size: 0.72rem;
}

.sr-values-help,
.sr-deposit-help {
  color: var(--sr-faint, #9ca3af);
  cursor: help;
}

/* L'icône suit la valeur « À déposer » sur la même ligne : l'espacement vient
   du gap de .sr-deposit-main, pas d'une marge (qui se cumulerait). */
.sr-deposit-help,
.sr-values-help {
  flex: none;
}

.sr-values-help-body p {
  margin: 0 0 6px;
  font-size: 0.75rem;
  line-height: 1.4;
}

.sr-values-help-body p:last-child {
  margin-bottom: 0;
}

.sr-values-help-detail {
  color: rgba(255, 255, 255, 0.75);
}

/* Colonne étroite : « À commander » repasse dans le flux au lieu d'être poussé
   à droite, sinon il se retrouve seul sur sa ligne. */
@media (max-width: 1400px) {
  /* Lignes PDV et lignes de stockage (même gabarit de carte). */
  .sr-value-buy {
    margin-left: 0;
  }
}

.sr-breakdown {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  margin-top: 4px;
  font-size: 0.72rem;
  color: #94a3b8;
}

.sr-breakdown-loading {
  font-style: italic;
}

.sr-slider-label {
  font-size: 0.62rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: #94a3b8;
}

.sr-slider-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.sr-slider-wrap {
  flex-direction: column;
  align-items: stretch;
  gap: 4px;
}

.sr-slider {
  width: 100%;
  accent-color: #ff6e40;
}

.sr-slider-value {
  width: 44px;
  text-align: right;
  font-size: 0.8rem;
  font-weight: 750;
}

/* Valeur libre à côté d'un curseur (retour Bertrand 2026-10-07) : champ + unité. */
.sr-value-input-wrap {
  width: auto;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  white-space: nowrap;
}
.sr-value-input {
  width: 52px;
  text-align: right;
  font: inherit;
  color: inherit;
  border: 1px solid var(--fb-border, #e5e7eb);
  border-radius: 4px;
  padding: 1px 4px;
  background: transparent;
}

/* Chantier 388 : « Mixte » ne tient pas dans les 44px d'un « 100% ». */
.sr-slider-value-mixed {
  width: auto;
  min-width: 44px;
}

.sr-segmented {
  align-self: flex-start;
  gap: 4px;
  padding: 4px;
  background: #e2e8f0;
  border-radius: 8px;
}

.sr-segmented button {
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #475569;
  padding: 6px 10px;
  font-size: 0.78rem;
  font-weight: 750;
  cursor: pointer;
}

.sr-segmented button.active {
  background: #fff;
  color: #0f172a;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.12);
}

.sr-event-filter {
  min-width: 180px;
  max-width: 260px;
}

.sr-table-groups,
.sr-supplier-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 12px;
}

.sr-progress-wrap {
  border-bottom: 1px solid var(--sr-border, #e2e8f0);
  padding: 12px;
  background: var(--sr-surface, #fff);
  display: grid;
  gap: 8px;
}

.sr-progress-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 0.78rem;
  color: var(--sr-text, #334155);
}

.sr-progress-track {
  width: 100%;
  height: 8px;
  border-radius: 999px;
  background: var(--sr-border, #e2e8f0);
  overflow: hidden;
}

.sr-progress-fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, #22c55e, #16a34a);
}

.sr-table-group,
.sr-supplier-group {
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  overflow: hidden;
}

/* Diagnostic feuille de course (prévu · shop · storage · restock · achat). */
.sr-shop-diag {
  display: block;
  font-size: 0.7rem;
  color: var(--sr-faint, #94a3b8);
  font-weight: 500;
  margin-top: 3px;
  line-height: 1.35;
}
.sr-group-head,
.sr-supplier-head {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  align-items: center;
  padding: 12px 14px;
  background: #f8fafc;
  border-bottom: 1px solid #e2e8f0;
  flex-wrap: wrap;
}
.sr-supplier-title { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; min-width: 0; }
.sr-supplier-actions { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
/* Compteur boutiques + « Tout confirmer » par carte article (vue Par article).
   Colonne alignée à droite : le total de paquets du groupe occupe la 1re ligne,
   les actions la 2e (retour JLH 2026-08-19 — le total est une quantité à
   préparer, il ne doit pas se lire comme un bouton). */
.sr-group-head-end { display: flex; flex-direction: column; align-items: flex-end; gap: 6px; flex-shrink: 0; }
.sr-group-head-actions { display: flex; align-items: center; gap: 8px; }

.sr-group-head span,
.sr-supplier-head span {
  color: #64748b;
  font-size: 0.74rem;
  font-weight: 700;
}

.sr-table {
  width: 100%;
  border-collapse: collapse;
}

.sr-table th,
.sr-table td {
  padding: 10px 12px;
  border-bottom: 1px solid #edf2f7;
  text-align: left;
  vertical-align: top;
  font-size: 0.8rem;
}

.sr-table th {
  color: #64748b;
  font-size: 0.72rem;
  font-weight: 800;
  text-transform: uppercase;
  background: #fff;
}

.sr-table tr:last-child td {
  border-bottom: 0;
}

.sr-row-confirmed td {
  background: #f0fdf4;
}

.sr-confirm-btn {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-width: 94px;
  min-height: 30px;
  padding: 5px 9px;
  border: 1px solid var(--fb-border-strong, #d1d5db);
  border-radius: 7px;
  background: var(--sr-surface, #fff);
  color: var(--sr-muted, #4b5563);
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  transition: background 160ms ease, border-color 160ms ease, color 160ms ease, transform 120ms ease;
}

.sr-confirm-btn:hover {
  border-color: rgba(255, 49, 49, 0.45);
  background: var(--sr-primary-soft, #fff5f5);
  color: #ff3131;
}

.sr-confirm-btn:active {
  transform: translateY(1px);
}

.sr-confirm-btn:focus-visible {
  outline: 2px solid rgba(255, 49, 49, 0.4);
  outline-offset: 2px;
}

.sr-confirm-btn.is-confirmed {
  border-color: #86efac;
  background: #dcfce7;
  color: #166534;
}

.sr-confirm-btn.is-confirmed:hover {
  border-color: #4ade80;
  background: #bbf7d0;
  color: #14532d;
}

.sr-table td strong {
  display: block;
  color: #0f172a;
  font-size: 0.82rem;
}

.sr-table td span {
  display: block;
  color: #64748b;
  font-size: 0.72rem;
  margin-top: 2px;
}

/* Détail « utilisé dans » par menu item d'un article partagé (BUG-288-01). */
.sr-source-breakdown {
  list-style: none;
  margin: 2px 0 0;
  padding: 0;
}

.sr-source-breakdown li {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  max-width: 280px;
}

/* Rendu identique dans la table (hérite de `.sr-table td span`) et dans l'en-tête
   de groupe du mode « par article » (qui, lui, n'hérite de rien). */
.sr-source-breakdown li span {
  display: block;
  margin-top: 0;
  font-size: 0.72rem;
  font-weight: 500;
  color: var(--sr-muted, #64748b);
}

.sr-source-breakdown li span:last-child {
  flex: none;
  font-variant-numeric: tabular-nums;
}

.sr-strong {
  font-weight: 800;
  color: #0f172a;
}

/* Liste de courses : « X PdV » repliable (évite les lignes Shops très longues). */
.sr-shops-toggle {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 1px solid var(--sr-border, #e2e8f0);
  background: var(--sr-subtle, #f8fafc);
  color: var(--sr-muted, #475569);
  font-weight: 700;
  font-size: 0.8rem;
  padding: 2px 8px;
  border-radius: 999px;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 0.12s ease, border-color 0.12s ease;
}
.sr-shops-toggle:hover {
  background: #eef2f7;
  border-color: #cbd5e1;
}
.sr-shops-detail {
  margin-top: 6px;
  font-size: 0.82rem;
  color: var(--sr-muted, #475569);
  line-height: 1.45;
}

@media (max-width: 1100px) {
  .sr-body {
    grid-template-columns: 1fr;
  }

  .sr-sidebar {
    position: static;
  }
}

@media (max-width: 760px) {
  .space-restock-view {
    padding: 16px;
  }

  .sr-overview {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .sr-actions,
  .sr-actions .v-btn {
    width: 100%;
  }

  /* Les règles de grille des lignes (PDV et storage) sont dans le second
     `@media (max-width: 760px)` plus bas : elles y étaient dupliquées à
     l'identique, et c'est la copie tardive qui gagnait. */

  .sr-panel-head {
    flex-direction: column;
  }

  .sr-head-controls {
    width: 100%;
  }

  .sr-table {
    min-width: 720px;
  }

  .sr-table-group,
  .sr-supplier-group {
    overflow-x: auto;
  }
}

@media (max-width: 520px) {
  .sr-overview {
    grid-template-columns: 1fr;
  }
}

/* Harmonisation inventaire / réarmement */
.space-restock-view {
  --sr-bg: var(--fb-bg, #f6f8fb); /* fond unifié EventPredict */
  --sr-surface: var(--fb-surface, #FFFFFF);
  --sr-subtle: var(--fb-subtle, #FAFAFA);
  --sr-border: var(--fb-border, #E5E7EB);
  --sr-text: var(--fb-text, #212121);
  --sr-muted: var(--fb-muted, #6B7280);
  --sr-faint: var(--fb-faint, #9CA3AF);
  --sr-primary: #ff3131;
  --sr-primary-soft: var(--fb-primary-soft, #FFF5F5);
  --primary: #ff3131;
  --background: var(--fb-surface, #FFFFFF);
  --foreground: var(--fb-text, #212121);
  --muted: var(--fb-subtle, #FAFAFA);
  --muted-foreground: var(--fb-muted, #6B7280);
  --border: var(--fb-border, #E5E7EB);

  max-width: none;
  min-height: 100dvh;
  margin: 0;
  padding: 0;
  background: var(--sr-bg);
  color: var(--sr-text);
}

.sr-header {
  min-height: 84px;
  padding: 10px 24px;
  margin-bottom: 0;
  gap: 12px;
  background: var(--sr-surface);
  border-bottom: 1px solid rgba(0, 0, 0, 0.08);
}

.sr-back {
  width: 40px;
  height: 40px;
  border-radius: 8px;
  border-color: transparent !important;
  background: transparent !important;
}

.sr-back:hover {
  background: rgba(0, 0, 0, 0.04) !important;
}

.sr-title {
  font-size: 16px;
  line-height: 1.25;
  font-weight: 700;
  color: var(--sr-text);
}

.sr-subtitle {
  color: var(--sr-muted);
  font-size: 12px;
  line-height: 1.35;
}

.sr-actions :deep(.v-btn),
.sr-actions :deep(.v-field) {
  border-radius: 8px;
  text-transform: none;
  font-weight: 650;
  letter-spacing: 0;
}

.sr-toolbox-nav {
  gap: 5px;
  margin: 10px 24px 8px;
}

.sr-toolnav-btn {
  border-color: var(--sr-border);
  background: var(--sr-surface);
  padding: 6px 10px;
  border-radius: 8px;
  font-size: 11px;
  font-weight: 700;
  color: var(--sr-muted);
  transition: background 0.1s, color 0.1s, border-color 0.1s;
}

.sr-toolnav-btn:hover {
  background: var(--sr-subtle);
}

.sr-toolnav-btn-active {
  background: var(--sr-primary-soft);
  color: var(--sr-primary);
  border-color: rgba(255, 49, 49, 0.28);
}

.sr-overview {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 12px 24px 8px;
}

.sr-metric {
  flex: 0 1 auto;
  min-height: 38px;
  gap: 6px;
  padding: 6px 12px;
  border: 1.5px solid var(--sr-border) !important;
  border-radius: 8px;
  background: var(--sr-surface);
  box-shadow: none !important;
}

.sr-metric-value {
  font-size: 13px;
  font-weight: 800;
  color: var(--sr-text);
}

.sr-metric-label {
  color: var(--sr-muted);
  font-size: 11px;
  font-weight: 650;
  text-transform: uppercase;
  letter-spacing: 0;
}

.sr-body,
.sr-skeleton {
  display: grid;
  /* 3 colonnes : filtres | feuille | aperçu fournisseurs (pattern EventPredict). */
  grid-template-columns: 292px minmax(0, 1fr) 340px;
  gap: 18px;
  align-items: stretch;
  margin: 0 24px 24px;
  /* Remplit .sr-content : chaque colonne borne sa propre hauteur + overflow.
     La ligne unique est bornée à la hauteur du conteneur (minmax(0,1fr)) sinon
     max-height:100% des colonnes ne borne rien et le scroll interne ne marche pas. */
  grid-template-rows: minmax(0, 1fr);
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden;
}
.sr-body > *,
.sr-skeleton > * {
  min-height: 0;
  max-height: 100%;
  overflow-y: auto;
  overflow-x: hidden;
}
/* Colonne fournisseurs masquée quand vide : 2 colonnes. */
.sr-body.sr-body--no-suppliers { grid-template-columns: 292px minmax(0, 1fr); }
.sr-body.sr-body--no-aside.sr-body--no-suppliers { grid-template-columns: minmax(0, 1fr); }
/* Panneau filtres replié (cas réel du WorkspacePanelToggle) : le centre
   récupère la track de gauche au lieu de s'écraser dedans. */
.sr-body.sr-body--no-aside { grid-template-columns: minmax(0, 1fr) 340px; }

.sr-suppliers { min-width: 0; }

/* ── Popup email fournisseur : hauteur bornée + éditeur WYSIWYG léger. ── */
.sr-email-dialog { display: flex; flex-direction: column; max-height: 82vh; }
.sr-email-dialog-content { overflow-y: auto; padding-top: 12px; }
.sr-wysiwyg {
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  overflow: hidden;
}
.sr-wysiwyg-toolbar {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 4px 6px;
  background: #f8fafc;
  border-bottom: 1px solid #e2e8f0;
}
.sr-wysiwyg-toolbar button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 6px;
  color: #475569;
  cursor: pointer;
  transition: background-color 120ms ease;
}
.sr-wysiwyg-toolbar button:hover { background: #e2e8f0; }
.sr-wysiwyg-sep { width: 1px; height: 18px; background: #e2e8f0; margin: 0 4px; }
.sr-wysiwyg-editor {
  min-height: 160px;
  max-height: 42vh;
  overflow-y: auto;
  padding: 10px 12px;
  font-size: 0.85rem;
  line-height: 1.5;
  color: #0f172a;
  outline: none;
  white-space: pre-wrap;
}
.sr-wysiwyg-editor:focus { background: #fff; }
.sr-wysiwyg-editor ul { margin: 4px 0; padding-left: 20px; }

.sr-panel,
.sr-table-group,
.sr-supplier-group,
.sr-setting-row,
.sr-event-item,
.sr-past-source-card {
  border-color: var(--sr-border) !important;
  /* Aligné sur Components Library : rounded-xl (~16px) + ombre subtile. */
  border-radius: 12px;
  background: var(--sr-surface);
  box-shadow: none !important;
  transition: border-color 160ms ease, box-shadow 160ms ease;
}
.sr-panel:hover,
.sr-table-group:hover,
.sr-supplier-group:hover {
  box-shadow: 0 3px 14px rgba(15, 23, 42, 0.05) !important;
}

.sr-panel {
  overflow: clip;
  margin-bottom: 16px;
}

.sr-panel-head,
.sr-group-head,
.sr-supplier-head {
  padding: 14px 16px;
  background: var(--sr-subtle);
  border-bottom-color: var(--sr-border);
}

.sr-panel-head h2,
.sr-group-head h3,
.sr-supplier-head h3 {
  font-size: 14px;
  line-height: 1.25;
  font-weight: 700;
  color: var(--sr-text);
}

.sr-panel-head p,
.sr-group-head span,
.sr-supplier-head span,
.sr-setting-info span,
.sr-event-meta,
.sr-table td span {
  color: var(--sr-muted);
  font-size: 12px;
  line-height: 1.35;
}

.sr-inline-btn,
.sr-event-quick-actions button {
  border-color: var(--sr-border);
  background: var(--sr-surface);
  color: var(--sr-muted);
  border-radius: 8px;
  font-size: 11px;
  font-weight: 700;
}

.sr-inline-btn:hover:not(:disabled),
.sr-event-quick-actions button:hover {
  background: var(--sr-primary-soft);
  border-color: rgba(255, 49, 49, 0.28);
  color: var(--sr-primary);
}

.sr-objective-toggle,
.sr-segmented {
  gap: 4px;
  padding: 3px;
  background: var(--sr-subtle);
  border: 1px solid var(--sr-border);
  border-radius: 8px;
}

.sr-objective-toggle button,
.sr-segmented button {
  border-radius: 8px;
  color: var(--sr-muted);
  font-size: 12px;
  font-weight: 650;
}

.sr-objective-toggle button.is-active,
.sr-segmented button.active {
  background: var(--sr-surface);
  color: var(--sr-primary);
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.1);
}

.sr-date-picker {
  border-bottom-color: var(--sr-border);
  box-shadow: none !important;
}

.sr-date-picker :deep(.v-picker),
.sr-date-picker :deep(.v-picker__body) {
  background: var(--sr-surface);
}

.sr-event-item {
  padding: 10px;
  color: var(--sr-text);
}

.sr-event-name,
.sr-setting-info strong,
.sr-table td strong,
.sr-strong {
  color: var(--sr-text);
  font-size: 13px;
  font-weight: 700;
}

.sr-event-item:hover,
.sr-event-item.is-selected {
  border-color: rgba(255, 49, 49, 0.28) !important;
  background: var(--sr-primary-soft);
  color: var(--sr-primary);
}

.sr-slider {
  accent-color: var(--sr-primary);
}

.sr-table th {
  color: var(--sr-muted);
  font-size: 11px;
  background: var(--sr-surface);
  letter-spacing: 0;
}

.sr-table th,
.sr-table td,
.sr-progress-wrap {
  border-color: var(--sr-border);
}

.sr-empty {
  color: var(--sr-muted);
  padding: 28px 16px;
  font-size: 13px;
}

.sr-step-toolbar {
  gap: 12px;
  padding: 9px 12px;
  background: var(--sr-surface);
}

.sr-step-toolbar .sr-search {
  width: min(100%, 560px);
}

.sr-settings-list {
  gap: 6px;
  padding: 10px 12px 12px;
}

.sr-setting-row {
  /* Lot 4 — 2 rangs : [case | nom+compo | curseur] puis la ligne de valeurs
     étalée sur les colonnes 2-3. La 4e piste de 78px du Lot 2 n'avait aucun
     enfant : elle mangeait 78px + un gap à droite de chaque ligne. */
  /* Colonne de droite FIXE (260px) : curseurs alignés d'une ligne à l'autre,
     quel que soit le fournisseur affiché dans la colonne du nom. */
  grid-template-columns: 24px minmax(0, 1fr) 260px;
  gap: 6px 12px;
  align-items: start;
  min-height: 68px;
  padding: 9px 12px;
  border-radius: 10px;
  box-shadow: none !important;
}

.sr-setting-row:hover {
  border-color: var(--fb-border-strong, #d1d5db) !important;
  box-shadow: 0 3px 12px rgba(15, 23, 42, 0.05) !important;
}

/* ---------------------------------------------------------------------------
   Chantier 317 — lignes « Espaces de stockage » en 3 zones : identité (nom +
   chips), réglage (curseur), achat (encart). Écrit ICI, dans la section
   d'override, et non dans le bloc de base : là-bas `.sr-setting-row` est déjà
   mort (colonnes, gap, padding, radius et fond sont tous redéfinis juste
   au-dessus), donc une règle de layout ajoutée là-bas ne s'appliquerait jamais.
   Sélecteur à 2 classes → bat le `.sr-setting-row` d'override sans !important.
   --------------------------------------------------------------------------- */

.sr-storage-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}
.sr-storage-configure {
  text-transform: none;
  letter-spacing: 0;
  font-size: var(--fs-md);
  font-weight: var(--fw-medium);
}

/* Encart d'achat : la seule valeur qu'on agit sur cette ligne. Aplat, pas
   d'ombre (charte graphique). */

/* Le curseur storage porte une quantité (« 1 000 »), pas un pourcentage : la
   largeur fixe de 38px des lignes PDV le tronquerait. */

/* Ligne PDV : curseur | bouton répartition. 2 pistes, la 2e reste vide sans
   bouton : les curseurs ont la même longueur sur toutes les lignes. Le % courant
   est dans le libellé au-dessus (plus de champ de saisie). */
.sr-slider-row--pdv {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 28px;
  align-items: center;
  gap: 8px;
}
.sr-slider-row--pdv .sr-slider {
  min-width: 0;
}

.sr-include-toggle input {
  accent-color: var(--sr-primary);
}

.sr-setting-info {
  gap: 3px;
}

.sr-setting-info strong {
  font-size: 12.5px;
  line-height: 1.25;
}

.sr-setting-meta {
  gap: 3px 7px;
}

.sr-setting-sources {
  max-width: 34ch;
}

.sr-recipe-inline {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 3px;
}

.sr-recipe-label,
.sr-recipe-part {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  min-height: 20px;
  padding: 2px 6px;
  border-radius: 5px;
  font-size: 10px;
  line-height: 1.2;
}

.sr-recipe-label {
  padding-left: 0;
  color: var(--sr-muted, #6b7280);
  font-weight: 700;
}

.sr-recipe-part {
  border: 1px solid var(--sr-border, #e5e7eb);
  background: var(--sr-subtle, #f7f7f8);
  color: var(--sr-text, #374151);
  font-weight: 600;
}

.sr-recipe-part em {
  color: var(--sr-muted, #6b7280);
  font-style: normal;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}

.sr-slider-label {
  color: var(--sr-muted, #6b7280);
  font-size: 10px;
  font-weight: 650;
  letter-spacing: 0;
  text-transform: none;
}

.sr-slider-row {
  gap: 8px;
}

.sr-slider-value {
  width: 38px;
  color: var(--sr-text, #111827);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.sr-wizard-nav {
  position: sticky;
  bottom: 0;
  z-index: 4;
  padding: 10px 14px;
  background: rgba(255, 255, 255, 0.96);
  backdrop-filter: blur(8px);
}

.sr-mobile-config-sheet {
  border-radius: 16px 16px 0 0;
}
.sr-mobile-config-content {
  display: grid;
  gap: 12px;
}
.sr-mobile-sheet-block {
  display: grid;
  gap: 8px;
}
.sr-mobile-sheet-label {
  font-size: 0.74rem;
  font-weight: 800;
  color: var(--sr-muted);
  text-transform: uppercase;
  letter-spacing: 0;
}
.sr-mobile-toolbox {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.sr-mobile-tool {
  appearance: none;
  min-height: 38px;
  border: 1px solid var(--sr-border);
  border-radius: 8px;
  background: var(--sr-surface);
  color: var(--sr-muted);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 6px 8px;
  font-size: 12px;
  font-weight: 750;
}
.sr-mobile-tool-active {
  background: var(--sr-primary-soft);
  color: var(--sr-primary);
  border-color: rgba(255, 49, 49, 0.28);
}
.sr-mobile-config-panel {
  margin-bottom: 0;
}
/* BUG-283 : la bottom-sheet est TÉLÉPORTÉE hors de `.space-restock-view` — les
   tokens --sr-* n'y existent pas (fallbacks clairs ou déclarations invalides).
   La v-card suit le thème Vuetify ; on ne force que le panneau interne. */
.dark .sr-mobile-config-sheet .sr-panel {
  background: #1f2937;
  border-color: #374151 !important;
}
.dark .sr-mobile-config-sheet .sr-panel-head {
  background: #1a2332;
  border-bottom-color: #374151;
}
.dark .sr-mobile-config-sheet .sr-mobile-sheet-label {
  color: #94a3b8;
}
.dark .sr-mobile-config-sheet .sr-mobile-tool {
  background: #1f2937;
  border-color: #374151;
  color: #d1d5db;
}
.dark .sr-mobile-config-sheet .sr-mobile-tool-active {
  background: rgba(255, 49, 49, 0.16);
  color: #ff8a80;
  border-color: rgba(255, 49, 49, 0.4);
}

.sr-skeleton-side,
.sr-skeleton-panel {
  background: var(--sr-surface);
  border: 1px solid var(--sr-border);
  border-radius: 8px;
}

.sr-skeleton-side {
  display: grid;
  gap: 10px;
  padding: 14px;
}

.sr-skeleton-main {
  display: grid;
  gap: 16px;
}

.sr-skeleton-panel {
  overflow: hidden;
}

.sr-skeleton-panel-head {
  display: grid;
  gap: 8px;
  padding: 14px 16px;
  background: var(--sr-subtle);
  border-bottom: 1px solid var(--sr-border);
}

.sr-skeleton-line,
.sr-skeleton-calendar,
.sr-skeleton-event,
.sr-skeleton-row {
  display: block;
  border-radius: 999px;
  background: linear-gradient(90deg, #EEEEEE 0%, #F7F7F7 42%, #EEEEEE 78%);
  background-size: 220% 100%;
  animation: sr-shimmer 1.3s ease-in-out infinite;
}

.sr-skeleton-line {
  width: 100%;
  height: 10px;
}

.sr-skeleton-line-title {
  width: 46%;
  height: 13px;
}

.sr-skeleton-line-short {
  width: 30%;
}

.sr-skeleton-calendar {
  height: 210px;
  border-radius: 8px;
}

.sr-skeleton-event,
.sr-skeleton-row {
  height: 44px;
  border-radius: 8px;
}

.sr-skeleton-row {
  margin: 12px 16px;
}

@keyframes sr-shimmer {
  0% { background-position: 120% 0; }
  100% { background-position: -120% 0; }
}

@media (max-width: 1100px) {
  .sr-body,
  .sr-skeleton {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 760px) {
  .space-restock-view {
    padding: 0;
  }

  .sr-header {
    min-height: auto;
    padding: 12px 16px;
    align-items: flex-start;
  }

  .sr-mobile-config-btn {
    display: inline-flex;
  }

  /* ☰ nav outils + full-bleed du bandeau : cf. bloc @media 760 autoritaire en fin de feuille. */

  .sr-toolbox-nav,
  .sr-sidebar {
    display: none;
  }

  .sr-toolbox-nav,
  .sr-overview,
  .sr-body,
  .sr-skeleton {
    margin-left: 16px;
    margin-right: 16px;
  }

  .sr-actions {
    display: grid;
    grid-template-columns: 1fr;
    width: 100%;
  }

  .sr-actions :deep(.v-btn),
  .sr-head-controls,
  .sr-step-toolbar,
  .sr-step-toolbar-actions,
  .sr-search,
  .sr-inline-actions {
    width: 100%;
  }

  .sr-step-toolbar,
  .sr-step-toolbar-actions {
    align-items: stretch;
    flex-direction: column;
  }

  .sr-step-toolbar-label {
    display: none;
  }

  .sr-compositions {
    margin: 12px 12px 2px;
  }

  .sr-compositions-grid {
    grid-template-columns: 1fr;
  }

  .sr-metric {
    flex: 1 1 calc(50% - 8px);
    justify-content: center;
  }

  .sr-setting-row {
    grid-template-columns: 24px minmax(0, 1fr);
    align-items: start;
  }

  .sr-setting-info,
  .sr-slider-wrap,
  .sr-values {
    grid-column: 2;
  }

  /* Variante storage (sans colonne checkbox) : une seule colonne pleine largeur,
     les 3 zones du chantier 317 empilées. */

  .sr-panel-head-actions {
    align-items: stretch;
  }

  .sr-segmented,
  .sr-inline-actions {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .sr-inline-btn-select {
    grid-column: 1 / -1;
    margin-left: 0;
  }

  .sr-segmented button,
  .sr-inline-btn {
    min-height: 36px;
  }

  .sr-table-group,
  .sr-supplier-group {
    overflow: hidden;
  }

  .sr-table,
  .sr-table tbody,
  .sr-table tr,
  .sr-table td {
    display: block;
    width: 100%;
  }

  .sr-table {
    min-width: 0;
  }

  .sr-table thead {
    display: none;
  }

  .sr-table tr {
    padding: 10px 12px;
    border-bottom: 1px solid var(--sr-border);
  }

  .sr-table tr:last-child {
    border-bottom: 0;
  }

  .sr-table td {
    display: grid;
    grid-template-columns: 92px minmax(0, 1fr);
    gap: 10px;
    align-items: start;
    padding: 5px 0;
    border-bottom: 0;
    font-size: 12px;
  }

  .sr-table td::before {
    content: attr(data-label);
    color: var(--sr-faint);
    font-size: 11px;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0;
  }

  .sr-table td strong,
  .sr-strong {
    overflow-wrap: anywhere;
  }

  .sr-row-confirmed td {
    background: transparent;
  }

  .sr-row-confirmed {
    background: var(--fb-success-soft, #f0fdf4);
  }
}

/* ---------------------------------------------------------------------------
   Container queries (retour JLH 13/08) — les lignes de l'étape 1 réagissent à
   la largeur de LEUR COLONNE (`.sr-settings-list` / `.sr-storage-group`,
   `container-type: inline-size`), pas à celle de la fenêtre : les deux rails
   latéraux compriment la colonne centrale à ~460px dès 1210px de viewport, où
   aucun @media ne s'applique. Placés APRÈS les @media pour gagner à
   spécificité égale ; sur un navigateur sans support, ces blocs sont ignorés
   et les @media 760px ci-dessus restent le repli.
   --------------------------------------------------------------------------- */

/* Storage, conteneur intermédiaire : l'encart d'achat passe en rang 2 aligné
   à droite (reprend l'ancien @media 1400px, en juste). */

/* Storage, conteneur étroit : les 3 zones s'empilent. */

/* PDV, conteneur étroit : la grille [case | nom | curseur] exige ~528px au
   minimum (24 + 260 + 220 + gaps) — en dessous, la valeur du curseur sortait
   de la carte. Empilement identique au @media 760px. */
@container (max-width: 619px) {
  .sr-setting-row:not(.sr-storage-row) {
    grid-template-columns: 24px minmax(0, 1fr);
    align-items: start;
  }

  .sr-setting-row:not(.sr-storage-row) .sr-setting-info,
  .sr-setting-row:not(.sr-storage-row) .sr-slider-wrap,
  .sr-setting-row:not(.sr-storage-row) .sr-values {
    grid-column: 2;
  }
}

@media (max-width: 520px) {
  .sr-metric {
    flex-basis: 100%;
  }

  .sr-mobile-toolbox,
  .sr-segmented,
  .sr-inline-actions {
    grid-template-columns: 1fr;
  }
}

/* Final F&B visual contract. */
.sr-header {
  border-bottom-color: var(--sr-border);
  box-shadow: 0 1px 0 var(--sr-border);
}
.sr-title {
  color: var(--sr-text);
  font-size: 1rem;
  font-weight: 750;
  letter-spacing: -0.01em;
}
.sr-subtitle {
  color: var(--sr-muted);
}
.sr-actions :deep(.v-btn),
.sr-back,
.sr-toolnav-btn,
.sr-inline-btn,
.sr-confirm-btn,
.sr-shops-toggle,
.sr-segmented button,
.sr-objective-toggle button {
  border-radius: var(--fb-radius-control, 8px) !important;
}
.sr-actions :deep(.v-btn) {
  min-height: 36px;
  font-weight: 650;
  letter-spacing: 0;
  text-transform: none;
}
.sr-actions :deep(.v-btn:focus-visible),
.sr-back:focus-visible,
.sr-toolnav-btn:focus-visible,
.sr-inline-btn:focus-visible,
.sr-confirm-btn:focus-visible,
.sr-shops-toggle:focus-visible,
.sr-segmented button:focus-visible,
.sr-objective-toggle button:focus-visible {
  outline: 3px solid rgba(255, 49, 49, 0.18);
  outline-offset: 2px;
}
.sr-panel,
.sr-table-group,
.sr-supplier-group,
.sr-skeleton-side,
.sr-skeleton-panel {
  border-color: var(--sr-border) !important;
  border-radius: var(--fb-radius-panel, 12px) !important;
  background: var(--sr-surface) !important;
  box-shadow: var(--fb-shadow-card) !important;
}
.sr-panel:hover,
.sr-table-group:hover,
.sr-supplier-group:hover {
  box-shadow: var(--fb-shadow-hover) !important;
}
.sr-panel-head,
.sr-group-head,
.sr-supplier-head,
.sr-step-toolbar {
  border-color: var(--sr-border);
  background: var(--sr-subtle);
}
.sr-panel h2,
.sr-group-head h3,
.sr-supplier-title,
.sr-setting-info strong {
  color: var(--sr-text);
}
.sr-inline-btn {
  border-color: var(--sr-border);
  background: var(--sr-surface);
  color: var(--sr-text);
  font-weight: 650;
}
.sr-inline-btn:hover {
  border-color: rgba(255, 49, 49, 0.3);
  background: var(--sr-primary-soft);
  color: var(--sr-primary);
}
/* fiche 314-01 — déclinaison contrat : onglet actif + libellés storage/supplier.
   Après les règles .sr-inline-btn du contrat (même spécificité, l'ordre tranche). */
.sr-stock-tab-active,
.sr-stock-tab-active:hover {
  border-color: var(--sr-primary);
  background: var(--sr-primary);
  color: #fff;
}
/* Étape 1 : onglets en pastille (actif rempli couleur primaire, inactif bordé). */
.sr-stock-tab {
  display: inline-flex;
  align-items: center;
  padding: 5px 14px;
  border-radius: 999px;
  font-size: var(--fs-base);
  font-weight: var(--fw-semibold);
}
.sr-slider-label .sr-slider-pct {
  font-size: inherit;
  font-weight: var(--fw-semibold);
  color: var(--sr-text, #111827);
}
.sr-value-buffer .sr-value-label {
  color: var(--sr-text, #111827);
  font-weight: var(--fw-medium);
}
.sr-storage-group-title {
  color: var(--sr-text);
}
.sr-setting-supplier,
.sr-supplier-edit-btn {
  color: var(--sr-muted);
}
.sr-supplier-edit-btn:hover {
  color: var(--sr-primary);
}
.sr-table {
  color: var(--sr-text);
  font-variant-numeric: tabular-nums;
}
.sr-table th {
  padding: 9px 10px;
  border-bottom-color: var(--sr-border);
  background: var(--sr-subtle);
  color: var(--sr-muted);
  font-size: 0.6875rem;
  font-weight: 750;
  letter-spacing: 0.045em;
  text-transform: uppercase;
}
.sr-table td {
  padding: 9px 10px;
  border-bottom-color: var(--sr-border);
  background: var(--sr-surface);
  color: var(--sr-text);
  font-size: 0.8125rem;
}
.sr-table tbody tr:hover td {
  background: var(--sr-primary-soft);
}
.sr-row-confirmed td {
  background: var(--fb-success-soft, #F0FDF4);
}
.sr-progress-fill {
  background: var(--fb-success, #16A34A);
}

.v-theme--dataFridayDark .space-restock-view .sr-header,
.v-theme--dataFridayDark .space-restock-view .sr-panel,
.v-theme--dataFridayDark .space-restock-view .sr-table td {
  background: var(--sr-surface);
  color: var(--sr-text);
}

/* Bandeau de section : même contrat visuel que Event Predict / Space Menus. */
.sr-header,
.v-theme--dataFridayDark .space-restock-view .sr-header {
  min-height: 82px;
  margin: 18px 24px;
  padding: 16px 18px;
  border: 0;
  border-radius: var(--fb-radius-card, 16px);
  background: #ff3131;
  color: #fff;
  box-shadow: 0 4px 20px rgba(255, 49, 49, 0.3);
}

.sr-title {
  color: #fff;
  font-size: 1.25rem;
  font-weight: 800;
}

.sr-subtitle {
  color: rgba(255, 255, 255, 0.84);
}

.sr-back,
.sr-actions :deep(.v-btn) {
  border: 1.5px solid rgba(255, 255, 255, 0.62) !important;
  background: rgba(255, 255, 255, 0.1) !important;
  color: #fff !important;
}
/* Boutons harmonisés Market Price List : pilules blanches, une ligne, contenues. */
.sr-actions :deep(.v-btn) {
  border-radius: 100px !important;
  min-height: 34px;
  height: 34px;
  text-transform: none;
  white-space: nowrap;
  font-size: 12.5px;
  padding: 0 16px;
}

.sr-back:hover,
.sr-actions :deep(.v-btn:hover) {
  border-color: #fff !important;
  background: #fff !important;
  color: var(--sr-primary) !important;
}

.sr-generate-hint {
  width: auto;
  margin: 0;
  padding: 5px 10px;
  border: 1px solid rgba(255, 255, 255, 0.28);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
}

@media (max-width: 760px) {
  .sr-header {
    margin: 14px 16px;
    padding: 14px 16px;
    border-radius: 14px;
  }

  .sr-title {
    font-size: 1rem;
  }
}

/* ── Header : bandeau rouge en carte arrondie, 1er enfant de la colonne
   centre (gutters fournis par .sr-body) ── */
.sr-header {
  display: block !important;
  min-height: 0 !important;
  padding: 0 !important;
  margin: 0 0 16px !important;
  background: #ff3131 !important;
  border: none !important;
  border-radius: 18px !important;
  box-shadow: 0 8px 24px rgba(255, 49, 49, .28) !important;
  flex-shrink: 0;
  /* Épinglé au scroll sous le header blanc (miroir Logistique .lg-header). */
  position: sticky;
  top: 0;
  z-index: 20;
}
.sr-header__inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 22px;
  flex-wrap: wrap;
}
.sr-header__left { display: flex; align-items: center; gap: 12px; min-width: 0; }
.sr-header__icon {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: rgba(255, 255, 255, .2);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.sr-header__icon :deep(.v-icon) { color: #fff; }
/* Icône-bouton : bascule le panneau latéral (filtres). */
.sr-header__toggle {
  width: 44px;
  height: 44px;
  border: 0;
  border-radius: 12px;
  background: rgba(255, 255, 255, .2);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  cursor: pointer;
  color: #fff;
  transition: background .15s ease, transform .15s ease;
}
.sr-header__toggle:hover { background: rgba(255, 255, 255, .32); }
.sr-header__toggle:active { transform: scale(.94); }
.sr-header__toggle:focus-visible { outline: 2px solid rgba(255, 255, 255, .85); outline-offset: 2px; }
/* ☰ Nav outils + ⋮ actions — mobile uniquement (pastille blanche translucide, cf.
   Logistique/Analyse). Affichés < 760px via @media plus bas. Le ☰ remplace le toggle
   filtres (aside masquée) ; le ⋮ regroupe les actions du bandeau (Paramètres, saves…). */
.sr-mobile-tools-trigger,
.sr-mobile-more-trigger {
  display: none;
  width: 40px;
  height: 40px;
  border: 0;
  border-radius: 12px;
  background: rgba(255, 255, 255, .2);
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  cursor: pointer;
  color: #fff;
  transition: background .15s ease, transform .15s ease;
}
.sr-mobile-tools-trigger:hover,
.sr-mobile-more-trigger:hover { background: rgba(255, 255, 255, .32); }
.sr-mobile-tools-trigger:active,
.sr-mobile-more-trigger:active { transform: scale(.94); }
.sr-mobile-tools-trigger:focus-visible,
.sr-mobile-more-trigger:focus-visible { outline: 2px solid rgba(255, 255, 255, .85); outline-offset: 2px; }
/* Sélecteur d'espace dans le bandeau : texte en blanc sur le rouge. */
.sr-header__switcher { flex-shrink: 0; }
.sr-header__switcher :deep(.wsh-space-trigger) { color: #fff; }
.sr-header__switcher :deep(.wsh-space-trigger:hover) { background-color: rgba(255, 255, 255, .16); }
.sr-header__switcher :deep(.wsh-space-name) { color: #fff; }
.sr-header__switcher :deep(.wsh-space-chevron) { color: rgba(255, 255, 255, .85); }
.sr-header__text { min-width: 0; }
.sr-header__title-row { display: flex; align-items: center; gap: 8px; }
.sr-header__new-btn {
  display: inline-flex; align-items: center; justify-content: center; flex: none;
  width: 28px; height: 28px; padding: 0; border: 0; border-radius: 50%;
  background: rgba(255, 255, 255, 0.18); color: #fff; cursor: pointer;
}
.sr-header__new-btn:hover { background: rgba(255, 255, 255, 0.3); }
.sr-header__new-btn:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.sr-header__title { margin: 0; font-size: 20px; font-weight: 800; color: #fff; line-height: 1.2; }
.sr-header__subtitle { margin: 3px 0 0; font-size: 12.5px; color: rgba(255, 255, 255, .78); }
/* Sélecteur « Inventaire source » — select natif fondu dans le bandeau rouge
   (pas d'overlay Vuetify sous le sticky). */
.sr-source-inventory { display: inline-flex; align-items: center; gap: 4px; }
/* Icône compacte : cachée en desktop (le libellé texte suffit), montrée en mobile. */
.sr-source-inventory__icon { display: none; color: rgba(255, 255, 255, .85); }
.sr-source-inventory-select {
  max-width: 260px;
  padding: 1px 4px;
  border: 1px solid rgba(255, 255, 255, .35);
  border-radius: 6px;
  background: rgba(255, 255, 255, .12);
  color: #fff;
  font-size: 12px;
  cursor: pointer;
}
.sr-source-inventory-select option { color: #111827; }
.sr-header__right { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
/* Groupe des actions inline (desktop). Masqué en mobile (regroupé dans le ⋮). */
.sr-actions-inline { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }

/* Retour (blanc sur rouge) */
.sr-back { background: transparent !important; border: none !important; }
.sr-back :deep(.v-icon) { color: #fff !important; }
.sr-back:hover { background: rgba(255, 255, 255, .15) !important; }

/* Bouton Settings (mobile) : outline blanc */
.sr-hbtn { color: #fff !important; text-transform: none; font-weight: 600; border-radius: 100px !important; }
.sr-hbtn :deep(.v-icon) { color: #fff !important; }
.sr-hbtn:hover { background: rgba(255, 255, 255, .15) !important; }

/* CTA Shopping List : pilule blanche / texte rouge */
.sr-cta-btn { background: #fff !important; color: #ff3131 !important; text-transform: none; font-weight: 700; border-radius: 100px !important; }
.sr-cta-btn :deep(.v-icon) { color: #ff3131 !important; }
.sr-cta-btn:hover { background: rgba(255, 255, 255, .9) !important; }

/* Hint (blanc translucide sur rouge) */
.sr-generate-hint {
  padding: 0 24px 10px !important;
  margin: 0 !important;
  color: rgba(255, 255, 255, .92) !important;
}
.sr-generate-hint :deep(.v-icon) { color: rgba(255, 255, 255, .92) !important; }

/* ── Layout identique à MarketPriceListView (#market-price-page) ──
   Conteneur racine = zone scrollable interne ; header sticky top:0 dedans ;
   contenu recentré (max-width). ── */
.space-restock-view {
  /* Hauteur bornée (viewport − header app-bar 64px) : plus de scroll page,
     chaque colonne de .sr-body scrolle indépendamment (modèle EventPredict). */
  height: calc(100vh - 64px) !important;
  min-height: 0 !important;
  max-width: none !important;
  margin: 0 !important;
  padding: 0 !important;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.sr-content {
  flex: 1 1 auto;
  min-height: 0;
  width: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  /* Top 18px = parité marge header→bandeau EventPredict. */
  padding: 18px 28px;
}
@media (max-width: 700px) {
  .sr-content { padding: 16px; }
}
/* Mobile/tablette : scroll rendu à la PAGE (colonnes empilées). Placé en FIN de
   feuille pour l'emporter sur les règles bornées .space-restock-view/.sr-body. */
@media (max-width: 1100px) {
  .space-restock-view {
    height: auto !important;
    overflow: visible;
  }
  .sr-content {
    overflow: visible;
    display: block;
  }
  .sr-body,
  .sr-skeleton {
    overflow: visible;
    min-height: 0;
    flex: none;
    /* Colonnes empilées : pas de borne de ligne (scroll rendu à la page). */
    grid-template-rows: none;
  }
  .sr-body > *,
  .sr-skeleton > * {
    max-height: none;
    overflow: visible;
  }
}

/* ===================== DARK MODE — étape « Stock » =====================
   Surfaces, bordures et textes passent par les `--sr-*` (adossées au contrat
   `--fb-*` de style.css) et basculent seules. Ne restent ici que les valeurs
   sans variable : le voile blanc translucide de la barre de navigation du
   wizard, et les teintes ambre/orange calibrées pour du texte sur fond clair.
   Le bandeau rouge #ff3131 est identique dans les deux thèmes. */
.v-theme--dataFridayDark .space-restock-view .sr-wizard-nav {
  background: rgba(31, 41, 55, 0.96);
}
.v-theme--dataFridayDark .space-restock-view .sr-generate-hint,
.v-theme--dataFridayDark .space-restock-view .sr-sidebar-generate-hint,
.v-theme--dataFridayDark .space-restock-view .sr-wizard-nav-hint {
  color: #fcd34d;
}
/* BUG-296-01 puis Lot 3 — ventilation étape 1 : valeurs lisibles sur fond
   sombre, verts/rouges éclaircis (parité méthode BUG-197). Les libellés et
   fonds des rangs suivent les tokens --sr-* (redéfinis en dark via --fb-*) ;
   seules les couleurs codées en dur sont reprises ici. */
.v-theme--dataFridayDark .space-restock-view .sr-value-num {
  color: #cbd5e1;
}
.v-theme--dataFridayDark .space-restock-view .sr-pack-equiv {
  color: #94a3b8;
}
.v-theme--dataFridayDark .space-restock-view .sr-value-ok {
  color: #86efac;
}
/* Chantier 317 — les 3 zones des lignes storage. Le nom et les valeurs codent
   leur couleur en dur côté clair, comme le reste du fichier. */

/* Les badges d'alerte n'avaient aucune règle sombre : fond pastel clair et
   texte foncé restaient tels quels sur fond nuit. */
.v-theme--dataFridayDark .space-restock-view .sr-storage-alert--max {
  background: rgba(249, 115, 22, 0.16);
  color: #fdba74;
}
.v-theme--dataFridayDark .space-restock-view .sr-collapse-icon {
  color: #94a3b8;
}

/* ===================== DARK MODE — étapes « Réarmement » et « Courses » ==
   Les surfaces/bordures/textes des tableaux, groupes fournisseurs et boutons
   passent déjà par les `--sr-*` ci-dessus. Ne restent ici que les valeurs sans
   variable : les hovers gris ardoise du toggle « X PdV » et les teintes vertes
   « confirmé » (vert 100/700), calibrées pour fond clair → version claire de la
   même famille (parité méthode BUG-197). */
.v-theme--dataFridayDark .space-restock-view .sr-shops-toggle:hover {
  background: var(--fb-border, #374151);
  border-color: var(--fb-border-strong, #4b5563);
}
.v-theme--dataFridayDark .space-restock-view .sr-confirm-btn.is-confirmed {
  border-color: rgba(134, 239, 172, 0.4);
  background: var(--fb-success-soft, rgba(22, 163, 74, 0.14));
  color: #86efac;
}
.v-theme--dataFridayDark .space-restock-view .sr-confirm-btn.is-confirmed:hover {
  border-color: rgba(74, 222, 128, 0.55);
  background: rgba(22, 163, 74, 0.24);
  color: #bbf7d0;
}

/* Popup email fournisseur : contenu téléporté hors de `.space-restock-view`
   (v-dialog) → les `var(--sr-*)` y retombent sur leurs littéraux clairs.
   La v-card est thémée par Vuetify ; on ne rebascule ici que l'éditeur
   WYSIWYG maison, via `html.dark` (resynchronisée à chaque changement de
   thème, cf. DashboardView). Valeurs alignées sur la palette sombre `--fb-*`. */
.dark .sr-wysiwyg {
  border-color: #374151;
}
.dark .sr-wysiwyg-toolbar {
  background: #172033;
  border-bottom-color: #374151;
}
.dark .sr-wysiwyg-toolbar button {
  color: #d1d5db;
}
.dark .sr-wysiwyg-toolbar button:hover {
  background: #374151;
}
.dark .sr-wysiwyg-sep {
  background: #374151;
}
.dark .sr-wysiwyg-editor {
  color: #f9fafb;
}
.dark .sr-wysiwyg-editor:focus {
  background: transparent;
}

/* --- Plans de réappro (RestockPlan, ADR-0005) --- */
.sr-plan-banner {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  margin: 8px 0 0;
  border: 1px solid var(--fb-primary, #2563eb);
  border-radius: 8px;
  background: var(--fb-primary-soft, rgba(37, 99, 235, 0.08));
  color: var(--fb-text, #111827);
  font-size: 0.8125rem;
}
.sr-plan-banner__icon {
  color: var(--fb-primary, #2563eb);
  flex-shrink: 0;
}
.sr-plan-banner__text {
  flex: 1;
  min-width: 0;
}
.sr-plan-banner__dirty {
  color: var(--fb-warning, #d97706);
}
.sr-plan-banner--editing {
  border-style: dashed;
}
.sr-plan-banner__btn {
  flex-shrink: 0;
}
.sr-deposit-edit {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.sr-deposit-field {
  max-width: 110px;
}
/* Ligne 1 : quantité, unité de colis et infobulle alignées sur la même
   ligne de base — l'icône ne doit jamais passer sous le conditionnement. */
.sr-deposit-main {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
}
/* Ligne 2 : conditionnement détaillé + rappel en unités de recette. */
.sr-deposit-sub {
  display: block;
  font-size: 11px;
  font-weight: 500;
  color: var(--sr-muted, #64748b);
}
.sr-deposit-edited {
  color: var(--fb-warning, #d97706);
}
.sr-plan-dialog-title {
  font-size: 1rem;
}
.sr-plan-guard-actions {
  flex-wrap: wrap;
  gap: 4px;
}

/* ── Responsive mobile — placé en FIN de feuille pour l'emporter en ordre-source
   sur les bases (.sr-mobile-tools-trigger:display:none @8754, .sr-header @8680).
   À l'image d'Analyse/Inventaire/Logistique : ☰ nav outils + bandeau rouge
   full-bleed épinglé sous le header principal. ── */
@media (max-width: 760px) {
  /* ☰ nav outils visible ; toggle filtres desktop masqué (aside filtres cachée). */
  .sr-mobile-tools-trigger { display: flex !important; }
  .sr-panel-toggle--desktop { display: none !important; }

  /* Actions du bandeau regroupées dans le ⋮ : boutons inline masqués, ⋮ affiché. */
  .sr-actions-inline { display: none !important; }
  .sr-mobile-more-trigger { display: flex !important; }

  /* Sous-titre compacté : nom d'espace (déjà dans l'app-bar) et libellé verbeux
     « Inventaire source : » masqués ; une icône 🕐 + le select compact suffisent. */
  .sr-subtitle-space { display: none; }
  .sr-source-inventory__label { display: none; }
  .sr-source-inventory__icon { display: inline-flex; }
  .sr-source-inventory-select { max-width: 58vw; }

  /* ── Anti-débordement horizontal (écrans très étroits) ──
     1) La grille passe à 1 colonne rétrécissable : sans min-width:0 un enfant à
        contenu large (bouton, tabs) élargit la piste et pousse toute la page.
     2) On annule la marge latérale de .sr-body : il ne reste qu'UNE gouttière
        (.sr-content padding 16px), donc le bandeau bleede avec un simple -16px —
        plus de breakout 100vw (qui débordait de la largeur de la scrollbar).
     3) overflow-x: clip sur la racine coupe tout résidu SANS casser le sticky
        (clip n'établit pas de conteneur de scroll, contrairement à hidden). */
  .space-restock-view { overflow-x: clip; }
  .sr-body { margin-left: 0 !important; margin-right: 0 !important; }
  .sr-body > * { min-width: 0 !important; }

  /* ⋮ épinglé en haut à droite du bandeau (hors flux) : il ne passe plus sous le ☰.
     padding-right réserve la place pour qu'aucun texte ne passe dessous. */
  .sr-header__inner { position: relative; padding-right: 62px; }
  .sr-header__right { position: absolute; top: 12px; right: 14px; margin: 0; }
  .sr-header__left { min-width: 0; }
  .sr-header__text { min-width: 0; }

  .sr-content { padding: 16px !important; }

  /* Bandeau collé aux bords + épinglé sous le header principal. Une seule gouttière
     restante (.sr-body margin remis à 0) → -16px suffit. */
  .sr-header {
    margin: -16px -16px 16px !important;
    border-radius: 0 !important;
    box-shadow: none !important;
  }
}
</style>

<!-- Étape 1 de Commande : passe de design dédiée, classes préfixées .sr-step1. -->
<style scoped src="./restockStep1.css"></style>
<style scoped src="./restockChrome.css"></style>
<style scoped src="./restockStep2.css"></style>
