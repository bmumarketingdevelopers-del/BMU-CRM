// v86: weekly reports drafted from end-of-day reports, who can read them, and the monthly report joined from them.
import 'dotenv/config';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { istDate, shiftMonth, shiftWeek, weekReportMonth, weekStartOf, type MonthReportView, type MyWeekView, type TeamWeekView } from '@bmu/shared';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

let app: INestApplication;
let prisma: PrismaService;
const tokens: Record<string, string> = {};
const ids: Record<string, string> = {};
const http = () => request(app.getHttpServer());
const as = (who: string) => ({ Authorization: `Bearer ${tokens[who]}` });
const PEOPLE = { founder: 'founder@bmu.demo', admin: 'admin@bmu.demo', head: 'design.head@bmu.demo', producer: 'producer@bmu.demo', hr: 'hr@bmu.demo', am: 'am@bmu.demo', client: 'client@sunrise.demo' };

const startedAt = new Date();
const today = istDate(new Date());
const thisWeek = weekStartOf(today);
const lastWeek = shiftWeek(thisWeek, -1);
const db = (ymd: string) => new Date(`${ymd}T00:00:00Z`);
const get = async <T>(who: string, path: string, code = 200) => (await http().get(`/weekly-reports/${path}`).set(as(who)).expect(code)).body as T;
const put = (who: string, body: object) => http().put('/weekly-reports/mine').set(as(who)).send(body);
const lists = { completed: ['Reel A'], pending: ['Reel B'], blocked: [], waiting: [] };

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  app.use(cookieParser());
  await app.init();
  prisma = app.get(PrismaService);
  for (const [k, email] of Object.entries(PEOPLE)) {
    ids[k] = (await prisma.user.findFirstOrThrow({ where: { email } })).id;
    const otp = await http().post('/auth/otp/request').send({ identifier: email }).expect(200);
    tokens[k] = (await http().post('/auth/otp/verify').send({ identifier: email, code: otp.body.devCode }).expect(200)).body.token;
  }
  await prisma.weeklyReport.deleteMany({ where: { userId: { in: Object.values(ids) } } });
  // The producer has been here a while, and filed two end-of-day reports last week.
  const orgId = (await prisma.user.findUniqueOrThrow({ where: { id: ids.producer } })).orgId;
  await prisma.user.update({ where: { id: ids.producer }, data: { createdAt: new Date('2026-01-01T00:00:00Z') } });
  await prisma.leaveRequest.deleteMany({ where: { userId: ids.producer } });
  await prisma.eODReport.deleteMany({ where: { userId: ids.producer } });
  await prisma.eODReport.createMany({
    data: [
      { userId: ids.producer, orgId, date: db(lastWeek), completed: ['Reel A'], pending: ['Reel B', 'Reel C'], blocked: ['Music licence'], waiting: [] },
      { userId: ids.producer, orgId, date: new Date(db(lastWeek).getTime() + 86_400_000), completed: ['Reel B'], pending: ['Reel C'], blocked: [], waiting: ['Client notes'] },
    ],
  });
});

afterAll(async () => {
  await prisma?.notification.deleteMany({ where: { kind: 'weekly_report', createdAt: { gte: startedAt } } });
  await prisma?.weeklyReport.deleteMany({ where: { userId: { in: Object.values(ids) } } });
  await app?.close();
});

