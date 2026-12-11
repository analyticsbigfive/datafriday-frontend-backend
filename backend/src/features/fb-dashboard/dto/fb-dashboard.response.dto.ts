import { ApiProperty } from '@nestjs/swagger';

export class FbPeriodDto {
  @ApiProperty({ nullable: true, type: String }) from: string | null;
  @ApiProperty({ nullable: true, type: String }) to: string | null;
}

export class FbKpisDto {
  @ApiProperty() totalRevenue: number;
  @ApiProperty({ nullable: true, type: Number }) netRevenue: number | null;
  @ApiProperty({ nullable: true, type: Number }) totalCost: number | null;
  @ApiProperty({ nullable: true, type: Number }) costMaterial: number | null;
  @ApiProperty({ nullable: true, type: Number }) costHr: number | null;
  @ApiProperty({ nullable: true, type: Number }) marginPct: number | null;
  @ApiProperty() ticketing: number;
}

export class FbSpaceDto {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiProperty({ nullable: true, type: String }) type: string | null;
}

export class FbMonthlyPointDto {
  @ApiProperty({ example: '2026-03' }) month: string;
  @ApiProperty() spaceId: string;
  @ApiProperty() revenue: number;
  @ApiProperty({ nullable: true, type: Number, description: 'null = cout non renseigne (jamais 0 par defaut)' }) costMaterial: number | null;
  @ApiProperty({ nullable: true, type: Number, description: 'null = cout non renseigne (jamais 0 par defaut)' }) costHr: number | null;
}

export class FbDistributionItemDto {
  @ApiProperty() key: string;
  @ApiProperty() label: string;
  @ApiProperty() value: number;
}

export class FbDistributionsDto {
  @ApiProperty({ type: [FbDistributionItemDto] }) articleType: FbDistributionItemDto[];
  @ApiProperty({ type: [FbDistributionItemDto] }) articleCategory: FbDistributionItemDto[];
  @ApiProperty({ type: [FbDistributionItemDto] }) industrial: FbDistributionItemDto[];
  @ApiProperty({ type: [FbDistributionItemDto] }) brand: FbDistributionItemDto[];
  @ApiProperty({ type: [FbDistributionItemDto] }) supplierCost: FbDistributionItemDto[];
}

export class FbFacetDto {
  @ApiProperty() id: string;
  @ApiProperty() label: string;
  @ApiProperty() count: number;
}

export class FbFacetsDto {
  @ApiProperty({ type: [FbFacetDto] }) eventCategories: FbFacetDto[];
  @ApiProperty({ type: [FbFacetDto] }) eventTypes: FbFacetDto[];
  @ApiProperty({ type: [FbFacetDto] }) eventSubcategories: FbFacetDto[];
  @ApiProperty({ type: [FbFacetDto] }) spaceTypes: FbFacetDto[];
}

export class FbMetaDto {
  @ApiProperty() spacesWithoutCost: number;
  @ApiProperty() generatedAt: string;
}

export class FbDashboardResponseDto {
  @ApiProperty({ type: FbPeriodDto }) period: FbPeriodDto;
  @ApiProperty({ type: FbKpisDto }) kpis: FbKpisDto;
  @ApiProperty({ type: [FbSpaceDto] }) spaces: FbSpaceDto[];
  @ApiProperty({ type: [FbMonthlyPointDto] }) monthly: FbMonthlyPointDto[];
  @ApiProperty({ type: FbDistributionsDto }) distributions: FbDistributionsDto;
  @ApiProperty({ type: FbFacetsDto }) facets: FbFacetsDto;
  @ApiProperty({ type: FbMetaDto }) meta: FbMetaDto;
}
