import { classifyForReport, classifyForReportWithSource } from '@/utils/reportJ1Classify'

describe('Rapport J+1, classification du top 5 Food', () => {
  it('type catalogue Food : Food, pas via le PdV', () => {
    const r = { menuItemType: 'Food', menuItemName: 'Burger maison', shopType: 'bar' }
    expect(classifyForReportWithSource(r)).toEqual({ bucket: 'FOOD', viaShop: false })
  })

  it('signal article seul (non mappé) : Food, pas via le PdV', () => {
    const r = { menuItemName: 'Hot dog', shopType: 'bar' }
    expect(classifyForReportWithSource(r)).toEqual({ bucket: 'FOOD', viaShop: false })
  })

  it('article sans signal vendu à un stand food : Food mais via le PdV (écarté du top 5)', () => {
    const r = { menuItemName: 'Article 123', shopType: 'food' }
    expect(classifyForReportWithSource(r)).toEqual({ bucket: 'FOOD', viaShop: true })
  })

  it('classifyForReport garde le même verdict de famille', () => {
    expect(classifyForReport({ menuItemType: 'Beverage' })).toBe('BEVERAGE')
    expect(classifyForReport({ menuItemName: 'Article 123', shopType: 'food' })).toBe('FOOD')
  })
})

describe('Rapport J+1, consignes exclues des tops', () => {
  const { isDepositOrPackaging } = require('@/utils/reportJ1Classify')
  it('exclut par type, catégorie ou nom', () => {
    expect(isDepositOrPackaging({ menuItemType: 'Packaging' })).toBe(true)
    expect(isDepositOrPackaging({ menuItemType: 'REFUNDABLE_AND_DEPOSIT' })).toBe(true)
    expect(isDepositOrPackaging({ menuItemType: 'Consigne et gobelets' })).toBe(true)
    expect(isDepositOrPackaging({ menuItemCategory: 'Consigne' })).toBe(true)
    expect(isDepositOrPackaging({ menuItemName: 'Retour CONSIGNE 50CL DRAGONS' })).toBe(true)
    expect(isDepositOrPackaging({ menuItemName: 'GOBELET PERSONNALISE' })).toBe(true)
  })
  it('garde les vrais articles', () => {
    expect(isDepositOrPackaging({ menuItemType: 'Food', menuItemName: 'Hotdog', menuItemCategory: 'Hot-dogs' })).toBe(false)
    expect(isDepositOrPackaging({ menuItemType: 'Beverage', menuItemName: '1664 50cl' })).toBe(false)
    expect(isDepositOrPackaging({ menuItemType: 'Beverages', menuItemName: '1664 50cl + Consigne 26/27 (PFC)' })).toBe(false)
  })
})
