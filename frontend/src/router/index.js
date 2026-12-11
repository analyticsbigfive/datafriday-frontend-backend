import { createRouter, createWebHistory, START_LOCATION } from 'vue-router'
import { isChunkLoadError, reloadOnceForChunkError, clearChunkReloadFlag } from '@/utils/chunkReload'
import store from '@/store'
import { requireOrganization, guestOnly, spaceEntryGuard, spacesListEntryGuard, onboardingGuard, requireSuperAdmin, requireOwner, guestPinLoginOnly, requireGuestPinSession } from './guards'

// Views — PERF: imports LAZY (`() => import(...)`) au lieu de statiques. En
// statique, ces ~31 vues étaient inlinées dans le chunk eager `app.js` (953KB),
// téléchargé+parsé au premier paint de CHAQUE route (login inclus) avant même
// d'atteindre l'écran demandé. En lazy, chacune part dans son propre chunk chargé
// à la navigation. Vue Router accepte une fonction renvoyant une promesse comme
// `component`, donc les définitions de routes (`component: XView`) sont inchangées.
const LoginView = () => import('../views/LoginView.vue')
const SignUpView = () => import('../views/SignUpView.vue')
const ForgotPasswordView = () => import('../views/ForgotPasswordView.vue')
const ResetPasswordView = () => import('../views/ResetPasswordView.vue')
const VerifyEmailView = () => import('../views/VerifyEmailView.vue')
const OnboardingView = () => import('../views/OnboardingView.vue')
const DashboardView = () => import('../views/DashboardView.vue')
const SpaceListView = () => import('../components/spaces/views/SpaceListView.vue')

// Routes Events Views
const EventsListView = () => import('../components/events/views/EventsListView.vue')
const EventsTypeListView = () => import('../components/events/views/EventsTypeListView.vue')
const EventsCategorieListView = () => import('../components/events/views/EventsCategorieListView.vue')
const EventsSubcategorieListView = () => import('../components/events/views/EventsSubcategorieListView.vue')

// Route HR View (Edit HR : bibliothèques Suppliers / Staff Positions)
const HrSuppliersView = () => import('../components/hr/views/HrSuppliersView.vue')
const HrPositionsView = () => import('../components/hr/views/HrPositionsView.vue')
const HrSettingsView = () => import('../components/hr/views/HrSettingsView.vue')

// Routes Menu FB Views — lazy comme le reste (en statique, ces 18 vues admin
// étaient inlinées dans app.js et payées au premier paint de toutes les routes).
const SuppliersListView = () => import('../components/menu-fb/views/suppliers/views/SuppliersListView.vue')
const StorageListView = () => import('../components/menu-fb/views/storage/views/StorageListView.vue')
const KitchensListView = () => import('../components/menu-fb/views/kitchens/views/KitchensListView.vue')
const MarketPriceListView = () => import('@/components/menu-fb/views/market-prices/views/MarketPriceListView.vue')
const componentListView = () => import('@/components/menu-fb/views/component-library/views/componentListView.vue')
const ComponentCreateView = () => import('@/components/menu-fb/views/component-library/views/ComponentCreateView.vue')
const SpaceMenuView = () => import('@/components/menu-fb/views/space-menus/views/SpaceMenuView.vue')
const ShopDetailView = () => import('@/components/menu-fb/views/space-menus/views/ShopDetailView.vue')
const MenuItemView = () => import('@/components/menu-fb/views/menu-items/views/MenuItemView.vue')
const MenuItemCreateView = () => import('@/components/menu-fb/views/menu-items/views/MenuItemCreateView.vue')
const ProductCategoryList = () => import('@/components/products/views/ProductCategoryList.vue')
const ProductTypeList = () => import('@/components/products/views/ProductTypeList.vue')
const MarketPriceCategoryList = () => import('@/components/market-prices/views/MarketPriceCategoryList.vue')
const MarketPriceTypeList = () => import('@/components/market-prices/views/MarketPriceTypeList.vue')
const ComponentTypeList = () => import('@/components/menu-fb/views/component-library/views/ComponentTypeList.vue')
const ComponentCategoryList = () => import('@/components/menu-fb/views/component-library/views/ComponentCategoryList.vue')
const BrandNameListView = () => import('@/components/brand-name/views/BrandNameListView.vue')
const DisplayNameListView = () => import('@/components/display-name/views/DisplayNameListView.vue')
const IndustrialListView = () => import('@/components/industrial/views/IndustrialListView.vue')
const PackingTypeListView = () => import('@/components/packing-type/views/PackingTypeListView.vue')
const PromotionTypeListView = () => import('@/components/promotion-type/views/PromotionTypeListView.vue')
const PaymentMethodListView = () => import('@/components/payment-method/views/PaymentMethodListView.vue')
const StorageTypeListView = () => import('@/components/storage-type/views/StorageTypeListView.vue')
const SeasonsListView = () => import('@/components/seasons/views/SeasonsListView.vue')
const DepartmentListView = () => import('@/components/departments/views/DepartmentListView.vue')
const PermissionListView = () => import('@/components/permission/views/PermissionListView.vue')
const RoleListView = () => import('@/components/role/views/RoleListView.vue')
const UserListView = () => import('@/components/user/views/UserListView.vue')
const UserCreateView = () => import('@/components/user/views/UserCreateView.vue')
const ProfileView = () => import('@/components/user/views/ProfileView.vue')

