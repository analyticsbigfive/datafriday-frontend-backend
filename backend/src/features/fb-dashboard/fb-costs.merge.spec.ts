import { mergeCosts } from './fb-costs.merge';
import { eventMonthOf } from './fb-event-month.util';

describe('mergeCosts', () => {
  it('fusionne matière et RH, conserve les null', () => {
    const rows = mergeCosts(
      [{ month: '2026-03', spaceId: 's1', costMaterial: 10 }, { month: '2026-04', spaceId: 's1', costMaterial: null }],
      [{ month: '2026-03', spaceId: 's1', costHr: null }, { month: '2026-05', spaceId: 's2', costHr: 7 }],
    );
    expect(rows).toEqual([
      { month: '2026-03', spaceId: 's1', costMaterial: 10, costHr: null },
      { month: '2026-04', spaceId: 's1', costMaterial: null, costHr: null },
      { month: '2026-05', spaceId: 's2', costMaterial: null, costHr: 7 },
    ]);
  });
});

describe('eventMonthOf', () => {
  it('mois local de eventStartDate sinon eventDate, selon le fuseau', () => {
    expect(eventMonthOf({ eventDate: '2026-03-31T23:30:00Z' }, 'Europe/Paris')).toBe('2026-04');
    expect(eventMonthOf({ eventDate: '2026-03-31T23:30:00Z' }, 'UTC')).toBe('2026-03');
    expect(eventMonthOf({ eventDate: '2026-03-10T00:00:00Z', eventStartDate: '2026-04-02T10:00:00Z' }, 'UTC')).toBe('2026-04');
  });
  it('null si date invalide', () => expect(eventMonthOf({ eventDate: 'x' })).toBeNull());
});
