/**
 * Classification Food/Beverage/Beer du top 5 du Rapport J+1 (extraite de useReportJ1
 * pour rester testable sans charger le store ni l'API).
 */
import {
  classifyMenuRevenueBucket,
  menuItemSignalHay,
  resolveItemType,
  resolveItemCategory,
  BEER_SIGNAL_RE,
  FOOD_SIGNAL_RE,
  BEVERAGE_SIGNAL_RE,
} from '@/utils/analyseDimensions'

// Signaux CATALOGUE (catégorie réconciliée) — frontière de mot `\b` + pluriel optionnel
// `s?`. Les libellés catalogue français sont souvent au PLURIEL (« Vins », « Bières »,
// « Softs », « Apéritifs ») que les regex article `\b…\b` (au singulier) manquent. Le
// `\b` protège des faux positifs de sous-chaîne (« vins? » ne matche pas « vinaigrette »,
// « eaux? » pas « bordeaux »).
const CAT_BEER_RE = /\b(beers?|bi[eè]res?|lagers?|pils|stouts?|ipa|ales?|blondes?|brunes?|pressions?|draughts?)\b/
const CAT_BEVERAGE_RE = /\b(beverages?|boissons?|drinks?|softs?|sodas?|colas?|cocktails?|vins?|wines?|eaux?|waters?|jus|juices?|caf[eé]s?|coffees?|th[eé]s?|teas?|champagnes?|spiritueux|spirits?|alcools?|cidres?|ciders?|ap[eé]ritifs?|digestifs?|sirops?|smoothies?|limonades?)\b/
const CAT_FOOD_RE = /\b(foods?|nourritures?|meals?|snacks?|burgers?|pizzas?|sandwich(?:es)?|desserts?|hot ?dogs?|frites?|nachos?|popcorns?|candys?|sweets?|cr[eê]pes?|gaufres?|tacos|kebabs?|wraps?|salades?|salads?|plats?|entr[eé]es?|glaces?|p[aâ]tisseries?)\b/

/**
 * Famille d'un record pour le TOP 5.
 *
 * PRIORITÉ au CATALOGUE réconcilié — d'abord le TYPE (`menuItemType`), puis la CATÉGORIE
 * (`menuItemCategory`) : les mêmes champs qu'Analyse et que les camemberts `byType` /
 * `byCategory`. Un article mappé est donc rangé exactement comme dans Analyse ; on ne
 * retombe sur la devinette par mots-clés (nom, nature Weezevent, type de PdV) que pour
 * les articles NON mappés.
 *
 *  1. TYPE = autorité macro (Food / Beverage / Beer). Test en `includes` → tolère les
 *     pluriels « Beverages », « Nourriture » ; les macro-mots ne sont pas sous-chaîne
 *     d'un type sans rapport (pas de faux positif).
 *  2. CATÉGORIE (quand le type ne tranche pas) : signaux catalogue plur.-tolérants,
 *     BEVERAGE testé AVANT FOOD — une famille boisson prime, un article boisson ne doit
 *     jamais retomber en Food (retour Bertrand : « Lilet »/boissons rangées en Food).
 *  3. Repli : article non mappé → signaux article complets, puis PdV (inchangé).
 */
export function classifyForReport(record) {
  return classifyForReportWithSource(record).bucket
}

/**
 * Même classification que `classifyForReport`, avec l'origine du verdict :
 * `viaShop: true` quand la famille n'a été déduite QUE du type de PdV (aucun signal
 * catalogue ni article). Le top 5 Food écarte ces articles : seul un article dont la
 * famille Food vient du catalogue ou de l'article lui-même y figure.
 */
export function classifyForReportWithSource(record) {
  // 1) Type macro (autorité).
  const type = resolveItemType(record).toLocaleLowerCase()
  if (type.includes('beer') || type.includes('bière') || type.includes('biere')) return { bucket: 'BEER', viaShop: false }
  if (type.includes('food') || type.includes('nourriture')) return { bucket: 'FOOD', viaShop: false }
  if (type.includes('beverage') || type.includes('boisson') || type.includes('drink')) return { bucket: 'BEVERAGE', viaShop: false }

  // 2) Catégorie catalogue (le type n'a pas tranché) — BEVERAGE avant FOOD.
  const category = resolveItemCategory(record).toLocaleLowerCase()
  if (category) {
    if (CAT_BEER_RE.test(category)) return { bucket: 'BEER', viaShop: false }
    if (CAT_BEVERAGE_RE.test(category)) return { bucket: 'BEVERAGE', viaShop: false }
    if (CAT_FOOD_RE.test(category)) return { bucket: 'FOOD', viaShop: false }
  }

  // 3) Repli : article non mappé → signaux article, puis PdV (inchangé).
  const hay = menuItemSignalHay(record)
  if (BEER_SIGNAL_RE.test(hay)) return { bucket: 'BEER', viaShop: false }
  if (FOOD_SIGNAL_RE.test(hay)) return { bucket: 'FOOD', viaShop: false }
  if (BEVERAGE_SIGNAL_RE.test(hay)) return { bucket: 'BEVERAGE', viaShop: false }
  // Aucun signal article : le verdict vient du type de PdV (classifyMenuRevenueBucket).
  return { bucket: classifyMenuRevenueBucket(record), viaShop: true }
}

// Consignes, gobelets et emballages : jamais dans un top 5 (ni Food ni Beverage). Ils ont leur
// propre type/catégorie (« Packaging », « Consigne et gobelets », « REFUNDABLE_AND_DEPOSIT »…)
// et leur donut ; le CA reste compté dans les camemberts.
const DEPOSIT_RE = /packaging|consigne|gobelet|refundable|deposit|glasses|cup\b/i
// Nom d'article : seulement s'il COMMENCE par consigne/gobelet (« Retour CONSIGNE 50CL »),
// pour ne pas exclure une vraie bière vendue avec consigne (« 1664 50cl + Consigne 26/27 »).
const DEPOSIT_NAME_RE = /^\s*(retour\s+)?(consigne|gobelet)/i

/** Vrai si le record est une consigne / un gobelet / un emballage (type, catégorie ou nom). */
export function isDepositOrPackaging(record) {
  return (
    DEPOSIT_RE.test(resolveItemType(record) || '')
    || DEPOSIT_RE.test(resolveItemCategory(record) || '')
    || DEPOSIT_NAME_RE.test(String(record?.menuItemName || record?.itemName || record?.productName || ''))
  )
}
