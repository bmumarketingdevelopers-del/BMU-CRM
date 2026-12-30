import { Body, Controller, Get, Param, Post, Put, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import type { Response } from 'express';
import { weeklyReportSchema, type Me } from '@bmu/shared';
import { CurrentUser } from '../common/decorators.js';
import { parse } from '../common/zod.js';
import { opsUpload, type OpsUpload } from '../ops-actions/ops-util.js';
import { sendStoredFile } from '../storage/file-store.js';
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

  /** v87 proof of work: stored first, then attached by sending its id in the report. */
  @Post('files')
  @UseInterceptors(opsUpload)
  upload(@CurrentUser() me: Me, @UploadedFile() file: OpsUpload | undefined) {
    return this.reports.addFile(me, file);
  }

  @Get('files/:id')
  async file(@CurrentUser() me: Me, @Param('id') id: string, @Res() res: Response) {
    return sendStoredFile(res, await this.reports.fileFor(me, id));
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
