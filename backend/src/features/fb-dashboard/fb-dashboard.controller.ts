import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { JwtDatabaseGuard } from '../../core/auth/guards/jwt-db.guard';
import { RequirePermissions } from '../../core/auth/decorators/permissions.decorator';
import { FbDashboardService } from './fb-dashboard.service';
import { FbDashboardQueryDto } from './dto/fb-dashboard.query.dto';
import { FbDashboardResponseDto } from './dto/fb-dashboard.response.dto';

@ApiTags('Analytics F&B')
@ApiBearerAuth('supabase-jwt')
@UseGuards(JwtDatabaseGuard)
@Controller('analytics/fb')
export class FbDashboardController {
  constructor(private readonly service: FbDashboardService) {}

  @Get('dashboard')
  @RequirePermissions('analytics.fb.view')
  @ApiOperation({ summary: 'Dashboard F&B multi-espaces (KPIs, serie mensuelle, repartitions, facettes)' })
  @ApiResponse({ status: 200, type: FbDashboardResponseDto })
  @ApiResponse({ status: 401, description: 'Non authentifie' })
  @ApiResponse({ status: 403, description: 'Permission analytics.fb.view manquante' })
  getDashboard(@Req() req, @Query() query: FbDashboardQueryDto): Promise<FbDashboardResponseDto> {
    return this.service.getDashboard(req.user.tenantId, req.user, query);
  }
}
