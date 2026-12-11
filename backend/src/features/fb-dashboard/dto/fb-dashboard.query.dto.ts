import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsISO8601, IsOptional, IsString, MaxLength } from 'class-validator';

/** `a,b` ou `['a','b']` vers un tableau de chaines non vides, sans doublon (undefined si vide). */
export function toCsvList(value: unknown): string[] | undefined {
  if (value == null || value === '') return undefined;
  const raw = Array.isArray(value) ? value : String(value).split(',');
  const out = [...new Set(raw.map((v) => String(v).trim()).filter(Boolean))];
  return out.length ? out : undefined;
}

const CsvList = () => Transform(({ value }) => toCsvList(value));
const listDoc = (description: string) =>
  ApiPropertyOptional({ type: String, description: `${description} (liste separee par virgules)` });

/** Query de GET /analytics/fb/dashboard : tous les parametres sont optionnels. */
export class FbDashboardQueryDto {
  @ApiPropertyOptional({ description: 'Debut de periode (date ISO)', example: '2026-01-01' })
  @IsOptional() @IsISO8601({ strict: true }) dateFrom?: string;

  @ApiPropertyOptional({ description: 'Fin de periode (date ISO)', example: '2026-12-31' })
  @IsOptional() @IsISO8601({ strict: true }) dateTo?: string;

  @listDoc('Categories d evenement') @IsOptional() @CsvList() @IsArray() @ArrayMaxSize(200) @IsString({ each: true }) @MaxLength(200, { each: true })
  eventCategoryIds?: string[];

  @listDoc('Types d evenement') @IsOptional() @CsvList() @IsArray() @ArrayMaxSize(200) @IsString({ each: true }) @MaxLength(200, { each: true })
  eventTypeIds?: string[];

  @listDoc('Sous-categories d evenement') @IsOptional() @CsvList() @IsArray() @ArrayMaxSize(200) @IsString({ each: true }) @MaxLength(200, { each: true })
  eventSubcategoryIds?: string[];

  @listDoc('Espaces') @IsOptional() @CsvList() @IsArray() @ArrayMaxSize(500) @IsString({ each: true }) @MaxLength(200, { each: true })
  spaceIds?: string[];

  @listDoc('Types d espace') @IsOptional() @CsvList() @IsArray() @ArrayMaxSize(200) @IsString({ each: true }) @MaxLength(200, { each: true })
  spaceTypes?: string[];

  @listDoc('Types d article') @IsOptional() @CsvList() @IsArray() @ArrayMaxSize(200) @IsString({ each: true }) @MaxLength(200, { each: true })
  articleTypes?: string[];

  @listDoc('Categories d article') @IsOptional() @CsvList() @IsArray() @ArrayMaxSize(200) @IsString({ each: true }) @MaxLength(200, { each: true })
  articleCategories?: string[];

  @listDoc('Marques') @IsOptional() @CsvList() @IsArray() @ArrayMaxSize(500) @IsString({ each: true }) @MaxLength(200, { each: true })
  brandIds?: string[];

  @listDoc('Industriels') @IsOptional() @CsvList() @IsArray() @ArrayMaxSize(500) @IsString({ each: true }) @MaxLength(200, { each: true })
  industrialIds?: string[];

  @listDoc('Fournisseurs') @IsOptional() @CsvList() @IsArray() @ArrayMaxSize(500) @IsString({ each: true }) @MaxLength(200, { each: true })
  supplierIds?: string[];
}
