import { Global, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../../core/database/prisma.service';
import { SupabaseStorageService } from '../../core/supabase/supabase-storage.service';
import { RedisService } from '../../core/redis/redis.service';
import { SpaceAccessService } from '../../core/auth/space-access.service';
import { StockLevelUnitRebaseService } from '../logistics/services/stock-level-unit-rebase.service';
import { MarketPricesModule } from './market-prices.module';
import { MarketPricesService } from './market-prices.service';

/**
 * Resolution des dependances Nest de MarketPricesModule (vrai module, imports transitifs
 * compris) : PrismaService et le stockage Supabase et Redis (modules globaux en prod) sont remplaces
 * par des mocks. Verifie l'absence de dependance manquante ou de cycle d'imports.
 */
@Global()
@Module({
  providers: [
    { provide: SupabaseStorageService, useValue: { resolveImage: jest.fn() } },
    { provide: RedisService, useValue: {} },
    { provide: SpaceAccessService, useValue: {} },
  ],
  exports: [SupabaseStorageService, RedisService, SpaceAccessService],
})
class GlobalInfraStubModule {}

describe('MarketPricesModule, injection de dependances', () => {
  it('resout MarketPricesService avec StockLevelUnitRebaseService injecte', async () => {
    const prismaMock = {};
    const moduleRef = await Test.createTestingModule({
      imports: [GlobalInfraStubModule, MarketPricesModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .compile();

    const service = moduleRef.get(MarketPricesService);
    expect(service).toBeInstanceOf(MarketPricesService);
    const rebase = moduleRef.get(StockLevelUnitRebaseService);
    expect(rebase).toBeInstanceOf(StockLevelUnitRebaseService);
    expect((service as any).stockLevelUnitRebase).toBe(rebase);
    await moduleRef.close();
  });
});
