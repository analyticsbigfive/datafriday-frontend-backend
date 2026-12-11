import { eventDayColSql, eventMonthSql, spaceTzSql } from './fb-event-month.sql';
import { eventMonthOf } from './fb-event-month.util';

describe('fb-event-month.sql', () => {
  it('jour de reference = eventStartDate ?? eventDate, comme eventMonthOf', () => {
    expect(eventDayColSql('e').sql).toBe('COALESCE("e"."eventStartDate", "e"."eventDate")');
    expect(eventMonthOf({ eventDate: '2026-03-10T00:00:00Z', eventStartDate: '2026-04-02T10:00:00Z' }, 'UTC')).toBe('2026-04');
  });

  it('fuseau de l espace avec repli Europe/Paris, valeur en parametre', () => {
    const tz = spaceTzSql('sp');
    expect(tz.sql).toContain('COALESCE("sp"."timezone"');
    expect(tz.values).toEqual(['Europe/Paris']);
  });

  it('mois SQL : conversion UTC puis fuseau, format YYYY-MM', () => {
    const m = eventMonthSql('e', 'sp');
    expect(m.sql).toContain("AT TIME ZONE 'UTC') AT TIME ZONE");
    expect(m.sql).toContain("'YYYY-MM'");
  });
});
