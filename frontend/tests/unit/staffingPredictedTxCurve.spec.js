import { buildPredictedTxCurveByElement, hasPredictedTxCurve } from '@/utils/staffingPredictedTxCurve'

// Courbe tx/min prédite par PDV, par tranche de 30 min (max des minutes), envoyée à « Generate Staff ».

const row = (shopId, minuteLocal, extra = {}) => ({ shopId, minuteLocal, ...extra })

describe('buildPredictedTxCurveByElement', () => {
  it('somme les articles d une même minute, puis garde le MAX des minutes de la tranche de 30 min', () => {
    const out = buildPredictedTxCurveByElement([
      row('a', '2026-12-19T19:05', { transactionCount: 1 }),
      row('a', '2026-12-19T19:05', { transactionCount: 2 }), // minute 19:05 = 3
      row('a', '2026-12-19T19:20', { transactionCount: 2 }), // minute 19:20 = 2
      row('a', '2026-12-19T19:40', { transactionCount: 1 }), // tranche 19:30
    ])
    expect(out).toEqual({ a: { '2026-12-19T19:00': 3, '2026-12-19T19:30': 1 } })
  })

  it('repli sur la quantité quand la timeline prédictive ne porte pas de transactions', () => {
    const out = buildPredictedTxCurveByElement([row('a', '2026-12-19T19:00', { totalQuantity: 4 })])
    expect(out).toEqual({ a: { '2026-12-19T19:00': 4 } })
  })

  it('applique le pourcentage d ajustement de la ligne (PDV-article)', () => {
    const out = buildPredictedTxCurveByElement(
      [row('a', '2026-12-19T19:00', { menuItemId: 'm1', totalQuantity: 4 })],
      { 'a-m1': 50 },
    )
    expect(out).toEqual({ a: { '2026-12-19T19:00': 2 } })
  })

  it('accepte les minutes non datées (HH:MM) et une tranche par PDV', () => {
    const out = buildPredictedTxCurveByElement([
      { shopId: 'a', minute: '19:10', totalQuantity: 1 },
      { shopId: 'b', minute: '19:50', totalQuantity: 2 },
    ])
    expect(out).toEqual({ a: { '19:00': 1 }, b: { '19:30': 2 } })
  })

  it('ignore lignes sans PDV, sans minute, à 0 ou invalides ; {} sur entrée vide', () => {
    expect(
      buildPredictedTxCurveByElement([
        { minute: '19:00', totalQuantity: 3 },
        { shopId: 'a', totalQuantity: 3 },
        { shopId: 'a', minute: '19:00', totalQuantity: 0 },
        { shopId: 'a', minute: '19:00', totalQuantity: 'x' },
        null,
      ]),
    ).toEqual({})
    expect(buildPredictedTxCurveByElement([])).toEqual({})
    expect(buildPredictedTxCurveByElement(null)).toEqual({})
  })
})

describe('hasPredictedTxCurve', () => {
  it('vrai seulement avec au moins une tranche', () => {
    expect(hasPredictedTxCurve({ a: { '19:00': 1 } })).toBe(true)
    expect(hasPredictedTxCurve({ a: {} })).toBe(false)
    expect(hasPredictedTxCurve({})).toBe(false)
    expect(hasPredictedTxCurve(null)).toBe(false)
    expect(hasPredictedTxCurve([])).toBe(false)
  })
})
