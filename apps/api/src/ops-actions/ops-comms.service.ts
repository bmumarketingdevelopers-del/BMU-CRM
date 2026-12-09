// v11 ops: communication. Project threads and internal discussions (team only), turning a message into a request
// (tasks use the core Add task drawer) and announcements by Founder / Admin to clients or the team (in-app + email).
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {
  addWorkingMinutes,
  crmFilePickSchema,
  fileKindFromMime,
  MESSAGE_DELETE_WINDOW_MS,
  opsMessageEditSchema,
  personRoleTitle,
  opsAnnouncementSchema,
  opsCanAnnounce,
  opsMessageToRequestSchema,
  opsThreadCreateSchema,
  opsThreadPostSchema,
  opsThreadUpdateSchema,
  sentLinkName,
  sentLinkSchema,
  SLA_FIRST_REPLY_MIN,
  type Me,
  type OpsAnnouncementOptions,
  type OpsAnnouncementRow,
  type OpsThreadSummary,
  type OpsThreadView,
  type SentFile,
} from '@bmu/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { AuditService } from '../audit/audit.service.js';
import { parse } from '../common/zod.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { headScope } from '../engagements/engagement-access.js';
import { calendarFor } from '../production/generate.js';
import { ATTACHMENT_KIND, CLIENT_STAFF_THREAD, threadScope, viewingNow } from '../requests/messages.service.js';
import { EmailService } from '../service/email.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { hasRole, isLeadership, relPath, sha256, type OpsUpload } from './ops-util.js';
import { canSeeFile, fileScope } from './file-access.js';

const OPS_TYPES = ['project', 'internal', CLIENT_STAFF_THREAD];
/** v60: files never offered as CRM files: invoice signatures and seals (settings, not files) and payment proofs. */
const CRM_FILE_HIDDEN_TAGS = ['invoice-signature', 'invoice-seal', 'cm-signature', 'payment-proof'];

/**
 * v53: who may see which discussion, remembered for 30 seconds per server, so the once-a-second check of an open
 * discussion costs two small queries (someone removed from a discussion stops getting updates within 30 seconds).
 */
const VISIBLE_MS = 30_000;
const visibleCache = new Map<string, { at: number; orgId: string }>();
const threadInclude = { clientOrg: { select: { id: true, name: true, amUserId: true } }, engagement: { select: { id: true, service: { select: { name: true } } } }, messages: { orderBy: { createdAt: 'asc' as const } } } satisfies Prisma.ThreadInclude;
type ThreadFull = Prisma.ThreadGetPayload<{ include: typeof threadInclude }>;

