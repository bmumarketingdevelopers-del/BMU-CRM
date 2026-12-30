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
const setAside: string[] = [];
const made: string[] = [];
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
  // Only the tasks this file adds count (the demo ones are put aside for the run).
  setAside.push(...(await prisma.task.findMany({ where: { ownerId: ids.producer, isDraft: false }, select: { id: true } })).map((t) => t.id));
  await prisma.task.updateMany({ where: { id: { in: setAside } }, data: { isDraft: true } });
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
  await prisma?.task.deleteMany({ where: { id: { in: made } } });
  await prisma?.task.updateMany({ where: { id: { in: setAside } }, data: { isDraft: false } });
  await prisma?.file.deleteMany({ where: { tags: { has: 'report-file' }, createdAt: { gte: startedAt } } });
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

  it("fills the week in from the person's own tasks, added or assigned", async () => {
    const orgId = (await prisma.user.findUniqueOrThrow({ where: { id: ids.producer } })).orgId;
    const at = new Date(db(lastWeek).getTime() + 2 * 86_400_000);
    const mk = async (title: string, ownerId: string, createdById: string, data: object) => made.push((await prisma.task.create({ data: { orgId, title, ownerId, createdById, createdAt: at, isInternal: true, ...data } })).id);
    await mk('My own task', ids.producer, ids.producer, { status: 'done', completedAt: at });
    await mk('Assigned by the head', ids.producer, ids.head, { status: 'in_progress' });
    await mk('Stuck task', ids.producer, ids.head, { status: 'blocked', blockedReason: 'No footage' });
    await mk('Someone else', ids.am, ids.producer, { status: 'done', completedAt: at });
    const v = await get<MyWeekView>('producer', `mine?week=${lastWeek}`);
    expect(v.draft).toEqual({ completed: ['My own task', 'Reel A', 'Reel B'], pending: ['Assigned by the head', 'Reel C'], blocked: ['Stuck task'], waiting: ['Client notes'] });
  });

  it('proof of work: files and links, opened only by the people who can read the report', async () => {
    const send = (who: string, name: string, body = Buffer.from('x')) => http().post('/weekly-reports/files').set(as(who)).attach('file', body, name);
    await send('producer', 'page.html').expect(400);
    await send('producer', 'big.png', Buffer.alloc(10 * 1024 * 1024 + 1)).expect(400);
    await send('founder', 'a.png').expect(403);
    const f = (await send('producer', 'banner.png').expect(201)).body as { id: string; name: string; url: string };
    expect(f).toMatchObject({ name: 'banner.png', sizeBytes: 1, mimeType: 'image/png' });
    const open = (who: string, code: number) => http().get(`/weekly-reports/files/${f.id}`).set(as(who)).expect(code);
    // Not on a report yet: only the uploader.
    await open('producer', 200);
    await open('head', 404);
    const proof = { week: lastWeek, ...lists, fileIds: [f.id], links: ['https://figma.com/file/hero-ui'] };
    // Someone else can't put my file on their report; bad links are refused.
    await put('am', proof).expect(400);
    await put('producer', { ...proof, links: ['javascript:alert(1)'] }).expect(400);
    const v = (await put('producer', proof).expect(200)).body as MyWeekView;
    expect(v.report!.files.map((x) => x.id)).toEqual([f.id]);
    expect(v.report!.links).toEqual(proof.links);
    for (const who of ['head', 'hr', 'admin', 'founder']) await open(who, 200);
    for (const who of ['am', 'client']) await open(who, who === 'client' ? 403 : 404);
    await http().get(`/files/${f.id}`).set(as('am')).expect(404);
    const seen = (await get<TeamWeekView>('hr', `team?week=${lastWeek}`)).people.find((p) => p.id === ids.producer)!;
    expect(seen.report!.files[0].name).toBe('banner.png');
  });

  it('can be sent and updated for this week and last week only', async () => {
    const sent = (await put('producer', { week: lastWeek, ...lists, note: 'Good week', fileIds: [] }).expect(200)).body as MyWeekView;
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
