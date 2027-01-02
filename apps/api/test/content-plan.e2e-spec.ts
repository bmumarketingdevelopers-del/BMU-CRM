// v88: the content calendar per client. Who sees which client cards, planning a day by hand, and importing an Excel.
import 'dotenv/config';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { ContentPlanService } from '../src/deliver/content-plan.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

let app: INestApplication;
let prisma: PrismaService;
const http = () => request(app.getHttpServer());
const tokens: Record<string, string> = {};
const as = (who: string) => ({ Authorization: `Bearer ${tokens[who]}` });
const made: { users: string[]; clients: string[]; teams: string[] } = { users: [], clients: [], teams: [] };
let mine: string;
let other: string;

async function signIn(email: string) {
  const otp = await http().post('/auth/otp/request').send({ identifier: email }).expect(200);
  return (await http().post('/auth/otp/verify').send({ identifier: email, code: otp.body.devCode }).expect(200)).body.token as string;
}
const month = (clientId: string, m = '2027-01', next = '2027-02') => `/deliver/calendar?from=${m}-01T00:00:00%2B05:30&to=${next}-01T00:00:00%2B05:30&clientId=${clientId}`;
const plan = async (who: string, clientId: string) => (await http().get(month(clientId)).set(as(who)).expect(200)).body.plan as { id: string; day: string; type: string; title: string | null }[];

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  app.use(cookieParser());
  await app.init();
  await app.listen(0);
  prisma = app.get(PrismaService);
  const stamp = Date.now();
  const org = await prisma.organisation.findFirstOrThrow({ orderBy: { createdAt: 'asc' } });
  const dept = await prisma.department.findFirstOrThrow({ where: { orgId: org.id, deletedAt: null } });
  const teams = await Promise.all(['A', 'B'].map((n) => prisma.team.create({ data: { orgId: org.id, departmentId: dept.id, name: `Plan ${n} ${stamp}` } })));
  made.teams = teams.map((t) => t.id);
  const person = async (key: string, baseRole: string, teamId: string | null) => {
    const role = await prisma.role.findFirstOrThrow({ where: { orgId: org.id, baseRole, isCustom: false } });
    const u = await prisma.user.create({ data: { orgId: org.id, type: 'staff', name: `Plan ${key}`, email: `plan.${key}.${stamp}@example.com`, status: 'active', teamId, roles: { create: { roleId: role.id } } } });
    made.users.push(u.id);
    tokens[key] = await signIn(u.email!);
    return u;
  };
  const cm = await person('cm', 'account_manager', teams[0].id);
  const cm2 = await person('cm2', 'account_manager', teams[1].id);
  await person('strategist', 'strategist', teams[0].id);
  await person('teamless', 'strategist', null);
  await person('intern', 'intern', teams[0].id);
  mine = (await prisma.clientOrg.create({ data: { orgId: org.id, name: `Cafe Social Crust ${stamp}`, amUserId: cm.id } })).id;
  other = (await prisma.clientOrg.create({ data: { orgId: org.id, name: `Other Cafe ${stamp}`, amUserId: cm2.id } })).id;
  made.clients = [mine, other];
  tokens.founder = await signIn('founder@bmu.demo');
});

afterAll(async () => {
  if (prisma) {
    await prisma.contentPlanItem.deleteMany({ where: { clientOrgId: { in: made.clients } } });
    await prisma.clientOrg.updateMany({ where: { id: { in: made.clients } }, data: { deletedAt: new Date() } });
    await prisma.user.updateMany({ where: { id: { in: made.users } }, data: { deletedAt: new Date() } });
  }
  await app?.close();
});

const cards = async (who: string) => (await http().get('/deliver/calendar/clients').set(as(who)).expect(200)).body as { clients: { id: string; planned: number }[]; canManage: boolean; emptyReason: string | null };

