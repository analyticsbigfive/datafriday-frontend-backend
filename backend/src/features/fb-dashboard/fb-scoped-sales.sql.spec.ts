import { queryArticleSalesByEvent } from './fb-article-sales.sql';
import { monthlyRevenueBySpace } from './fb-revenue.sql';

const squash = (s: string) => s.replace(/\s+/g, ' ').trim();
const dedupBlock = (sql: string) => squash(sql).split('dedup AS (')[1].split(' ) SELECT')[0];

describe('perimetre de ventes unique (CA et quantites par article)', () => {
  let articleSql = '';
  let revenueSql = '';

  beforeAll(async () => {
    const tx = { $executeRawUnsafe: async () => 0, $queryRaw: async (q: { sql: string }) => { articleSql = q.sql; return []; } };
    await queryArticleSalesByEvent({ $transaction: (fn: (t: typeof tx) => unknown) => fn(tx) } as any, 't1', 's1', ['e1', 'e2']);
    const db = { $queryRaw: async (q: { sql: string }) => { revenueSql = q.sql; return []; } };
    await monthlyRevenueBySpace(db as any, { tenantId: 't1', spaces: [{ id: 's1', name: 'S', type: 'Stadium' }], filters: {} } as any, null);
  });

  it('les deux requetes partagent exactement le meme CTE dedup', () => {
    expect(dedupBlock(articleSql)).toBe(dedupBlock(revenueSql));
  });

  it('jointure sur Event.id, sans fenetre horaire ni perimetre de PdV', () => {
    for (const sql of [articleSql, revenueSql]) {
      expect(sql).toContain('a."weezeventEventId" = evs."id"');
      expect(sql).not.toMatch(/a\."minute"\s*(>=|<|BETWEEN)/);
      expect(sql).not.toMatch(/weezeventMerchantId"\s+IN|weezeventLocationId"\s+IN/);
    }
  });

  it('les conteneurs de saison sont exclus des deux cotes', () => {
    expect(articleSql).toContain("INTERVAL '2 days'");
    expect(revenueSql).toContain("INTERVAL '2 days'");
  });

  it('la quantite par article n ecarte pas les produits non mappes (LEFT JOIN)', () => {
    expect(squash(articleSql)).toContain('LEFT JOIN "WeezeventProductMapping"');
  });
});