const routes = [
  // Public routes (guest only)
  {
    path: '/login',
    name: 'login',
    component: LoginView,
    beforeEnter: guestOnly,
    meta: { title: 'Connexion' }
  },
  {
    // Accès invité PIN (managers de PDV sans compte) — UN SEUL lien par PDV (slug
    // stable, indépendant de l'événement ET de la phase) : le même QR sert avant ET
    // après l'événement, la fenêtre actuellement ouverte (pré ou post) détermine la
    // phase côté serveur — le manager n'a jamais besoin de savoir laquelle.
    // Slug optionnel : sans lui (lien perdu, stockage indisponible), page d'attente
    // générique qui propose de rescanner le QR code du PDV.
    path: '/login/pin/:slug?',
    name: 'login-pin',
    component: () => import('@/views/PinLoginView.vue'),
    beforeEnter: guestPinLoginOnly,
    meta: { title: 'Accès inventaire', noindex: true }
  },
  {
    // Écrans de travail invité (post-PIN) — HORS de l'arbre `dashboard` (celui-ci
    // exige une session Supabase via requireOrganization, incompatible avec une
    // session PIN). Pas de spaceId/elementId dans l'URL : tout vient de la session
    // invité (store guestPin), elle-même dérivée du JWT invité. Réutilise le MÊME
    // composant que l'écran staff (SpaceInventoryView), en mode invité
    // (meta.guestMode) — cf. composables/useGuestInventorySession.js.
    // URL visible par le responsable PDV : "pdv", pas "guest" (2026-09-08, retour
    // manager — "guest" prêtait à confusion avec le garde `guestOnly` existant,
    // sans rapport). Nom de route interne INCHANGÉ (guest-pre-inventory) : c'est
    // le périmètre de renommage choisi (URL + libellés visibles uniquement).
    path: '/pdv/pre-inventory',
    name: 'guest-pre-inventory',
    component: () => import('@/components/space-workspace/inventory/views/SpaceInventoryView.vue'),
    beforeEnter: requireGuestPinSession,
    meta: { title: 'Pre-event Inventory', inventoryMode: 'pre', guestMode: true, noindex: true }
  },
  {
    path: '/pdv/inventory',
    name: 'guest-inventory',
    component: () => import('@/components/space-workspace/inventory/views/SpaceInventoryView.vue'),
    beforeEnter: requireGuestPinSession,
    meta: { title: 'Post-event Inventory', inventoryMode: 'post', guestMode: true, noindex: true }
  },
  {
    // Feuille de ventilation des logisticiens (QR code Logistique + PIN, chantier
    // logistic_ventilation partie 3) : session invité de phase `ventilation`.
    path: '/pdv/ventilation',
    name: 'guest-ventilation',
    component: () => import('@/views/GuestVentilationView.vue'),
    beforeEnter: requireGuestPinSession,
    meta: { title: 'Ventilation', guestMode: true, noindex: true }
  },
  {
    // Caisse POS du vendeur (QR du PdV + PIN du PdV + nom du vendeur), session invité de phase
    // `pos` : écran plein écran, tout le périmètre (PdV, évènement) vient du jeton.
    path: '/pdv/pos',
    name: 'guest-pos',
    component: () => import('@/components/guest-pos/views/GuestPosView.vue'),
    beforeEnter: requireGuestPinSession,
    meta: { title: 'Caisse', guestMode: true, noindex: true }
  },
  {
    path: '/signup',
    name: 'signup',
    component: SignUpView,
    beforeEnter: guestOnly,
    meta: { title: 'Créer un compte' }
  },
  {
    path: '/forgot-password',
    name: 'forgot-password',
    component: ForgotPasswordView,
    beforeEnter: guestOnly,
    meta: { title: 'Mot de passe oublié' }
  },
  {
    path: '/reset-password',
    name: 'reset-password',
    component: ResetPasswordView,
    meta: { title: 'Réinitialiser le mot de passe' }
  },
  {
    // Landing page for Supabase invitation emails (INVITE_REDIRECT_URL).
    // The invite token establishes a session; the user sets name + password here.
    path: '/accept-invite',
    name: 'accept-invite',
    component: () => import('../views/AcceptInviteView.vue'),
    meta: { title: 'Activer mon compte' }
  },
  {
    path: '/verify-email',
    name: 'verify-email',
    component: VerifyEmailView,
    meta: { title: 'Vérification  email' }
  },
  
  // Auth callback (pour OAuth)
  {
    path: '/auth/callback',
    name: 'auth-callback',
    component: () => import('../views/AuthCallbackView.vue'),
    meta: { title: 'Authentification...' }
  },
  
  // Onboarding (auth required, no org)
  {
    path: '/onboarding',
    name: 'onboarding',
    component: OnboardingView,
    beforeEnter: onboardingGuard,
    meta: { title: 'Configuration' }
  },
  
  // Protected routes (auth + org required)
  {
    path: '/dashboard',
    name: 'dashboard',
    component: DashboardView,
    beforeEnter: requireOrganization,
    meta: { title: 'Tableau de bord' },
    redirect: '/spaces',
    children: [
      {
        path: '/spaces',
        name: 'spaces',
        component: SpaceListView,
        beforeEnter: spacesListEntryGuard,
        meta: { title: 'Liste des spaces', keepAlive: true }
      },

      {
        path: '/spaces-overview',
        name: 'spaces-overview',
        component: () => import('@/views/SpacesOverviewView.vue'),
        meta: { title: 'Overview espaces', keepAlive: true }
      },

      {
        path: '/analytics/fb',
        name: 'analytics-fb',
        component: () => import('@/components/fb-dashboard/FbDashboardPage.vue'),
        meta: { title: 'Dashboard F&B', keepAlive: true, permission: 'nav.analytics.fb' }
      },

      {
        path: '/spaces/:spaceId',
        name: 'space-analyse',
        component: () => import('@/components/space-workspace/analyse/views/AnalyseView.vue'),
        // Vue par défaut d'un espace : le guard fait atterrir chaque rôle sur
        // son 1er écran autorisé (Analyse sinon Inventory/Réarmement…).
        beforeEnter: spaceEntryGuard,
        meta: { title: 'Analyse' }
      },

      {
        // Builder v2 (refonte — docs/REFONTE_3D_BUILDER_V2.md) : autosave granulaire,
        // pas de keep-alive nécessaire (aucun état non sauvegardé à préserver). Builder v1
        // (Config.data JSON blob) retiré — builder2 est l'unique parcours d'édition d'espace
        // (le nom de route/composant garde le suffixe "2", historique interne ; l'URL, elle,
        // n'a plus besoin de le porter une fois v1 disparu).
        name: 'SpaceBuilder2',
        path: '/spaces/:spaceId/builder',
        component: () => import('@/components/spaces/views/builder2/BuilderPage.vue'),
        meta: { title: 'Builder v2', permission: 'space.edit' }
      },

      {
        path: '/spaces/:spaceId/predict',
        name: 'space-predict',
        component: () => import('@/components/space-workspace/event-predict/views/SpacePredictView.vue'),
        meta: { title: 'Event Predict', keepAlive: true, permission: 'front.fb.eventPredict' }
      },

      {
        path: '/spaces/:spaceId/inventory',
        name: 'space-inventory',
        component: () => import('@/components/space-workspace/inventory/views/SpaceInventoryView.vue'),
        meta: { title: 'Post-event Inventory', keepAlive: true, permission: 'front.fb.spaceInventory', inventoryMode: 'post' }
      },

      {
        // Pre-event Inventory : MÊME composant en mode 'pre' (event FUTUR,
        // quantités attendues gatées) — 2 instances keepAlive distinctes (key =
        // route.path). Doc : docs/modules/10_POST_EVENT_INVENTORY.md §8.
        path: '/spaces/:spaceId/pre-inventory',
        name: 'space-pre-inventory',
        component: () => import('@/components/space-workspace/inventory/views/SpaceInventoryView.vue'),
        meta: { title: 'Pre-event Inventory', keepAlive: true, permission: 'front.fb.spaceInventory', inventoryMode: 'pre' }
      },

      {
        path: '/spaces/:spaceId/logistic',
        name: 'space-logistic',
        component: () => import('@/components/space-workspace/logistic/views/SpaceLogisticView.vue'),
        meta: { title: 'Logistique', keepAlive: true, permission: 'front.fb.logistic' }
      },

      {
        path: '/spaces/:spaceId/restock',
        name: 'space-restock',
        component: () => import('@/components/space-workspace/restock/views/SpaceRestockView.vue'),
        meta: { title: 'Commandes', keepAlive: true, permission: ['front.fb.restock', 'front.fb.restockBoard'] }
      },

      // Accès PIN invité : plus une page à part (orpheline, jamais reliée à aucun
      // menu) — intégré directement dans Pre-event/Post-event Inventory
      // (PIN dans le bandeau, ▶ / ■ et GuestPinBadge par ligne PDV).

      {
        // Live (chantier 379, frontend/docs/chantiers/379_live_standalone_backend_driven) :
        // composant DÉDIÉ (`components/space-workspace/live/`), zéro couplage avec
        // AnalyseView.vue — décision actée le 2026-09-01, validée par l'utilisateur le
        // 2026-09-03 après parité complète avec l'ancien mode Live d'AnalyseView.vue
        // (bascule finale : /live pointait vers AnalyseView.vue jusque-là, /live2 servait
        // de route de validation en parallèle — les deux sont désormais unifiées ici).
        path: '/spaces/:spaceId/live',
        name: 'space-live',
        component: () => import('@/components/space-workspace/live/views/LiveView.vue'),
        meta: { title: 'Live', keepAlive: true, permission: 'front.fb.live' }
      },

      {
        // Outil POS (chantier pos_mvp, lot L6) : configuration des caisses par PdV et par évènement.
        path: '/spaces/:spaceId/pos',
        name: 'space-pos',
        component: () => import('@/components/space-workspace/pos/views/SpacePosView.vue'),
        meta: { title: 'POS', permission: 'front.fb.pos' }
      },

      {
        // Cost tracking (chantier cost_tracking, lot 3b) : historique des coûts par pièce des articles.
        path: '/spaces/:spaceId/cost-tracking',
        name: 'space-cost-tracking',
        component: () => import('@/components/space-workspace/cost-tracking/views/SpaceCostTrackingView.vue'),
        meta: { title: 'Cost tracking', permission: 'front.fb.costTracking' }
      },

      {
        path: '/events',
        name: 'events',
        component: EventsListView,
        meta: { title: 'Liste des événements', keepAlive: true, permission: 'menu.events.manage' }
      },
      {
        path: '/events/event-types',
        name: 'event-types',
        component: EventsTypeListView,
        meta: { title: 'Liste des types d\'événements', keepAlive: true, permission: 'menu.events.manage' }
      },
      { path: '/event-types', redirect: '/events/event-types' },
      {
        path: '/events/event-categories',
        name: 'event-categories',
        component: EventsCategorieListView,
        meta: { title: 'Liste des catégories d\'événements', keepAlive: true, permission: 'menu.events.manage' }
      },
      { path: '/event-categories', redirect: '/events/event-categories' },
      {
        path: '/events/event-subcategories',
        name: 'event-subcategories',
        component: EventsSubcategorieListView,
        meta: { title: 'Liste des sous catégories d\'événements', keepAlive: true, permission: 'menu.events.manage' }
      },
      { path: '/event-subcategories', redirect: '/events/event-subcategories' },

      {
        path: '/hr',
        name: 'hr',
        // Fix : `HrView` n'existait pas (référence indéfinie) — la page Suppliers
        // est l'entrée du module RH (navigation.js pointe /hr → navHrSuppliers).
        component: HrSuppliersView,
        meta: { title: 'Edit HR', keepAlive: true, permission: 'menu.hr.manage' }
      },
      {
        path: '/hr/positions',
        name: 'hr-positions',
        component: HrPositionsView,
        meta: { title: 'Staff Positions', keepAlive: true, permission: 'menu.hr.manage' }
      },
      {
        path: '/hr/settings',
        name: 'hr-settings',
        component: HrSettingsView,
        meta: { title: 'Settings HR', keepAlive: true, permission: 'menu.hr.manage' }
      },

      {
        path: '/menu-fb/suppliers',
        name: 'suppliers',
        component: SuppliersListView,
        meta: { title: 'Liste des fournisseurs', keepAlive: true, permission: 'menu.fb.suppliers' }
      },
      { path: '/suppliers', redirect: '/menu-fb/suppliers' },
      {
        path: '/menu-fb/kitchens',
        name: 'kitchens',
        component: KitchensListView,
        meta: { title: 'Liste des cuisines', keepAlive: true, permission: 'menu.fb.components' }
      },
      {
        path: '/menu-fb/storage',
        name: 'storage',
        component: StorageListView,
        meta: { title: 'Stockage', keepAlive: true, permission: 'menu.fb.components' }
      },
      {
        path: '/menu-fb/market-prices',
        name: 'market-prices',
        component: MarketPriceListView,
        meta: { title: 'Liste des prix du marché', keepAlive: true, permission: 'menu.fb.marketPrices' }
      },
      { path: '/market-prices', redirect: '/menu-fb/market-prices' },
      {
        path: '/menu-fb/components',
        name: 'components',
        component: componentListView,
        meta: { title: 'Liste des composants', keepAlive: true, permission: 'menu.fb.components' }
      },
      { path: '/components', redirect: '/menu-fb/components' },
      {
        path: '/menu-fb/components/new',
        name: 'component-create',
        component: ComponentCreateView,
        meta: { title: 'Create component', permission: 'menu.fb.components' }
      },
      { path: '/components/new', redirect: '/menu-fb/components/new' },
      {
        path: '/menu-fb/components/edit/:id',
        name: 'component-edit',
        component: ComponentCreateView,
        meta: { title: 'Edit component', permission: 'menu.fb.components' }
      },
      { path: '/components/edit/:id', redirect: to => `/menu-fb/components/edit/${to.params.id}` },
      {
        path: '/menu-fb/space-menus',
        name: 'space-menus',
        component: SpaceMenuView,
        meta: { title: 'Space Menu', keepAlive: true, permission: 'menu.fb.spaceMenu' }
      },
      { path: '/space-menus', redirect: '/menu-fb/space-menus' },
      {
        path: '/menu-fb/space-menus/:spaceId/shops/:shopId',
        name: 'shop-detail',
        component: ShopDetailView,
        meta: { title: 'Shop detail', permission: 'menu.fb.spaceMenu' }
      },
      { path: '/space-menus/:spaceId/shops/:shopId', redirect: to => `/menu-fb/space-menus/${to.params.spaceId}/shops/${to.params.shopId}` },
      {
        path: '/menu-fb/menu-items',
        name: 'menu-items',
        component: MenuItemView,
        meta: { title: 'Menu items', keepAlive: true, permission: 'menu.fb.menuItems' }
      },
      { path: '/menu-items', redirect: '/menu-fb/menu-items' },
      {
        path: '/menu-fb/menu-items/create',
        name: 'menu-item-create',
        component: MenuItemCreateView,
        meta: { title: 'Create menu item', permission: 'menu.fb.menuItems' }
      },
      { path: '/menu-items/create', redirect: '/menu-fb/menu-items/create' },
      {
        path: '/menu-fb/menu-items/edit/:id',
        name: 'menu-item-edit',
        component: MenuItemCreateView,
        meta: { title: 'Edit menu item', permission: 'menu.fb.menuItems' }
      },
      { path: '/menu-items/edit/:id', redirect: to => `/menu-fb/menu-items/edit/${to.params.id}` },
      {
        path: '/configurations/product-categories',
        name: 'product-categories',
        component: ProductCategoryList,
        meta: { title: 'Liste des catégories de produits', keepAlive: true, permission: 'menu.config.manage' }
      },
      { path: '/product-categories', redirect: '/configurations/product-categories' },
      {
        path: '/configurations/product-types',
        name: 'product-types',
        component: ProductTypeList,
        meta: { title: 'Liste des types de produits', keepAlive: true, permission: 'menu.config.manage' }
      },
      { path: '/product-types', redirect: '/configurations/product-types' },
      {
        path: '/configurations/market-price-categories',
        name: 'market-price-categories',
        component: MarketPriceCategoryList,
        meta: { title: 'Market Price Categories', keepAlive: true, permission: 'menu.config.manage' }
      },
      { path: '/market-price-categories', redirect: '/configurations/market-price-categories' },
      {
        path: '/configurations/market-price-types',
        name: 'market-price-types',
        component: MarketPriceTypeList,
        meta: { title: 'Market Price Types', keepAlive: true, permission: 'menu.config.manage' }
      },
      { path: '/market-price-types', redirect: '/configurations/market-price-types' },
      {
        path: '/configurations/component-categories',
        name: 'component-categories',
        component: ComponentCategoryList,
        meta: { title: 'Component Categories', keepAlive: true, permission: 'menu.config.manage' }
      },
      { path: '/component-categories', redirect: '/configurations/component-categories' },
      {
        path: '/configurations/component-types',
        name: 'component-types',
        component: ComponentTypeList,
        meta: { title: 'Component Types', keepAlive: true, permission: 'menu.config.manage' }
      },
      { path: '/component-types', redirect: '/configurations/component-types' },
      {
        path: '/configurations/brand-names',
        name: 'brand-names',
        component: BrandNameListView,
        meta: { title: 'Liste des marques', keepAlive: true, permission: 'menu.config.manage' }
      },
      { path: '/brand-names', redirect: '/configurations/brand-names' },
      {
        path: '/configurations/display-names',
        name: 'display-names',
        component: DisplayNameListView,
        meta: { title: "Liste des noms d'affichage", keepAlive: true, permission: 'menu.config.manage' }
      },
      { path: '/display-names', redirect: '/configurations/display-names' },
      {
        path: '/configurations/industrials',
        name: 'industrials',
        component: IndustrialListView,
        meta: { title: 'Liste des industriels', keepAlive: true, permission: 'menu.config.manage' }
      },
      { path: '/industrials', redirect: '/configurations/industrials' },
      {
        path: '/configurations/packing-types',
        name: 'packing-types',
        component: PackingTypeListView,
        meta: { title: 'Liste des packing types', keepAlive: true, permission: 'menu.config.manage' }
      },
      { path: '/packing-types', redirect: '/configurations/packing-types' },
      {
        path: '/configurations/promotion-types',
        name: 'promotion-types',
        component: PromotionTypeListView,
        meta: { title: 'Liste des types de promotion', keepAlive: true, permission: 'menu.config.manage' }
      },
      { path: '/promotion-types', redirect: '/configurations/promotion-types' },
      {
        path: '/configurations/payment-methods',
        name: 'payment-methods',
        component: PaymentMethodListView,
        meta: { title: 'Moyens de paiement', keepAlive: true, permission: 'menu.config.manage' }
      },
      { path: '/payment-methods', redirect: '/configurations/payment-methods' },
      {
        path: '/configurations/storage-types',
        name: 'storage-types',
        component: StorageTypeListView,
        meta: { title: 'Liste des storage types', keepAlive: true, permission: 'menu.config.manage' }
      },
      {
        path: '/configurations/seasons',
        name: 'seasons',
        component: SeasonsListView,
        meta: { title: 'Saisons (périodes personnalisées)', keepAlive: true, permission: 'menu.config.manage' }
      },
      {
        path: '/configurations/departments',
        name: 'departments',
        component: DepartmentListView,
        // Écran réservé au super-admin PLATEFORME (isSuperAdmin) — ni le menu ni l'URL directe
        // ne doivent être accessibles à un utilisateur normal, même en lecture. `beforeEnter`
        // en plus de `requireOrganization` (hérité du parent `dashboard`) : celui-ci ne vérifie
        // que l'authentification/organisation, pas le flag plateforme.
        beforeEnter: requireSuperAdmin,
        meta: { title: 'Liste des départements', keepAlive: true, permission: null }
      },
      {
        path: '/permissions',
        name: 'permissions',
        component: PermissionListView,
        meta: { title: 'Liste des permissions', permission: 'org.permissions.manage' }
      },
      {
        path: '/roles',
        name: 'roles',
        component: RoleListView,
        // requireOwner : la gestion des rôles est verrouillée au owner côté backend
        // (roles.service.ts) — `permission` seule ne suffit pas, un ADMIN de tenant
        // a `org.roles.manage` par défaut sans être owner.
        beforeEnter: requireOwner,
        meta: { title: 'Liste des rôles', permission: 'org.roles.manage' }
      },
      {
        path: '/users',
        name: 'users',
        component: UserListView,
        meta: { title: 'Utilisateurs', permission: 'org.users.view' }
      },
      {
        path: '/users/create',
        name: 'users-create',
        component: UserCreateView,
        meta: { title: 'Créer des utilisateurs', permission: 'org.users.manage' }
      },
      {
        path: '/profile',
        name: 'profile',
        component: ProfileView,
        meta: { title: 'Mon profil' }
      },
      {
        path: '/data-integration/fb',
        name: 'data-integration-fb',
        component: () => import('@/views/DataIntegrationView.vue'),
        meta: { title: 'Data Integration - F&B', keepAlive: true, permission: 'menu.integration.fb' }
      },
    ]
  },
  
  // Banc de test du moteur predict (données mock, sans authentification).
  // Non monté en production (BUG-028) : c'est un outil de développement, et l'exposer
  // en prod ajoutait une surface non authentifiée sans contrepartie fonctionnelle.
  // Volontairement laissé SANS guard hors production — c'est ce qui en fait un banc
  // de test utilisable sans compte.
  ...(process.env.NODE_ENV === 'production'
    ? []
    : [{
      path: '/predict-test',
      name: 'predict-test',
      component: () => import('../views/PredictTestView.vue'),
      meta: { title: 'Predict — Test Harness' }
    }]),

  // Home redirect
  {
    path: '/',
    name: 'home',
    redirect: '/dashboard'
  },
  
  // Legacy routes - keep for compatibility
  {
    path: '/about',
    name: 'about',
    component: () => import('../views/AboutView.vue'),
    meta: { title: 'À propos' }
  },

  
  
  // 404 catch-all
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    redirect: '/dashboard'
  }
]

