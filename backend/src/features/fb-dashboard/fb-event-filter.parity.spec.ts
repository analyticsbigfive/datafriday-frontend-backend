import { aggregateHrCost } from './fb-hr-cost.aggregate';
import { fbEventWhere } from './fb-event-filter';
import { eventFilterSql } from './fb-revenue-filters';

const filters = { eventCategoryIds: ['c1'], eventTypeIds: ['t1'], eventSubcategoryIds: ['s1'] };

describe('filtres d event : meme application partout', () => {
  it('le CA (SQL) et les events charges pour couts, RH et dimensions (Prisma) filtrent sur les memes champs', () => {
    const sql = eventFilterSql('e', filters).map((q) => q.sql).join(' ');
    const where = fbEventWhere({ tenantId: 't', spaces: [{ id: 'sp', name: 'S', type: 'Stadium' }], filters } as any);
    for (const col of ['eventCategoryId', 'eventTypeId', 'eventSubcategoryId']) {
      expect(sql).toContain(`"e"."${col}"`);
      expect(where).toHaveProperty(col);
    }
  });

  it('une categorie dont aucun event n a de ligne de staff donne un cout RH null (donnee absente), pas 0', () => {
    const rows = aggregateHrCost([{ spaceId: 's1', month: '2026-03', lineCount: 0, adjustedCost: 0, zoneManagerCost: 0 }]);
    expect(rows[0].costHr).toBeNull();
  });
});