describe('Weekly reports', () => {
  it('drafts the week from the end-of-day reports and lists the days without one', async () => {
    const v = await get<MyWeekView>('producer', `mine?week=${lastWeek}`);
    expect(v).toMatchObject({ weekStart: lastWeek, editable: true, exempt: false, seesTeam: false, report: null, dailyFiled: 2 });
    expect(v.draft).toEqual({ completed: ['Reel A', 'Reel B'], pending: ['Reel C'], blocked: [], waiting: ['Client notes'] });
    expect(v.missingDays.length).toBeGreaterThan(0);
    expect(v.missingDays).not.toContain(lastWeek);
  });

  it('can be sent and updated for this week and last week only', async () => {
    const sent = (await put('producer', { week: lastWeek, ...lists, note: 'Good week' }).expect(200)).body as MyWeekView;
    expect(sent.report).toMatchObject({ ...lists, note: 'Good week' });
    const again = (await put('producer', { week: lastWeek, ...lists, completed: ['Reel A', 'Reel Z'] }).expect(200)).body as MyWeekView;
    expect(again.report!.completed).toEqual(['Reel A', 'Reel Z']);
    expect(again.report!.submittedAt).toBe(sent.report!.submittedAt);
    // Any day of the week lands on its Monday.
    expect(((await put('producer', { week: today, ...lists, completed: ['Reel B'], pending: [] }).expect(200)).body as MyWeekView).weekStart).toBe(thisWeek);
    await put('producer', { week: shiftWeek(thisWeek, 1), ...lists }).expect(400);
    await put('producer', { week: shiftWeek(thisWeek, -2), ...lists }).expect(400);
    await put('producer', { week: '2026-02-30', ...lists }).expect(400);
    await put('producer', { week: thisWeek }).expect(400);
  });

  it('Founders file none; clients have no access', async () => {
    await put('founder', { week: thisWeek, ...lists }).expect(403);
    expect(await get<MyWeekView>('founder', 'mine')).toMatchObject({ exempt: true, editable: false, missingDays: [], seesTeam: true });
    await put('client', { week: thisWeek, ...lists }).expect(403);
    for (const p of ['mine', 'team', 'month']) await get('client', p, 403);
  });

  it('is read by the person they report to, HR, the Founder and the Branch Manager, and no one else', async () => {
    for (const who of ['head', 'hr', 'admin', 'founder']) {
      const v = await get<TeamWeekView>(who, `team?week=${lastWeek}`);
      expect(v.people.find((p) => p.id === ids.producer)?.report?.completed).toEqual(['Reel A', 'Reel Z']);
      expect(v.people.map((p) => p.id)).not.toContain(ids[who]);
      expect(v.people.map((p) => p.id)).not.toContain(ids.founder);
    }
    expect((await get<TeamWeekView>('am', `team?week=${lastWeek}`)).people.map((p) => p.id)).not.toContain(ids.producer);
    expect((await get<TeamWeekView>('producer', 'team')).people).toEqual([]);
    await get('head', 'team?week=soon', 400);
  });

  it('tells every reader once, when it is first submitted', async () => {
    const link = `/team/weekly-reports?tab=team&week=${lastWeek}`;
    const told = (await prisma.notification.findMany({ where: { kind: 'weekly_report', link, createdAt: { gte: startedAt } } })).map((n) => n.userId);
    // Submitted then updated above: one notice each.
    expect(new Set(told).size).toBe(told.length);
    expect(told).toEqual(expect.arrayContaining([ids.head, ids.hr, ids.admin, ids.founder]));
    expect(told).not.toContain(ids.producer);
    expect(told).not.toContain(ids.am);
    // Exactly the people who can open it.
    for (const who of ['head', 'hr', 'admin', 'founder', 'am']) {
      const sees = (await get<TeamWeekView>(who, 'team')).people.some((p) => p.id === ids.producer);
      expect(sees).toBe(told.includes(ids[who]));
    }
  });

  it('the monthly report joins the weekly ones', async () => {
    const month = weekReportMonth(thisWeek);
    const mine = await get<MonthReportView>('producer', 'month');
    expect(mine).toMatchObject({ month, thisMonth: month });
    expect(mine.people.map((p) => p.id)).toEqual([ids.producer]);
    expect(mine.people[0].isMe).toBe(true);
    expect(mine.people[0].weeks.at(-1)!.weekStart).toBe(thisWeek);
    const sameMonth = weekReportMonth(lastWeek) === month;
    expect(mine.people[0].total).toEqual({ completed: sameMonth ? ['Reel A', 'Reel Z', 'Reel B'] : ['Reel B'], pending: [], blocked: [], waiting: [] });
    const all = await get<MonthReportView>('founder', `month?month=${month}`);
    expect(all.people.some((p) => p.isMe)).toBe(false);
    expect(all.people.find((p) => p.id === ids.producer)!.total).toEqual(mine.people[0].total);
    expect((await get<MonthReportView>('am', 'month')).people.map((p) => p.id)).not.toContain(ids.producer);
    // Before they joined: no weeks to report on.
    expect((await get<MonthReportView>('producer', 'month?month=2025-06')).people[0].weeks).toEqual([]);
    expect((await get<MonthReportView>('producer', `month?month=${shiftMonth(month, 3)}`)).month).toBe(month);
    await get('producer', 'month?month=2026-13', 400);
  });
});