@Injectable()
export class OpsCommsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly email: EmailService,
    private readonly settings: SettingsService,
  ) {}

  private staff(me: Me) {
    if (me.type !== 'staff') throw new ForbiddenException('Team accounts only');
  }

  /** Clients a team member works on (leadership: all). */
  private async myClientIds(me: Me): Promise<'all' | string[]> {
    if (isLeadership(me)) return 'all';
    const head = await headScope(this.prisma, me);
    if (head) return head.clientIds;
    const [clients, engs, tasks] = await Promise.all([
      this.prisma.clientOrg.findMany({ where: { orgId: me.orgId, amUserId: me.id }, select: { id: true } }),
      this.prisma.engagement.findMany({ where: { orgId: me.orgId, amId: me.id }, select: { clientOrgId: true } }),
      this.prisma.task.findMany({ where: { orgId: me.orgId, ownerId: me.id, engagementId: { not: null } }, select: { engagementId: true }, distinct: ['engagementId'] }),
    ]);
    const taskEngs = tasks.length ? await this.prisma.engagement.findMany({ where: { id: { in: tasks.map((t) => t.engagementId!) } }, select: { clientOrgId: true } }) : [];
    return [...new Set([...clients.map((c) => c.id), ...engs.map((e) => e.clientOrgId), ...taskEngs.map((e) => e.clientOrgId)])];
  }

  /**
   * Project threads: everyone on that client. Internal discussions: only the people in it (v78: leadership too). v53: client chats:
   * the people in it, the client's Client Manager (and leadership).
   */
  private async visibleWhere(me: Me): Promise<Prisma.ThreadWhereInput> {
    const ids = await this.myClientIds(me);
    // v78: leadership (Founder, Branch Managers, AM leads) see every project discussion and client chat, but internal
    // discussions and groups only when they started them or were added (a group like "Gangs of bmu" stays private).
    // v76 (Hari): deleted discussions are hidden from everyone.
    if (ids === 'all')
      return {
        orgId: me.orgId,
        deletedAt: null,
        OR: [
          { type: { in: OPS_TYPES.filter((k) => k !== 'internal') } },
          { type: 'internal', createdById: me.id },
          { type: 'internal', participantIds: { has: me.id } },
        ],
      };
    return {
      orgId: me.orgId,
      deletedAt: null,
      OR: [
        { type: 'project', clientOrgId: { in: ids } },
        { type: { in: OPS_TYPES }, createdById: me.id },
        { type: { in: OPS_TYPES }, participantIds: { has: me.id } },
        { type: CLIENT_STAFF_THREAD, clientOrg: { amUserId: me.id } },
      ],
    };
  }

  private async summaries(me: Me, rows: ThreadFull[]): Promise<OpsThreadSummary[]> {
    const ids = [...new Set(rows.flatMap((t) => [...t.participantIds, ...t.messages.map((m) => m.authorId), t.createdById ?? '']))].filter(Boolean);
    const users = await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
    const name = (id: string | null) => users.find((u) => u.id === id)?.name ?? 'Team';
    // Unread: messages from other people since this person last opened the discussion (all of them if never opened).
    const reads = rows.length ? await this.prisma.threadRead.findMany({ where: { userId: me.id, threadId: { in: rows.map((t) => t.id) } }, select: { threadId: true, lastReadAt: true } }) : [];
    return rows.map((t) => {
      const last = t.messages.at(-1);
      const since = reads.find((r) => r.threadId === t.id)?.lastReadAt;
      const unread = t.messages.filter((m) => m.authorId !== me.id && (!since || m.createdAt > since)).length;
      return {
        unread,
        id: t.id,
        kind: t.type,
        title: t.title ?? 'Discussion',
        client: t.clientOrg ? { id: t.clientOrg.id, name: t.clientOrg.name } : null,
        engagement: t.engagement?.service.name ?? null,
        participants: [...new Set([t.createdById, ...t.participantIds])].filter((x): x is string => !!x).map(name),
        lastMessage: last ? { body: last.body.slice(0, 160), author: name(last.authorId), at: last.createdAt.toISOString() } : null,
        createdAt: t.createdAt.toISOString(),
      };
    });
  }

  async threads(me: Me, q: { clientOrgId?: string; kind?: string }) {
    this.staff(me);
    const rows = await this.prisma.thread.findMany({
      where: { AND: [await this.visibleWhere(me), q.clientOrgId ? { clientOrgId: q.clientOrgId } : {}, q.kind && OPS_TYPES.includes(q.kind) ? { type: q.kind } : {}] },
      include: threadInclude,
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    const out = await this.summaries(me, rows);
    return out.sort((a, b) => (b.lastMessage?.at ?? b.createdAt).localeCompare(a.lastMessage?.at ?? a.createdAt));
  }

  async options(me: Me) {
    this.staff(me);
    const ids = await this.myClientIds(me);
    const [clients, people] = await Promise.all([
      this.prisma.clientOrg.findMany({
        where: { orgId: me.orgId, deletedAt: null, archivedAt: null, ...(ids === 'all' ? {} : { id: { in: ids } }) },
        select: { id: true, name: true, engagements: { where: { deletedAt: null, archivedAt: null }, select: { id: true, service: { select: { name: true } } } } },
        orderBy: { name: 'asc' },
      }),
      this.prisma.user.findMany({ where: { orgId: me.orgId, type: 'staff', status: 'active', deletedAt: null, id: { not: me.id } }, select: { id: true, name: true, specialty: true, department: { select: { name: true } }, roles: { select: { role: { select: { name: true, baseRole: true } } } } }, orderBy: { name: 'asc' } }),
    ]);
    return {
      clients: clients.map((c) => ({ id: c.id, name: c.name, engagements: c.engagements.map((e) => ({ id: e.id, name: e.service.name })) })),
      // v62: department and job title, so the picker can group and search them.
      people: people.map((p) => ({ id: p.id, name: p.name, department: p.department?.name ?? null, title: personRoleTitle(p.roles.map((r) => r.role), { specialty: p.specialty, department: p.department?.name }) || null })),
    };
  }

  private async load(me: Me, id: string) {
    this.staff(me);
    const t = await this.prisma.thread.findFirst({ where: { AND: [{ id }, await this.visibleWhere(me)] }, include: threadInclude });
    if (!t) throw new NotFoundException('Discussion not found');
    return t;
  }

  async thread(me: Me, id: string): Promise<OpsThreadView> {
    const t = await this.load(me, id);
    const [s] = await this.summaries(me, [t]);
    // Opening a discussion marks it read for this person (the list's unread count goes back to 0).
    await this.prisma.threadRead.upsert({
      where: { threadId_userId: { threadId: t.id, userId: me.id } },
      create: { threadId: t.id, userId: me.id, orgId: t.orgId, lastReadAt: new Date() },
      update: { lastReadAt: new Date() },
    });
    const fileIds = t.messages.flatMap((m) => m.attachments);
    const [users, files] = await Promise.all([
      this.prisma.user.findMany({ where: { id: { in: t.messages.map((m) => m.authorId) } }, select: { id: true, name: true, type: true } }),
      fileIds.length ? this.prisma.file.findMany({ where: { id: { in: fileIds } }, select: { id: true, name: true, mimeType: true, sizeBytes: true, kind: true, path: true } }) : [],
    ]);
    const sent = (id: string): SentFile | null => {
      const f = files.find((x) => x.id === id);
      return f ? { id: f.id, name: f.name ?? 'file', url: f.kind === 'link' ? f.path : f.kind === ATTACHMENT_KIND ? `/api/thread-files/${f.id}` : `/api/files/${f.id}`, mimeType: f.mimeType, sizeBytes: f.sizeBytes, kind: f.kind } : null;
    };
    // Ticks on my messages (like WhatsApp): "seen" once everyone else in the discussion has opened it after the message.
    // The people in it: who started it, who was added, the client's CM on project threads, and anyone who has written.
    const members = new Set([t.createdById, ...t.participantIds, t.type === 'project' ? (t.clientOrg?.amUserId ?? null) : null, ...t.messages.map((m) => m.authorId)].filter((x): x is string => !!x));
    members.delete(me.id);
    const reads = members.size ? await this.prisma.threadRead.findMany({ where: { threadId: t.id, userId: { in: [...members] } }, select: { userId: true, lastReadAt: true } }) : [];
    // v53: in a client chat a message is seen once someone at the client has opened the chat after it.
    const client = t.type === CLIENT_STAFF_THREAD;
    const clientReads = client && t.clientOrgId ? await this.prisma.threadRead.findMany({ where: { threadId: t.id, userId: { in: (await this.prisma.clientUser.findMany({ where: { clientOrgId: t.clientOrgId }, select: { userId: true } })).map((c) => c.userId) } }, select: { lastReadAt: true } }) : [];
    const seenByAll = (at: Date) => (client ? clientReads.some((r) => r.lastReadAt >= at) : members.size > 0 && [...members].every((u) => (reads.find((r) => r.userId === u)?.lastReadAt ?? new Date(0)) >= at));
    return {
      ...s,
      messages: t.messages.map((m) => ({
        id: m.id,
        body: m.body,
        author: users.find((u) => u.id === m.authorId)?.name ?? 'Team',
        mine: m.authorId === me.id,
        ...(users.find((u) => u.id === m.authorId)?.type === 'client' ? { fromClient: true } : {}),
        at: m.createdAt.toISOString(),
        attachments: m.attachments.map(sent).filter((x): x is SentFile => !!x),
        ...(m.authorId === me.id ? { seen: seenByAll(m.createdAt) } : {}),
        // v62: "Edited", and how long I may still delete my own message.
        editedAt: m.editedAt?.toISOString() ?? null,
        ...(m.authorId === me.id ? { deletableUntil: new Date(m.createdAt.getTime() + MESSAGE_DELETE_WINDOW_MS).toISOString() } : {}),
      })),
      canPost: true,
      ...(await this.info(me, t)),
    };
  }

  /**
   * Who may change the title and the people, make admins and delete it: the person who started it, its group admins
   * (v77, like WhatsApp), the Founder and Branch Managers.
   */
  private canManage(me: Me, t: { createdById: string | null; adminIds?: string[] }) {
    return t.createdById === me.id || !!t.adminIds?.includes(me.id) || hasRole(me, 'founder', 'admin');
  }

  /** Discussion info for the panel: who started it and the people in it (with ids). */
  private async info(me: Me, t: { createdById: string | null; participantIds: string[]; adminIds: string[] }) {
    const ids = [...new Set([t.createdById, ...t.participantIds].filter((x): x is string => !!x))];
    const users = ids.length ? await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
    const byId = (id: string) => users.find((u) => u.id === id);
    const starter = t.createdById ? byId(t.createdById) : undefined;
    return {
      startedBy: starter ? { id: starter.id, name: starter.name } : null,
      people: ids.map(byId).filter((u): u is { id: string; name: string } => !!u),
      canManage: this.canManage(me, t),
      adminIds: t.adminIds.filter((x) => t.participantIds.includes(x)),
    };
  }

  /** v76: delete a discussion (the person who started it, the Founder or Admin). Soft: hidden for everyone, kept in the database. */
  async remove(me: Me, id: string, ip?: string) {
    const t = await this.load(me, id);
    if (!this.canManage(me, t)) throw new ForbiddenException('Only the group admins, the Founder or a Branch Manager can delete this discussion');
    await this.prisma.thread.update({ where: { id: t.id }, data: { deletedAt: new Date(), deletedById: me.id } });
    await this.audit.log(me, 'thread.deleted', 'Thread', t.id, { title: t.title, kind: t.type, people: t.participantIds.length, messages: t.messages.length }, undefined, ip);
    return { message: 'Discussion deleted' };
  }

  /** v76: leave a discussion (anyone in its people list except the person who started it; they delete it instead). */
  async leave(me: Me, id: string, ip?: string) {
    const t = await this.load(me, id);
    if (t.createdById === me.id) throw new BadRequestException('You started this discussion, so you can delete it instead of leaving');
    if (!t.participantIds.includes(me.id)) throw new BadRequestException("You aren't in this discussion's people list, so there is nothing to leave");
    // An admin who leaves stops being an admin.
    await this.prisma.thread.update({ where: { id: t.id }, data: { participantIds: t.participantIds.filter((x) => x !== me.id), adminIds: t.adminIds.filter((x) => x !== me.id) } });
    await this.audit.log(me, 'thread.left', 'Thread', t.id, undefined, { title: t.title }, ip);
    return { message: 'You left the discussion' };
  }

  /** Discussion info: change the title, add people, remove people. The person who started it can't be removed. */
  async update(me: Me, id: string, body: unknown, ip?: string): Promise<OpsThreadView> {
    const t = await this.load(me, id);
    if (!this.canManage(me, t)) throw new ForbiddenException('Only the group admins, the Founder or a Branch Manager can change this discussion');
    const input = parse(opsThreadUpdateSchema, body);
    if (t.createdById && input.removeIds.includes(t.createdById)) throw new BadRequestException("The person who started the discussion can't be removed");
    const adding = input.addIds.filter((x) => !t.participantIds.includes(x) && x !== t.createdById);
    if (adding.length) {
      const ok = await this.prisma.user.count({ where: { id: { in: adding }, orgId: me.orgId, type: 'staff', status: 'active', deletedAt: null } });
      if (ok !== new Set(adding).size) throw new BadRequestException('Some people you picked are not on the team');
    }
    const participants = [...new Set([...t.participantIds.filter((x) => !input.removeIds.includes(x)), ...adding])];
    if (participants.length > 30) throw new BadRequestException('A discussion can have up to 30 people');
    if (t.type === 'internal' && !participants.length) throw new BadRequestException('An internal discussion needs at least one person besides you');
    if (adding.length && t.type === CLIENT_STAFF_THREAD) {
      // v53: only people who work on this client join a chat with them.
      const ok = await this.prisma.user.findMany({ where: { id: { in: adding } }, select: { id: true, roles: { select: { role: { select: { baseRole: true } } } } } });
      for (const u of ok) {
        const scope = await this.myClientIds({ ...me, id: u.id, roles: u.roles.map((r) => r.role.baseRole) } as Me);
        if (scope !== 'all' && (!t.clientOrgId || !scope.includes(t.clientOrgId))) throw new BadRequestException('Add only people who work on this client');
      }
    }
    const removed = t.participantIds.filter((x) => input.removeIds.includes(x));
    // v77: group admins must be in the people list; removing someone from the group also removes them as admin.
    if (input.makeAdminIds.some((x) => !participants.includes(x))) throw new BadRequestException('Only people in this discussion can be made admins');
    const admins = [...new Set([...t.adminIds.filter((x) => participants.includes(x) && !input.dropAdminIds.includes(x)), ...input.makeAdminIds.filter((x) => x !== t.createdById)])];
    const madeAdmin = admins.filter((x) => !t.adminIds.includes(x));
    const droppedAdmin = t.adminIds.filter((x) => !admins.includes(x));
    await this.prisma.thread.update({ where: { id: t.id }, data: { ...(input.title ? { title: input.title } : {}), participantIds: participants, adminIds: admins } });
    await this.audit.log(me, 'thread.updated', 'Thread', t.id, undefined, { title: input.title ?? null, added: adding.length, removed: removed.length, madeAdmin, droppedAdmin }, ip);
    if (adding.length)
      await this.notifications.notify(me.orgId, adding, { kind: 'thread_started', title: `${me.name} added you to "${input.title ?? t.title ?? 'Discussion'}"`, body: t.clientOrg?.name ?? 'Internal discussion', link: `/team/discussions/${t.id}`, noEmail: true });
    return this.thread(me, t.id);
  }

  /**
   * v38: a file to send in a discussion. It lands in Files labelled "Discussion", for the people in it only (project
   * threads: everyone on the client) and the Founder / Branch Managers.
   */
  async attach(me: Me, id: string, file: OpsUpload | undefined, ip?: string): Promise<SentFile> {
    const t = await this.load(me, id);
    if (!file) throw new BadRequestException('Choose a file to send');
    const toClient = t.type === CLIENT_STAFF_THREAD;
    const f = await this.prisma.file.create({
      data: {
        orgId: me.orgId,
        clientOrgId: t.clientOrgId,
        engagementId: t.engagementId,
        path: relPath(file.path),
        // v53: a file sent to the client in a client chat opens for them like any chat attachment.
        kind: toClient ? ATTACHMENT_KIND : fileKindFromMime(file.mimetype),
        ...(toClient ? { released: true } : {}),
        name: file.originalname.slice(0, 200),
        mimeType: file.mimetype,
        sizeBytes: file.size,
        checksum: await sha256(file.path),
        folder: 'general',
        tags: ['discussion-file'],
        uploadedById: me.id,
      },
    });
    await this.audit.log(me, 'thread.file_attached', 'File', f.id, undefined, { threadId: t.id, name: f.name, sizeBytes: f.sizeBytes }, ip);
    return { id: f.id, name: f.name ?? 'file', url: toClient ? `/api/thread-files/${f.id}` : `/api/files/${f.id}`, mimeType: f.mimeType, sizeBytes: f.sizeBytes };
  }

  /** v39: a Drive (or any) link to send in a discussion, for files over the upload limit. Same people as files. */
  async link(me: Me, id: string, body: unknown, ip?: string): Promise<SentFile> {
    const t = await this.load(me, id);
    const input = parse(sentLinkSchema, body);
    const f = await this.prisma.file.create({
      data: { orgId: me.orgId, clientOrgId: t.clientOrgId, engagementId: t.engagementId, path: input.url, kind: 'link', name: (input.name || sentLinkName(input.url)).slice(0, 200), folder: 'general', tags: ['discussion-file'], uploadedById: me.id },
    });
    await this.audit.log(me, 'thread.link_attached', 'File', f.id, undefined, { threadId: t.id, name: f.name }, ip);
    return { id: f.id, name: f.name ?? 'link', url: f.path, mimeType: null, sizeBytes: null, kind: 'link' };
  }

  /**
   * v60: "CRM files": send a file that is already in Files. Only files this person may see there; it is shared as a
   * discussion file (same path, nothing copied), so the people in the discussion can open it like any file sent here.
   * Team discussions only: an internal file is never sent to a client from here.
   */
  async crmFile(me: Me, id: string, body: unknown, ip?: string): Promise<SentFile> {
    const t = await this.load(me, id);
    if (t.type === CLIENT_STAFF_THREAD) throw new BadRequestException('CRM files can be sent in team discussions only. Share files with the client from Files.');
    const { fileId } = parse(crmFilePickSchema, body);
    const src = await this.prisma.file.findFirst({ where: { id: fileId, orgId: me.orgId, archivedAt: null, NOT: { tags: { hasSome: CRM_FILE_HIDDEN_TAGS } } } });
    if (!src || !canSeeFile(me, await fileScope(this.prisma, me), src)) throw new NotFoundException('File not found');
    const f = await this.prisma.file.create({
      data: {
        orgId: me.orgId,
        clientOrgId: t.clientOrgId,
        engagementId: t.engagementId,
        path: src.path,
        kind: src.kind === 'link' ? 'link' : fileKindFromMime(src.mimeType ?? ''),
        name: src.name,
        mimeType: src.mimeType,
        sizeBytes: src.sizeBytes,
        checksum: src.checksum,
        folder: 'general',
        tags: ['discussion-file'],
        uploadedById: me.id,
      },
    });
    await this.audit.log(me, 'thread.crm_file_attached', 'File', f.id, undefined, { threadId: t.id, sourceFileId: src.id, name: f.name }, ip);
    return { id: f.id, name: f.name ?? 'file', url: f.kind === 'link' ? f.path : `/api/files/${f.id}`, mimeType: f.mimeType, sizeBytes: f.sizeBytes, ...(f.kind === 'link' ? { kind: 'link' } : {}) };
  }

  async create(me: Me, body: unknown, ip?: string) {
    this.staff(me);
    const input = parse(opsThreadCreateSchema, body);
    // v59: an internal discussion may have no client; project threads and client chats always need one.
    let client: { id: string; name: string; amUserId: string | null } | null = null;
    if (input.clientOrgId) {
      const ids = await this.myClientIds(me);
      if (ids !== 'all' && !ids.includes(input.clientOrgId)) throw new ForbiddenException('You can only start discussions on clients you work on');
      client = await this.prisma.clientOrg.findFirst({ where: { id: input.clientOrgId, orgId: me.orgId, deletedAt: null }, select: { id: true, name: true, amUserId: true } });
    }
    if (!client && (input.clientOrgId || input.kind !== 'internal')) throw new BadRequestException('Pick a client');
    if (input.engagementId && !client) throw new BadRequestException('Pick the client first');
    if (input.engagementId && !(await this.prisma.engagement.findFirst({ where: { id: input.engagementId, clientOrgId: client!.id, deletedAt: null } }))) throw new BadRequestException('That project does not belong to this client');
    const people = input.participantIds.length ? await this.prisma.user.findMany({ where: { id: { in: input.participantIds }, orgId: me.orgId, type: 'staff', deletedAt: null }, select: { id: true } }) : [];
    if (people.length !== new Set(input.participantIds).size) throw new BadRequestException('Some people you picked are not on the team');
    if (input.kind === 'internal' && !people.length) throw new BadRequestException('Add at least one person to an internal discussion');
    // v53: one client chat per person and client: starting it again opens the one there is.
    if (input.kind === CLIENT_STAFF_THREAD && client) {
      const mine = await this.prisma.thread.findFirst({ where: { orgId: me.orgId, clientOrgId: client.id, type: CLIENT_STAFF_THREAD, createdById: me.id }, select: { id: true } });
      if (mine) return { id: mine.id, message: `Your chat with ${client.name} is open` };
    }
    const t = await this.prisma.thread.create({
      data: {
        orgId: me.orgId,
        clientOrgId: client?.id ?? null,
        engagementId: input.engagementId || null,
        type: input.kind,
        title: input.title,
        createdById: me.id,
        participantIds: people.map((p) => p.id),
        // A first message only when one was given; otherwise the discussion starts empty.
        ...(input.message ? { messages: { create: { orgId: me.orgId, authorId: me.id, body: input.message, isInternal: input.kind !== CLIENT_STAFF_THREAD } } } : {}),
      },
    });
    // v59: a discussion without a client is logged against itself.
    await this.audit.log(me, 'thread.started', client ? 'ClientOrg' : 'Thread', client?.id ?? t.id, undefined, { threadId: t.id, kind: input.kind, title: input.title, participants: people.length }, ip);
    // Project threads also tell the client's CM; internal discussions tell the people added.
    const notifyIds = input.kind === 'project' ? [...people.map((p) => p.id), client?.amUserId] : people.map((p) => p.id);
    const where = client?.name ?? 'Internal discussion';
    await this.notifications.notify(
      me.orgId,
      notifyIds.filter((x) => x !== me.id),
      { kind: 'thread_started', title: `${me.name} started "${input.title}"`, body: input.message ? `${where}: ${input.message.slice(0, 120)}` : where, link: `/team/discussions/${t.id}`, noEmail: true },
    );
    if (input.kind === CLIENT_STAFF_THREAD && input.message && client) await this.tellClient(me, { id: t.id, orgId: me.orgId, clientOrgId: client.id }, input.message);
    return { id: t.id, message: input.kind === 'project' ? 'Project thread started' : input.kind === CLIENT_STAFF_THREAD ? `Chat with ${client?.name ?? 'the client'} started. They see your messages in Messages.` : 'Internal discussion started' };
  }

  async post(me: Me, id: string, body: unknown, ip?: string) {
    const input = parse(opsThreadPostSchema, body);
    const t = await this.load(me, id);
    // v38: files uploaded for this discussion by this person, not sent yet.
    const ids = [...new Set(input.attachmentIds)];
    if (ids.length) {
      const ok = await this.prisma.file.count({ where: { id: { in: ids }, orgId: me.orgId, clientOrgId: t.clientOrgId, uploadedById: me.id, tags: { has: 'discussion-file' } } });
      if (ok !== ids.length) throw new BadRequestException('One of the files could not be found. Attach it again.');
    }
    const toClient = t.type === CLIENT_STAFF_THREAD;
    const m = await this.prisma.message.create({ data: { orgId: me.orgId, threadId: t.id, authorId: me.id, body: input.body, isInternal: !toClient, attachments: ids } });
    await this.audit.log(me, 'thread.message_posted', t.clientOrgId ? 'ClientOrg' : 'Thread', t.clientOrgId ?? t.id, undefined, { threadId: t.id, messageId: m.id, files: ids.length }, ip);
    const authors = toClient ? (await this.prisma.user.findMany({ where: { id: { in: [...new Set(t.messages.map((x) => x.authorId))] }, type: 'staff' }, select: { id: true } })).map((u) => u.id) : t.messages.map((x) => x.authorId);
    const others = [...new Set([t.createdById, ...t.participantIds, ...authors])].filter((x): x is string => !!x && x !== me.id);
    const preview = input.body || `Sent ${ids.length} file${ids.length === 1 ? '' : 's'}`;
    if (toClient && t.clientOrgId) await this.tellClient(me, { id: t.id, orgId: t.orgId, clientOrgId: t.clientOrgId }, preview);
    // v53: nobody is notified while they have this discussion open in a tab they are looking at.
    const reading = await viewingNow(this.prisma, t.id, others);
    await this.notifications.notify(me.orgId, others.filter((x) => !reading.has(x)), { kind: 'thread_reply', title: `${me.name} replied in "${t.title ?? 'Discussion'}"`, body: preview.slice(0, 140), link: `/team/discussions/${t.id}`, noEmail: true });
    return this.thread(me, id);
  }

  /** v62: my own message in this discussion (anyone else's: not found). */
  private async ownMessage(me: Me, threadId: string, messageId: string) {
    const t = await this.load(me, threadId);
    const m = t.messages.find((x) => x.id === messageId);
    if (!m) throw new NotFoundException('Message not found');
    if (m.authorId !== me.id) throw new ForbiddenException('You can only change your own messages');
    return { t, m };
  }

  /** v62: edit the text of my message. It shows "Edited"; the earlier text is kept in the Audit Log. Nobody is notified again. */
  async editMessage(me: Me, threadId: string, messageId: string, body: unknown, ip?: string): Promise<OpsThreadView> {
    const { t, m } = await this.ownMessage(me, threadId, messageId);
    const input = parse(opsMessageEditSchema, body);
    if (!input.body && !m.attachments.length) throw new BadRequestException('Write the message, or delete it instead');
    if (input.body === m.body) return this.thread(me, t.id);
    await this.prisma.message.update({ where: { id: m.id }, data: { body: input.body, editedAt: new Date() } });
    await this.audit.log(me, 'thread.message_edited', 'Thread', t.id, { messageId: m.id, body: m.body }, { messageId: m.id, body: input.body }, ip);
    return this.thread(me, t.id);
  }

  /**
   * v62: delete my message within 5 minutes of sending it (a little grace for a slow connection). Not when a request
   * was logged from it. The text and files are kept in the Audit Log; files sent only with it leave Files.
   */
  async deleteMessage(me: Me, threadId: string, messageId: string, ip?: string): Promise<OpsThreadView> {
    const { t, m } = await this.ownMessage(me, threadId, messageId);
    if (Date.now() - m.createdAt.getTime() > MESSAGE_DELETE_WINDOW_MS + 15_000) throw new BadRequestException('Messages can be deleted within 5 minutes of sending them. You can still edit it.');
    if (await this.prisma.request.findFirst({ where: { sourceMessageId: m.id }, select: { id: true } })) throw new BadRequestException('A request was logged from this message, so it stays. You can still edit it.');
    await this.prisma.$transaction([
      this.prisma.message.delete({ where: { id: m.id } }),
      // Files that went only with this message (uploaded by me for this discussion) are archived with it.
      this.prisma.file.updateMany({ where: { id: { in: m.attachments }, orgId: me.orgId, uploadedById: me.id, OR: [{ tags: { has: 'discussion-file' } }, { kind: ATTACHMENT_KIND }], archivedAt: null }, data: { archivedAt: new Date(), archivedReason: 'Message deleted' } }),
    ]);
    await this.audit.log(me, 'thread.message_deleted', 'Thread', t.id, { messageId: m.id, body: m.body, attachments: m.attachments, sentAt: m.createdAt.toISOString() }, undefined, ip);
    return this.thread(me, t.id);
  }

  /** v53: a team member wrote in a client chat: the client's people are told (it opens in their Messages). */
  private async tellClient(me: Me, t: { id: string; orgId: string; clientOrgId: string }, preview: string) {
    const users = await this.prisma.clientUser.findMany({ where: { clientOrgId: t.clientOrgId }, select: { userId: true } });
    const reading = await viewingNow(this.prisma, t.id, users.map((u) => u.userId));
    await this.notifications.notify(t.orgId, users.map((u) => u.userId).filter((x) => !reading.has(x)), { kind: 'message', title: `New message from ${me.name}`, body: preview.slice(0, 140), link: `/client/messages?chat=${t.id}` });
  }

  /**
   * v53: the open discussion's heartbeat (every few seconds). `active`: open in a tab the person is looking at, so no
   * notifications for it (and it counts as read). Returns a key that changes when there is something new to show.
   */
  async pulse(me: Me, id: string, body: unknown) {
    this.staff(me);
    const b = (body && typeof body === 'object' ? body : {}) as { active?: unknown; beat?: unknown };
    const active = b.active === true;
    const cacheKey = `${me.id}:${id}`;
    let seen = visibleCache.get(cacheKey);
    if (!seen || Date.now() - seen.at > VISIBLE_MS) {
      const found = await this.prisma.thread.findFirst({ where: { AND: [{ id }, await this.visibleWhere(me)] }, select: { orgId: true } });
      if (!found) {
        visibleCache.delete(cacheKey);
        throw new NotFoundException('Discussion not found');
      }
      if (visibleCache.size > 5_000) visibleCache.clear();
      visibleCache.set(cacheKey, (seen = { at: Date.now(), orgId: found.orgId }));
    }
    const t = { id, orgId: seen.orgId };
    const now = new Date();
    // "Reading it" is saved on a heartbeat (`beat`, every few seconds), not on every check; leaving is saved at once.
    if (active && b.beat === false) {
      // a quick check only
    } else if (active) {
      await this.prisma.threadRead.upsert({ where: { threadId_userId: { threadId: t.id, userId: me.id } }, create: { threadId: t.id, userId: me.id, orgId: t.orgId, lastReadAt: now, viewingAt: now }, update: { lastReadAt: now, viewingAt: now } });
    } else {
      await this.prisma.threadRead.updateMany({ where: { threadId: t.id, userId: me.id }, data: { viewingAt: null } });
    }
    const [last, all, read] = await Promise.all([
      this.prisma.message.findFirst({ where: { threadId: t.id }, orderBy: { createdAt: 'desc' }, select: { id: true } }),
      // v62: an edit or a delete anywhere in the discussion changes this too, so open screens redraw.
      this.prisma.message.aggregate({ where: { threadId: t.id }, _count: { _all: true }, _max: { editedAt: true } }),
      this.prisma.threadRead.aggregate({ where: { threadId: t.id, userId: { not: me.id } }, _max: { lastReadAt: true } }),
    ]);
    // What the discussion looks like now (newest message, how many, last edit), and when someone else last read it (ticks).
    return { last: last ? `${last.id}:${all._count._all}:${all._max.editedAt?.getTime() ?? 0}` : null, read: read._max.lastReadAt?.getTime() ?? 0 };
  }

  // -------------------------------------------------------------------------
  // Message → request

  async toRequest(me: Me, body: unknown, ip?: string) {
    this.staff(me);
    const input = parse(opsMessageToRequestSchema, body);
    const msg = await this.prisma.message.findFirst({ where: { id: input.messageId, orgId: me.orgId }, include: { thread: true } });
    if (!msg) throw new NotFoundException('Message not found');
    // The person must see that thread (client threads: CM / leadership; ops threads: as above).
    const visible = OPS_TYPES.includes(msg.thread.type)
      ? await this.prisma.thread.findFirst({ where: { AND: [{ id: msg.threadId }, await this.visibleWhere(me)] }, select: { id: true } })
      : await this.prisma.thread.findFirst({ where: { AND: [{ id: msg.threadId }, await threadScope(me)] }, select: { id: true } });
    if (!visible) throw new NotFoundException('Message not found');
    const existing = await this.prisma.request.findFirst({ where: { sourceMessageId: msg.id } });
    if (existing) throw new BadRequestException('A request was already created from this message');
    // v59: an internal discussion with no client has no services to log a request against.
    if (!msg.thread.clientOrgId) throw new BadRequestException('This discussion is not linked to a client, so a request cannot be logged from it');
    const eng = await this.prisma.engagement.findFirst({ where: { id: input.engagementId, clientOrgId: msg.thread.clientOrgId, deletedAt: null }, include: { clientOrg: { select: { name: true } } } });
    if (!eng) throw new BadRequestException("Pick one of this client's services");
    if (!isLeadership(me) && eng.amId !== me.id) throw new ForbiddenException("Only the client's Client Manager can log requests for this service");
    const author = await this.prisma.user.findUnique({ where: { id: msg.authorId }, select: { type: true } });
    const [cal, sla] = await Promise.all([calendarFor(this.prisma, me.orgId), this.settings.get(me.orgId, 'sla')]);
    const minutes = sla.firstReplyMinutes[input.type] ?? SLA_FIRST_REPLY_MIN[input.type];
    const r = await this.prisma.request.create({
      data: {
        orgId: me.orgId,
        engagementId: eng.id,
        type: input.type,
        description: input.description,
        createdById: author?.type === 'client' ? msg.authorId : me.id,
        status: input.type === 'new_scope' ? 'scope_check' : 'received',
        slaDue: addWorkingMinutes(new Date(), minutes, cal),
        sourceMessageId: msg.id,
      },
    });
    await this.prisma.message.create({ data: { orgId: me.orgId, threadId: msg.threadId, authorId: me.id, body: `Logged as a ${input.type.replace('_', ' ')} request: /team/requests/${r.id}`, isInternal: true } });
    await this.audit.log(me, 'request.created_from_message', 'Request', r.id, undefined, { type: input.type, messageId: msg.id, threadId: msg.threadId }, ip);
    if (eng.amId && eng.amId !== me.id) await this.notifications.notify(me.orgId, [eng.amId], { kind: 'request_created', title: `New request for ${eng.clientOrg.name}`, body: input.description.slice(0, 140), link: `/team/requests/${r.id}`, critical: input.type === 'urgent' });
    return { id: r.id, href: `/team/requests/${r.id}`, message: 'Request created and linked to the message' };
  }

  // -------------------------------------------------------------------------
  // Announcements

  private assertAnnounce(me: Me) {
    if (!opsCanAnnounce(me)) throw new ForbiddenException('Only Founders and Branch Managers send announcements');
  }

  private async audience(orgId: string, audience: string, segment?: string | null): Promise<string[]> {
    if (audience === 'all_team') return (await this.prisma.user.findMany({ where: { orgId, type: 'staff', status: 'active', deletedAt: null }, select: { id: true } })).map((u) => u.id);
    if (audience === 'department') {
      if (!segment) return [];
      return (await this.prisma.user.findMany({ where: { orgId, type: 'staff', status: 'active', deletedAt: null, departmentId: segment }, select: { id: true } })).map((u) => u.id);
    }
    const clientWhere: Prisma.ClientOrgWhereInput = { orgId, deletedAt: null, archivedAt: null };
    if (audience === 'segment') {
      const [kind, value] = (segment ?? '').split(':');
      if (kind === 'service') clientWhere.engagements = { some: { deletedAt: null, archivedAt: null, status: { notIn: ['closed', 'pending_payment'] }, service: { key: value } } };
      else if (kind === 'health') clientWhere.health = value;
      else return [];
    }
    const rows = await this.prisma.clientUser.findMany({ where: { clientOrg: clientWhere, user: { deletedAt: null, status: 'active' } }, select: { userId: true } });
    return [...new Set(rows.map((r) => r.userId))];
  }

  async announcementOptions(me: Me): Promise<OpsAnnouncementOptions> {
    this.assertAnnounce(me);
    const [departments, services] = await Promise.all([
      this.prisma.department.findMany({ where: { orgId: me.orgId, deletedAt: null }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
      this.prisma.service.findMany({ where: { orgId: me.orgId }, select: { key: true, name: true }, orderBy: { name: 'asc' }, distinct: ['key'] }),
    ]);
    const counts: Record<string, number> = {
      all_clients: (await this.audience(me.orgId, 'all_clients')).length,
      all_team: (await this.audience(me.orgId, 'all_team')).length,
    };
    for (const d of departments) counts[`department:${d.id}`] = (await this.audience(me.orgId, 'department', d.id)).length;
    for (const s of services) counts[`service:${s.key}`] = (await this.audience(me.orgId, 'segment', `service:${s.key}`)).length;
    for (const h of ['green', 'amber', 'red']) counts[`health:${h}`] = (await this.audience(me.orgId, 'segment', `health:${h}`)).length;
    return { departments, services, counts };
  }

  async announcements(me: Me): Promise<OpsAnnouncementRow[]> {
    this.assertAnnounce(me);
    const rows = await this.prisma.opsAnnouncement.findMany({ where: { orgId: me.orgId }, orderBy: { createdAt: 'desc' }, take: 100 });
    const users = await this.prisma.user.findMany({ where: { id: { in: rows.map((r) => r.sentById) } }, select: { id: true, name: true } });
    return rows.map((r) => ({ id: r.id, title: r.title, body: r.body, audience: r.audience, segment: r.segment, channels: r.channels, recipientCount: r.recipientCount, sentBy: users.find((u) => u.id === r.sentById)?.name ?? 'Team', createdAt: r.createdAt.toISOString() }));
  }

  async announce(me: Me, body: unknown, ip?: string) {
    this.assertAnnounce(me);
    const input = parse(opsAnnouncementSchema, body);
    if (input.audience === 'department' && !(await this.prisma.department.findFirst({ where: { id: input.segment, orgId: me.orgId, deletedAt: null } }))) throw new BadRequestException('Pick a department');
    if (input.audience === 'segment' && !/^(service:[\w-]+|health:(green|amber|red))$/.test(input.segment ?? '')) throw new BadRequestException('Pick a client segment');
    const ids = (await this.audience(me.orgId, input.audience, input.segment)).filter((id) => id !== me.id);
    if (!ids.length) throw new BadRequestException('Nobody is in that audience yet');
    const toClients = input.audience === 'all_clients' || input.audience === 'segment';
    const link = toClients ? '/client' : '/team';
    if (input.channels.includes('in_app')) {
      await this.notifications.notify(me.orgId, ids, { kind: 'announcement', title: input.title, body: input.body, link, critical: true, forceEmail: input.channels.includes('email'), noEmail: !input.channels.includes('email') });
    } else {
      // Email only: straight to the outbox.
      const users = await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, email: true } });
      for (const u of users) {
        if (!u.email) continue;
        await this.email.send({ orgId: me.orgId, to: u.email, toName: u.name, toUserId: u.id, kind: 'announcement', subject: input.title, paragraphs: [`Hi ${u.name.split(' ')[0]},`, ...input.body.split(/\n{2,}/)], button: { label: 'Open BMU Hub', url: link } });
      }
    }
    const a = await this.prisma.opsAnnouncement.create({ data: { orgId: me.orgId, title: input.title, body: input.body, audience: input.audience, segment: input.segment ?? null, channels: input.channels, recipientCount: ids.length, sentById: me.id } });
    await this.audit.log(me, 'announcement.sent', 'Organisation', me.orgId, undefined, { announcementId: a.id, audience: input.audience, segment: input.segment, channels: input.channels, recipients: ids.length }, ip);
    return { id: a.id, recipientCount: ids.length, message: `Sent to ${ids.length} ${ids.length === 1 ? 'person' : 'people'}` };
  }
}