describe('client cards', () => {
  it("shows a strategist and an intern their team's clients, and leadership everyone's", async () => {
    for (const who of ['cm', 'strategist', 'intern']) {
      const ids = (await cards(who)).clients.map((c) => c.id);
      expect(ids).toContain(mine);
      expect(ids).not.toContain(other);
    }
    expect((await cards('strategist')).canManage).toBe(true);
    expect((await cards('intern')).canManage).toBe(false);
    expect((await cards('founder')).clients.map((c) => c.id)).toEqual(expect.arrayContaining([mine, other]));
  });

  it('says why when somebody has no clients', async () => {
    const r = await cards('teamless');
    expect(r.clients).toEqual([]);
    expect(r.emptyReason).toContain('not in a team');
  });
});

describe('planning a day', () => {
  it('adds, edits and removes content', async () => {
    await http().post(`/deliver/calendar/clients/${mine}/plan`).set(as('strategist')).send({ day: '2027-01-31', types: ['reel', 'story'], title: 'Kitchen tour' }).expect(201);
    let p = await plan('cm', mine);
    expect(p.map((i) => [i.day, i.type, i.title])).toEqual([['2027-01-31', 'reel', 'Kitchen tour'], ['2027-01-31', 'story', 'Kitchen tour']]);
    await http().patch(`/deliver/calendar/plan/${p[0].id}`).set(as('strategist')).send({ day: '2027-01-01', type: 'post', title: 'Menu' }).expect(200);
    await http().delete(`/deliver/calendar/plan/${p[1].id}`).set(as('strategist')).expect(200);
    p = await plan('cm', mine);
    expect(p.map((i) => [i.day, i.type, i.title])).toEqual([['2027-01-01', 'post', 'Menu']]);
    await http().post(`/deliver/calendar/clients/${mine}/plan`).set(as('strategist')).send({ day: '2027-02-30', types: ['reel'] }).expect(400);
  });

  it("refuses view-only people and other teams' clients", async () => {
    const [item] = await plan('intern', mine);
    await http().post(`/deliver/calendar/clients/${mine}/plan`).set(as('intern')).send({ day: '2027-01-05', types: ['reel'] }).expect(403);
    await http().get(month(other)).set(as('strategist')).expect(404);
    await http().post(`/deliver/calendar/clients/${other}/plan`).set(as('strategist')).send({ day: '2027-01-05', types: ['reel'] }).expect(404);
    await http().patch(`/deliver/calendar/plan/${item.id}`).set(as('cm2')).send({ day: '2027-01-05', type: 'reel' }).expect(404);
    await http().delete(`/deliver/calendar/plan/${item.id}`).set(as('cm2')).expect(404);
  });
});

describe('importing', () => {
  const items = [
    { day: '2027-01-05', type: 'reel' },
    { day: '2027-01-05', type: 'story' },
    { day: '2027-01-06', type: 'post' },
  ];
  const send = (body: object, who = 'strategist') => http().post(`/deliver/calendar/clients/${mine}/plan/import`).set(as(who)).send(body);

  it('adds new content, skips what is there, and replaces only the same months when asked', async () => {
    await http().post(`/deliver/calendar/clients/${mine}/plan`).set(as('cm')).send({ day: '2027-02-01', types: ['ad'] }).expect(201);
    expect((await send({ items }).expect(200)).body).toEqual({ added: 3, skipped: 0, removed: 0 });
    expect((await send({ items: [...items, { day: '2027-01-06', type: 'post' }] }).expect(200)).body).toEqual({ added: 1, skipped: 3, removed: 0 });
    expect((await send({ items, replace: true }).expect(200)).body).toEqual({ added: 3, skipped: 0, removed: 5 });
    expect(await plan('cm', mine)).toHaveLength(3);
    expect((await http().get(month(mine, '2027-02', '2027-03')).set(as('cm')).expect(200)).body.plan).toHaveLength(1);
  });

  it('two imports at once do not double the plan', async () => {
    const day = [{ day: '2027-01-20', type: 'reel' }];
    const r = await Promise.all([send({ items: day }), send({ items: day })]);
    expect(r.map((x) => x.body.added).sort()).toEqual([0, 1]);
  });

  it('refuses view-only people and bad data', async () => {
    await send({ items }, 'intern').expect(403);
    await send({ items: [] }).expect(400);
    await send({ items: [{ day: 'soon', type: 'reel' }] }).expect(400);
  });
});

