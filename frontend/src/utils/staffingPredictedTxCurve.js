// Courbe de transactions par minute prédite, PAR PDV, envoyée à « Generate Staff ».
// Le backend en tire les horaires optimaux des caissiers, runners et Manager de PDV : un staff
// n'entre que quand tx/min ÷ staffs présents dépasse 0,5, par tranche de 30 min (valeur de la
// tranche = MAX des tx/min de ses minutes).
//
// Source : lignes minute x PdV x article de la timeline prédictive (activeTimelineData), avec
// les mêmes pourcentages d'ajustement que les totaux affichés. Transactions d'une ligne :
// `transactionCount` quand la timeline le porte, sinon la quantité (même repli que
// `totalPredictedTransactions` d'Event Predict).
//
// Format : { [shopId]: { [début de tranche]: max tx/min } }, le début de tranche étant la
// minute locale « YYYY-MM-DDTHH:MM » (ou « HH:MM » si la source n'est pas datée).

import { bucketDatedMinute, bucketMinute } from '@/utils/timelineBucketing'
import { adjustmentFactor } from '@/utils/predictedTimelineSnapshot'

const SLOT_MINUTES = 30
const num = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0)
const round2 = (x) => Math.round(x * 100) / 100

/**
 * @param {Array<object>} rows lignes minute x PdV x article (activeTimelineData)
 * @param {Object<string, number>} [adjustments] quantityAdjustments (pourcent, 100 = neutre)
 * @returns {Record<string, Record<string, number>>} {} si rien d'exploitable
 */
export function buildPredictedTxCurveByElement(rows, adjustments) {
  if (!Array.isArray(rows) || rows.length === 0) return {}
  // 1. transactions par PDV et par minute (la tranche de la minute est conservée).
  const perMinute = new Map() // `${shopId}|${minute}` -> { shopId, slot, tx }
  for (const row of rows) {
    const shopId = row?.shopId
    if (!shopId) continue
    const raw = row.minuteLocal ?? row.minute
    const minuteKey = bucketDatedMinute(raw, 1) || bucketMinute(raw, 1)
    const slot = bucketDatedMinute(raw, SLOT_MINUTES) || bucketMinute(raw, SLOT_MINUTES)
    if (!minuteKey || !slot) continue
    const count = num(row.transactionCount)
    const tx = (count > 0 ? count : num(row.totalQuantity ?? row.quantity)) * adjustmentFactor(row, adjustments)
    if (!(tx > 0)) continue
    const k = `${shopId}|${minuteKey}`
    const cur = perMinute.get(k) || { shopId: String(shopId), slot, tx: 0 }
    cur.tx += tx
    perMinute.set(k, cur)
  }
  // 2. max des minutes de chaque tranche.
  const out = {}
  for (const { shopId, slot, tx } of perMinute.values()) {
    const slots = out[shopId] || (out[shopId] = {})
    slots[slot] = Math.max(slots[slot] ?? 0, round2(tx))
  }
  return out
}

/** Vrai si la map contient au moins un PDV avec au moins une tranche. */
export function hasPredictedTxCurve(map) {
  return (
    !!map && typeof map === 'object' && !Array.isArray(map) &&
    Object.values(map).some((s) => s && typeof s === 'object' && Object.keys(s).length > 0)
  )
}
