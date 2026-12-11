import { Prisma } from '@prisma/client';
import { andAll, articleFilterSql, eventFilterSql, eventPeriodSql, notContainerSql } from './fb-revenue-filters';

const text = (conds: Prisma.Sql[]) => Prisma.join(conds, ' AND ').sql;

describe('fb-revenue-filters', () => {
  it('eventFilterSql : vide sans filtre, une condition par dimension', () => {
    expect(eventFilterSql('e', {})).toEqual([]);
    const c = eventFilterSql('e', { eventCategoryIds: ['c1', 'c2'], eventTypeIds: ['t'], eventSubcategoryIds: ['s'] });
    expect(c).toHaveLength(3);
    expect(c[0].values).toEqual(['c1', 'c2']);
    expect(text(c)).toContain('"eventCategoryId" IN');
  });

  it('articleFilterSql : vide sans filtre ni perimetre', () => {
    expect(articleFilterSql('a."p"', 't', {}, null)).toEqual([]);
  });

  it('articleFilterSql : type et categorie via MenuItem, ids en parametres', () => {
    const [c] = articleFilterSql('a."p"', 'ten', { articleTypes: ['ty'], articleCategories: ['ca'] }, null);
    expect(c.sql).toContain('"typeId" IN');
    expect(c.sql).toContain('"categoryId" IN');
    expect(c.values).toEqual(expect.arrayContaining(['ten', 'ty', 'ca']));
  });

  it('articleFilterSql : perimetre vide = FALSE (jamais tous les articles)', () => {
    const [c] = articleFilterSql('a."p"', 'ten', {}, []);
    expect(c.sql).toContain('FALSE');
  });

  it('eventPeriodSql : borne haute exclusive au lendemain', () => {
    const c = eventPeriodSql('e', { dateTo: '2026-01-31' });
    expect(c).toHaveLength(1);
    expect((c[0].values[0] as Date).toISOString()).toBe('2026-02-01T00:00:00.000Z');
  });

  it('eventPeriodSql : jour de reference eventStartDate ?? eventDate, aucune borne sans dates', () => {
    expect(eventPeriodSql('e', {})).toEqual([]);
    const c = eventPeriodSql('e', { dateFrom: '2026-01-01' });
    expect(c[0].sql).toContain('COALESCE("e"."eventStartDate", "e"."eventDate")');
  });

  it('notContainerSql et andAll', () => {
    expect(notContainerSql('e').sql).toContain("INTERVAL '2 days'");
    expect(andAll([]).sql).toBe('');
    expect(andAll([notContainerSql('e')]).sql.startsWith('AND ')).toBe(true);
  });
});