describe('common calendar', () => {
  type Row = { id: string; day: string; type: string; postedAt: string | null; postponedFrom: string | null; client: { id: string } };
  const board = async (who: string, m = '2027-03') => (await http().get(`/deliver/calendar/plan?month=${m}`).set(as(who)).expect(200)).body as { items: Row[]; canManage: boolean; emptyReason: string | null };
  const ofClient = async (who: string, clientId: string, m?: string) => (await board(who, m)).items.filter((i) => i.client.id === clientId);
  const add = async (who: string, clientId: string, day: string, type = 'reel') => (await http().post(`/deliver/calendar/clients/${clientId}/plan`).set(as(who)).send({ day, types: [type] }).expect(201)).body[0] as Row;
  const act = (who: string, id: string, what: 'posted' | 'postpone', body: object) => http().post(`/deliver/calendar/plan/${id}/${what}`).set(as(who)).send(body);
  const sheet = (body: object) => http().post(`/deliver/calendar/clients/${mine}/plan/import`).set(as('strategist')).send(body).expect(200);

  it('lists the content of every client the person sees, and only those', async () => {
    await add('cm', mine, '2027-03-31');
    await add('cm2', other, '2027-03-01');
    await add('cm2', other, '2027-04-01');
    expect(await ofClient('strategist', mine)).toHaveLength(1);
    expect(await ofClient('strategist', other)).toHaveLength(0);
    expect((await ofClient('founder', mine)).length + (await ofClient('founder', other)).length).toBe(2);
    expect((await board('intern')).canManage).toBe(false);
    expect((await board('teamless')).emptyReason).toContain('not in a team');
    await http().get('/deliver/calendar/plan?month=2027-13').set(as('cm')).expect(400);
  });

  it('marks content posted and back, and postpones it on both calendars', async () => {
    const [item] = await ofClient('strategist', mine);
    expect((await act('strategist', item.id, 'posted', { posted: true }).expect(200)).body.postedAt).toBeTruthy();
    await act('strategist', item.id, 'postpone', { day: '2027-04-02' }).expect(400);
    await act('strategist', item.id, 'posted', { posted: false }).expect(200);
    await act('strategist', item.id, 'postpone', { day: '2027-03-31' }).expect(400);
    await act('strategist', item.id, 'postpone', { day: '2027-04-31' }).expect(400);
    await act('strategist', item.id, 'postpone', { day: '2027-04-02' }).expect(200);
    await act('strategist', item.id, 'postpone', { day: '2027-04-05' }).expect(200);
    expect(await ofClient('strategist', mine)).toHaveLength(0);
    expect(await ofClient('strategist', mine, '2027-04')).toMatchObject([{ id: item.id, day: '2027-04-05', postponedFrom: '2027-03-31', postedAt: null }]);
    expect((await http().get(month(mine, '2027-04', '2027-05')).set(as('cm')).expect(200)).body.plan).toMatchObject([{ id: item.id, day: '2027-04-05' }]);
  });

  it('importing the same Excel does not bring postponed content back, and replace keeps what was posted', async () => {
    expect((await sheet({ items: [{ day: '2027-03-31', type: 'reel' }] })).body).toEqual({ added: 0, skipped: 1, removed: 0 });
    const posted = await add('cm', mine, '2027-03-10', 'post');
    await add('cm', mine, '2027-03-11', 'ad');
    await act('cm', posted.id, 'posted', { posted: true }).expect(200);
    expect((await sheet({ items: [{ day: '2027-03-10', type: 'post' }, { day: '2027-03-12', type: 'story' }], replace: true })).body).toEqual({ added: 1, skipped: 1, removed: 1 });
    expect((await ofClient('cm', mine)).map((i) => [i.day, i.type, !!i.postedAt])).toEqual([['2027-03-10', 'post', true], ['2027-03-12', 'story', false]]);
  });

  it("refuses view-only people and other teams' clients", async () => {
    const [item] = await ofClient('cm', mine);
    await act('intern', item.id, 'posted', { posted: true }).expect(403);
    await act('intern', item.id, 'postpone', { day: '2027-04-09' }).expect(403);
    await act('cm2', item.id, 'posted', { posted: false }).expect(404);
    await act('cm2', item.id, 'postpone', { day: '2027-04-09' }).expect(404);
  });
});

