import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service';
import { CostTrackingAsOfService } from '../cost-tracking/services/cost-tracking-as-of.service';
import type { FbQueryContext } from './fb-dashboard.ports';
import { FB_SPACES_IN_PARALLEL, FbArticleSalesService, chunk } from './fb-article-sales.service';
import { FbArticleCost, unitCostOf } from './fb-cost-convention';
import { FbEventsLoader, FbSpaceEvents } from './fb-events.loader';
import { mapLimit } from './fb-map-limit';

/** Une ligne de vente (event, article) valorisée. `unitCost` null = coût inconnu (pas 0). */
export interface FbPricedLine {
  spaceId: string;
  month: string;
  eventId: string;
  menuItemId: string | null;
  quantity: number;
  revenueHt: number;
  unitCost: number | null;
}

const CURRENT_BATCH = 2000;

/**
 * Ventes valorisées : quantités par (event, article) puis coût de l'article à la date de l'event.
 * Un seul `costsAsOfMany` par espace (même fuseau), lecture groupée des snapshots ; repli sur le
 * coût courant `MenuItem.totalCost` sans snapshot (même règle que EventCostsService.merge).
 * `allowedMenuItemIds` (null = pas de filtre) restreint aux articles des filtres article.
 */
@Injectable()
export class FbPricedSalesService {
  constructor(
    private readonly loader: FbEventsLoader,
    private readonly sales: FbArticleSalesService,
    private readonly asOf: CostTrackingAsOfService,
    private readonly prisma: PrismaService,
  ) {}

  async priced(ctx: FbQueryContext, allowedMenuItemIds: Set<string> | null): Promise<FbPricedLine[]> {
    const spaces = await this.loader.bySpace(ctx);
    const perSpace = await mapLimit(spaces, FB_SPACES_IN_PARALLEL, (space) => this.pricedForSpace(ctx.tenantId, space, allowedMenuItemIds));
    return perSpace.flat();
  }

  private async pricedForSpace(tenantId: string, space: FbSpaceEvents, allowed: Set<string> | null): Promise<FbPricedLine[]> {
    const salesByEvent = await this.sales.forSpace(tenantId, space);
    const keep = (id: string | null) => !allowed || (id !== null && allowed.has(id));
    const soldIds = new Set<string>();
    for (const rows of salesByEvent.values()) for (const r of rows) if (r.menuItemId && keep(r.menuItemId)) soldIds.add(r.menuItemId);
    const ids = [...soldIds];
    const withSales = space.events.filter((e) => (salesByEvent.get(e.id) ?? []).some((r) => keep(r.menuItemId)));
    const [asOfResults, current] = ids.length && withSales.length
      ? await Promise.all([this.asOf.costsAsOfMany(tenantId, { events: withSales, timeZone: space.timeZone, menuItemIds: ids }), this.currentCosts(tenantId, ids)])
      : [[], new Map<string, FbArticleCost>()];
    const asOfByEvent = new Map(asOfResults.map((r) => [r.eventId, r.costs]));
    const lines: FbPricedLine[] = [];
    for (const e of space.events) {
      for (const r of salesByEvent.get(e.id) ?? []) {
        if (!keep(r.menuItemId)) continue;
        const snap = r.menuItemId ? asOfByEvent.get(e.id)?.[r.menuItemId] : undefined;
        const cost = snap ?? (r.menuItemId ? current.get(r.menuItemId) : undefined);
        lines.push({ spaceId: space.spaceId, month: e.month, eventId: e.id, menuItemId: r.menuItemId, quantity: r.quantity, revenueHt: r.revenueHt, unitCost: unitCostOf(cost) });
      }
    }
    return lines;
  }

  /** Coût courant (repli sans snapshot) : MenuItem.totalCost renseigné, par lots. */
  private async currentCosts(tenantId: string, ids: string[]): Promise<Map<string, FbArticleCost>> {
    const out = new Map<string, FbArticleCost>();
    for (const batch of chunk(ids, CURRENT_BATCH)) {
      const items = await this.prisma.menuItem.findMany({ where: { tenantId, id: { in: batch }, totalCost: { not: null } }, select: { id: true, totalCost: true, numberOfPiecesRecipe: true } });
      for (const it of items) out.set(it.id, { totalCost: Number(it.totalCost), numberOfPieces: it.numberOfPiecesRecipe ?? null });
    }
    return out;
  }
}