const router = createRouter({
  history: createWebHistory(process.env.BASE_URL),
  routes
})

// Gating par permission : toute route portant `meta.permission` exige cette
// permission RBAC (cohérent avec le backend). Sinon → redirection vers /spaces.
// ADMIN passe toujours (le getter `can` renvoie true pour ADMIN).
router.beforeEach(async (to, _from, next) => {
  const permission = to.meta?.permission
  if (!permission) return next()

  if (!store.getters['auth/isInitialized']) {
    await store.dispatch('auth/initialize')
  }
  if (!store.getters['auth/isAuthenticated']) {
    return next({ path: '/login', query: { redirect: to.fullPath } })
  }
  if (!store.getters['auth/hasOrganization']) {
    return next('/onboarding')
  }
  // `permission` peut être un code (string) ou une liste (OR logique).
  const can = store.getters['auth/can']
  const allowed = Array.isArray(permission) ? permission.some(can) : can(permission)
  return allowed ? next() : next('/spaces')
})

// Update document title
router.afterEach((to) => {
  document.title = to.meta.title
    ? `${to.meta.title} | DataFriday`
    : 'DataFriday'
})

// Pages invité (ex. /login/pin) : URL non listée, pas indexée. Pose/retire la
// balise selon `meta.noindex` — aucun mécanisme équivalent n'existait avant.
router.afterEach((to) => {
  const ROBOTS_TAG_ID = 'df-robots-meta'
  const existing = document.getElementById(ROBOTS_TAG_ID)
  if (to.meta?.noindex) {
    if (!existing) {
      const meta = document.createElement('meta')
      meta.id = ROBOTS_TAG_ID
      meta.name = 'robots'
      meta.content = 'noindex, nofollow'
      document.head.appendChild(meta)
    }
  } else if (existing) {
    existing.remove()
  }
})

// Rechargement automatique en cas de ChunkLoadError (chunks obsolètes après un redéploiement).
// Verrou partagé avec les composants asynchrones (src/utils/chunkReload.js, BUG-389-02).
router.onError((err, to) => {
  if (isChunkLoadError(err)) {
    reloadOnceForChunkError(to?.fullPath)
  }
})

// Lève le verrou après une navigation réussie, sauf la navigation initiale :
// juste après un rechargement, l'overlay Event Predict (composant asynchrone)
// se charge APRÈS cette navigation ; lever le verrou à ce moment rouvrirait une
// boucle de rechargement si le chunk reste introuvable.
router.afterEach((to, from) => {
  if (from === START_LOCATION) return
  clearChunkReloadFlag()
})

export default router