describe('content not marked posted', () => {
  const notes = async (key: string, since: Date) => {
    const u = await prisma.user.findFirstOrThrow({ where: key === 'founder' ? { email: 'founder@bmu.demo' } : { id: { in: made.users }, name: `Plan ${key}` } });
    return prisma.notification.findMany({ where: { userId: u.id, kind: 'content_missed', createdAt: { gte: since } } });
  };
  const at = (iso: string) => new Date(`${iso}:00+05:30`);

  it('tells the people who manage the calendar once, for their own clients, from 9 in the morning', async () => {
    const plans = app.get(ContentPlanService);
    const since = new Date();
    const org = await prisma.organisation.findFirstOrThrow({ orderBy: { createdAt: 'asc' } });
    const make = (clientOrgId: string, day: string, type: string, more: object = {}) =>
      prisma.contentPlanItem.create({ data: { orgId: org.id, clientOrgId, day: new Date(`${day}T00:00:00Z`), type, createdById: made.users[0], createdAt: new Date('2027-05-01T00:00:00Z'), ...more } });
    const reel = await make(mine, '2027-06-10', 'reel');
    await make(mine, '2027-06-10', 'story', { postedAt: new Date() });
    await make(mine, '2027-06-11', 'post');
    await make(mine, '2027-06-10', 'ad', { createdAt: at('2027-06-11T08:00') });
    await make(mine, '2027-05-20', 'video');
    await make(other, '2027-06-10', 'carousel');

    expect((await plans.notifyMissed(at('2027-06-11T08:59'), org.id)).items).toBe(0);
    expect((await plans.notifyMissed(at('2027-06-11T09:00'), org.id)).items).toBe(2);
    expect((await plans.notifyMissed(at('2027-06-11T09:10'), org.id)).items).toBe(0);
    for (const who of ['cm', 'strategist']) {
      const n = await notes(who, since);
      expect(n).toHaveLength(1);
      expect(n[0].title).toContain('1 planned item for Cafe Social Crust');
      expect(n[0].body).toContain('Reel (10 Jun)');
      expect(n[0].body).not.toMatch(/Other Cafe|Story/);
      expect(n[0].link).toBe('/team/content-calendar?view=common&status=missed&month=2027-06');
    }
    expect((await notes('cm2', since))[0].body).toContain('Other Cafe');
    expect((await notes('founder', since))[0].title).toContain('2 planned items for 2 clients');
    for (const who of ['intern', 'teamless']) expect(await notes(who, since)).toHaveLength(0);

    // The ad added that morning, and the post of the 11th, come the next day. A postponed item is told again if missed again.
    await http().post(`/deliver/calendar/plan/${reel.id}/postpone`).set(as('cm')).send({ day: '2027-06-13' }).expect(200);
    expect((await plans.notifyMissed(at('2027-06-12T09:00'), org.id)).items).toBe(2);
    expect((await plans.notifyMissed(at('2027-06-14T09:00'), org.id)).items).toBe(1);
  });
});
