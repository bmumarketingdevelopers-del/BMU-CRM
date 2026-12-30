import { Body, Controller, Get, Put, Query } from '@nestjs/common';
import { weeklyReportSchema, type Me } from '@bmu/shared';
import { CurrentUser } from '../common/decorators.js';
import { parse } from '../common/zod.js';
import { WeeklyReportsService } from './weekly-reports.service.js';

/** v86 Weekly reports, and the monthly report joined from them (see WeeklyReportsService). */
@Controller('weekly-reports')
export class WeeklyReportsController {
  constructor(private readonly reports: WeeklyReportsService) {}

  @Get('mine')
  mine(@CurrentUser() me: Me, @Query('week') week?: string) {
    return this.reports.mine(me, week);
  }

  @Put('mine')
  submit(@CurrentUser() me: Me, @Body() body: unknown) {
    return this.reports.submit(me, parse(weeklyReportSchema, body));
  }

  @Get('team')
  team(@CurrentUser() me: Me, @Query('week') week?: string) {
    return this.reports.team(me, week);
  }

  @Get('month')
  month(@CurrentUser() me: Me, @Query('month') month?: string) {
    return this.reports.month(me, month);
  }
}
