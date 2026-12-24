import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  ANNOUNCEMENT_MAX_ACTIVE,
  ANNOUNCEMENT_MAX_ATTACHMENTS,
  ANNOUNCEMENT_MAX_LINKS,
  ANNOUNCEMENT_MAX_PINNED,
  AnnouncementAttachmentDisposition,
  AnnouncementAttachmentKind,
  AnnouncementAttachmentUrlResponse,
  AnnouncementAttachmentView,
  AnnouncementLink,
  AnnouncementLinkSchema,
  AnnouncementReadEntry,
  AnnouncementReadsDetailResponse,
  AnnouncementTargetScope,
  AnnouncementUnreadEntry,
  ApprovalStatus,
  MediaAssetStatus,
  StudentAnnouncementListResponse,
  StudentAnnouncementReadResponse,
  StudentAnnouncementUnreadCountResponse,
  StudentAnnouncementView,
  TeacherAnnouncementListResponse,
  TeacherAnnouncementView,
  isValidAnnouncementLinkUrl,
} from '@upward-english/shared';
import { PrismaService } from '../prisma/prisma.service';
import { FeatureFlagsService } from '../feature-flags/feature-flags.service';
import { AnnouncementAttachmentsService } from './announcement-attachments.service';
import {
  CreateAnnouncementDto,
  ListAnnouncementsQueryDto,
  ListStudentAnnouncementsQueryDto,
  UpdateAnnouncementDto,
} from './dto/announcements.dto';

function isUuidV4(val: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(val);
}

function getErrorCode(err: unknown): string | undefined {
  if (typeof err === 'object' && err !== null && 'code' in err && typeof err.code === 'string') {
    return err.code;
  }
  return undefined;
}

function parseStoredLinks(raw: unknown): AnnouncementLink[] {
  const parsed = AnnouncementLinkSchema.array().safeParse(raw);
  return parsed.success ? parsed.data : [];
}

function normalizeTitle(title: string | null | undefined): string | null {
  if (title === undefined || title === null) return null;
  const trimmed = title.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeAndValidateLinks(
  links: Array<{ url: string; label?: string }> | undefined,
): AnnouncementLink[] {
  if (!links) return [];
  if (links.length > ANNOUNCEMENT_MAX_LINKS) {
    throw new UnprocessableEntityException({
      statusCode: 422,
      code: 'ANNOUNCEMENT_LINKS_LIMIT',
      message: `Puedes agregar hasta ${ANNOUNCEMENT_MAX_LINKS} enlaces por aviso.`,
    });
  }
  const normalized: AnnouncementLink[] = [];
  for (const link of links) {
    const url = link.url.trim();
    if (!isValidAnnouncementLinkUrl(url)) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Usa un enlace válido que comience con http:// o https://',
      });
    }
    const label = link.label?.trim();
    normalized.push(label ? { url, label } : { url });
  }
  return normalized;
}

function deduplicateIds(ids: string[] | undefined): string[] {
  if (!ids || ids.length === 0) return [];
  return Array.from(new Set(ids));
}

function validateAttachmentLimit(attachmentIds: string[] | undefined): string[] {
  const deduped = deduplicateIds(attachmentIds);
  if (deduped.length > ANNOUNCEMENT_MAX_ATTACHMENTS) {
    throw new UnprocessableEntityException({
      statusCode: 422,
      code: 'ANNOUNCEMENT_ATTACHMENTS_LIMIT',
      message: `Puedes adjuntar hasta ${ANNOUNCEMENT_MAX_ATTACHMENTS} archivos por aviso.`,
    });
  }
  return deduped;
}

interface AnnouncementWithRelations {
  id: string;
  organization_id: string;
  created_by: string;
  title: string | null;
  body: string;
  target_scope: AnnouncementTargetScope;
  links: unknown;
  is_pinned: boolean;
  pinned_at: Date | null;
  edited_at: Date | null;
  created_at: Date;
  updated_at: Date;
  creator: { name: string };
  target_groups: Array<{ group_id: string; group: { id: string; name: string } }>;
  target_students: Array<{
    student_id: string;
    student: {
      id: string;
      user: { name: string };
      memberships: Array<{ group: { name: string } }>;
    };
  }>;
  attachments: Array<{
    id: string;
    kind: AnnouncementAttachmentKind;
    original_filename: string;
    key: string;
    mime_type: string;
    size_bytes: bigint;
    width: number | null;
    height: number | null;
    status: MediaAssetStatus;
  }>;
  reads: Array<{
    student_id: string;
    read_at: Date;
  }>;
}

interface ApprovedRecipientInfo {
  id: string;
  name: string;
  groupId: string | null;
  groupName: string | null;
}

const ANNOUNCEMENT_INCLUDE = {
  creator: { select: { name: true } },
  target_groups: {
    select: {
      group_id: true,
      group: { select: { id: true, name: true } },
    },
  },
  target_students: {
    select: {
      student_id: true,
      student: {
        select: {
          id: true,
          user: { select: { name: true } },
          memberships: {
            where: { left_at: null },
            select: { group: { select: { name: true } } },
            take: 1,
          },
        },
      },
    },
  },
  attachments: {
    where: { status: MediaAssetStatus.ready },
    orderBy: { created_at: 'asc' },
    select: {
      id: true,
      kind: true,
      original_filename: true,
      key: true,
      mime_type: true,
      size_bytes: true,
      width: true,
      height: true,
      status: true,
    },
  },
  reads: {
    select: {
      student_id: true,
      read_at: true,
    },
  },
} satisfies Prisma.AnnouncementInclude;

@Injectable()
export class AnnouncementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly featureFlagsService: FeatureFlagsService,
    private readonly attachmentsService: AnnouncementAttachmentsService,
  ) {}

  private async lockOrganization(
    tx: Prisma.TransactionClient,
    organizationId: string,
  ): Promise<void> {
    if (typeof tx.$queryRaw === 'function') {
      // guardrails-ignore G-A06: Bloqueo transaccional de organización para límites atómicos de 500 avisos y 3 fijados
      await tx.$queryRaw`
        SELECT id FROM organizations
        WHERE id = ${organizationId}::uuid
        FOR UPDATE
      `;
    }
  }

  private async validateTargetReferences(
    tx: Prisma.TransactionClient,
    organizationId: string,
    targetScope: AnnouncementTargetScope,
    groupIds: string[],
    studentIds: string[],
  ): Promise<void> {
    if (targetScope === AnnouncementTargetScope.all) {
      return;
    }

    if (groupIds.length === 0 && studentIds.length === 0) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        code: 'ANNOUNCEMENT_RECIPIENTS_REQUIRED',
        message: 'Selecciona al menos un grupo o un alumno.',
      });
    }

    if (groupIds.length > 0) {
      const groups = await tx.group.findMany({
        where: {
          organization_id: organizationId,
          id: { in: groupIds },
        },
        select: { id: true },
      });
      if (groups.length !== groupIds.length) {
        throw new NotFoundException({
          statusCode: 404,
          code: 'NOT_FOUND',
          message: 'Uno o más grupos no existen en la organización.',
        });
      }
    }

    if (studentIds.length > 0) {
      const students = await tx.student.findMany({
        where: {
          organization_id: organizationId,
          id: { in: studentIds },
        },
        select: { id: true, approval_status: true },
      });
      if (students.length !== studentIds.length) {
        throw new NotFoundException({
          statusCode: 404,
          code: 'NOT_FOUND',
          message: 'Uno o más alumnos no existen en la organización.',
        });
      }
      const hasPending = students.some(
        (s) => s.approval_status !== ApprovalStatus.approved,
      );
      if (hasPending) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          message: 'Solo puedes dirigir avisos a alumnos aprobados.',
        });
      }
    }
  }

  private async validateAttachmentsOwnership(
    tx: Prisma.TransactionClient,
    organizationId: string,
    attachmentIds: string[],
    currentAnnouncementId?: string,
  ): Promise<void> {
    if (attachmentIds.length === 0) return;

    const assets = await tx.announcementAttachment.findMany({
      where: {
        organization_id: organizationId,
        id: { in: attachmentIds },
      },
      select: {
        id: true,
        status: true,
        announcement_id: true,
      },
    });

    if (assets.length !== attachmentIds.length) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        code: 'INVALID_ATTACHMENT_REFERENCE',
        message: 'Uno o más adjuntos no existen o no pertenecen a tu organización.',
      });
    }

    for (const asset of assets) {
      const belongsHere =
        currentAnnouncementId !== undefined &&
        asset.announcement_id === currentAnnouncementId;
      const isFree = asset.announcement_id === null;
      if (asset.status !== MediaAssetStatus.ready || (!isFree && !belongsHere)) {
        throw new UnprocessableEntityException({
          statusCode: 422,
          code: 'INVALID_ATTACHMENT_REFERENCE',
          message: 'Uno o más adjuntos no están disponibles o ya pertenecen a otro aviso.',
        });
      }
    }
  }

  private async loadApprovedRecipients(
    organizationId: string,
  ): Promise<ApprovedRecipientInfo[]> {
    const students = await this.prisma.student.findMany({
      where: {
        organization_id: organizationId,
        approval_status: ApprovalStatus.approved,
      },
      select: {
        id: true,
        user: { select: { name: true } },
        memberships: {
          where: { left_at: null },
          select: {
            group_id: true,
            group: { select: { name: true } },
          },
          take: 1,
        },
      },
    });

    return students.map((s) => ({
      id: s.id,
      name: s.user.name,
      groupId: s.memberships[0]?.group_id ?? null,
      groupName: s.memberships[0]?.group.name ?? null,
    }));
  }

  private computeRecipientsForAnnouncement(
    announcement: AnnouncementWithRelations,
    allApproved: ApprovedRecipientInfo[],
  ): ApprovedRecipientInfo[] {
    if (announcement.target_scope === AnnouncementTargetScope.all) {
      return allApproved;
    }

    const groupIdSet = new Set(announcement.target_groups.map((g) => g.group_id));
    const studentIdSet = new Set(announcement.target_students.map((s) => s.student_id));
    return allApproved.filter(
      (student) =>
        studentIdSet.has(student.id) ||
        (student.groupId !== null && groupIdSet.has(student.groupId)),
    );
  }

  private async mapAttachments(
    attachments: AnnouncementWithRelations['attachments'],
  ): Promise<AnnouncementAttachmentView[]> {
    return Promise.all(
      attachments.map(async (att) => ({
        id: att.id,
        kind: att.kind,
        originalFilename: att.original_filename,
        mimeType: att.mime_type,
        sizeBytes: Number(att.size_bytes),
        width: att.width ?? null,
        height: att.height ?? null,
        previewUrl:
          att.kind === AnnouncementAttachmentKind.image
            ? await this.attachmentsService.signImagePreviewUrl(att)
            : null,
      })),
    );
  }

  private async toTeacherView(
    announcement: AnnouncementWithRelations,
    allApproved: ApprovedRecipientInfo[],
  ): Promise<TeacherAnnouncementView> {
    const recipients = this.computeRecipientsForAnnouncement(announcement, allApproved);
    const recipientIds = new Set(recipients.map((r) => r.id));
    const readCount = announcement.reads.filter((r) => recipientIds.has(r.student_id)).length;
    const attachments = await this.mapAttachments(announcement.attachments);

    return {
      id: announcement.id,
      title: announcement.title,
      body: announcement.body,
      targetScope: announcement.target_scope,
      targetGroups: announcement.target_groups.map((g) => ({
        id: g.group.id,
        name: g.group.name,
      })),
      targetStudents: announcement.target_students.map((s) => ({
        id: s.student.id,
        name: s.student.user.name,
        groupName: s.student.memberships[0]?.group.name ?? null,
      })),
      links: parseStoredLinks(announcement.links),
      attachments,
      isPinned: announcement.is_pinned,
      // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
      pinnedAt: announcement.pinned_at ? announcement.pinned_at.toISOString() : null,
      // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
      editedAt: announcement.edited_at ? announcement.edited_at.toISOString() : null,
      // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
      createdAt: announcement.created_at.toISOString(),
      // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
      updatedAt: announcement.updated_at.toISOString(),
      readCount,
      totalRecipientsCount: recipients.length,
    };
  }

  async listForTeacher(
    organizationId: string,
    query?: ListAnnouncementsQueryDto,
  ): Promise<TeacherAnnouncementListResponse> {
    const offset = query?.offset ?? 0;
    const limit = Math.min(Math.max(query?.limit ?? 20, 1), 50);

    const where: Prisma.AnnouncementWhereInput = {
      organization_id: organizationId,
    };

    if (query?.pinnedOnly) {
      where.is_pinned = true;
    }

    if (query?.groupId === 'all') {
      where.target_scope = AnnouncementTargetScope.all;
    } else if (query?.groupId) {
      if (!isUuidV4(query.groupId)) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          message: 'groupId debe ser un UUID v4 válido o "all"',
        });
      }
      where.target_groups = {
        some: {
          organization_id: organizationId,
          group_id: query.groupId,
        },
      };
    }

    const [total, pinnedCount, rows, allApproved] = await Promise.all([
      this.prisma.announcement.count({ where }),
      this.prisma.announcement.count({
        where: { organization_id: organizationId, is_pinned: true },
      }),
      this.prisma.announcement.findMany({
        where,
        include: ANNOUNCEMENT_INCLUDE,
        orderBy: [
          { is_pinned: 'desc' },
          { pinned_at: { sort: 'desc', nulls: 'last' } },
          { created_at: 'desc' },
        ],
        skip: offset,
        take: limit,
      }),
      this.loadApprovedRecipients(organizationId),
    ]);

    const items = await Promise.all(
      rows.map((row) => this.toTeacherView(row, allApproved)),
    );

    return {
      items,
      total,
      pinnedCount,
      maxPinned: ANNOUNCEMENT_MAX_PINNED,
      maxAnnouncements: ANNOUNCEMENT_MAX_ACTIVE,
    };
  }

  async getForTeacher(
    organizationId: string,
    id: string,
  ): Promise<TeacherAnnouncementView> {
    const [row, allApproved] = await Promise.all([
      this.prisma.announcement.findFirst({
        where: { id, organization_id: organizationId },
        include: ANNOUNCEMENT_INCLUDE,
      }),
      this.loadApprovedRecipients(organizationId),
    ]);

    if (!row) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'ANNOUNCEMENT_NOT_FOUND',
        message: 'Aviso no encontrado',
      });
    }

    return this.toTeacherView(row, allApproved);
  }

  async create(
    organizationId: string,
    userId: string,
    dto: CreateAnnouncementDto,
  ): Promise<TeacherAnnouncementView> {
    const links = normalizeAndValidateLinks(dto.links);
    const attachmentIds = validateAttachmentLimit(dto.attachmentIds);
    const groupIds =
      dto.targetScope === AnnouncementTargetScope.targeted
        ? deduplicateIds(dto.groupIds)
        : [];
    const studentIds =
      dto.targetScope === AnnouncementTargetScope.targeted
        ? deduplicateIds(dto.studentIds)
        : [];
    const isPinned = Boolean(dto.isPinned);

    const created = await this.prisma.$transaction(async (tx) => {
      await this.lockOrganization(tx, organizationId);

      const activeCount = await tx.announcement.count({
        where: { organization_id: organizationId },
      });
      if (activeCount >= ANNOUNCEMENT_MAX_ACTIVE) {
        throw new ConflictException({
          statusCode: 409,
          code: 'ANNOUNCEMENT_LIMIT_REACHED',
          message: `Alcanzaste el límite de ${ANNOUNCEMENT_MAX_ACTIVE} avisos activos.`,
        });
      }

      if (isPinned) {
        const pinnedCount = await tx.announcement.count({
          where: { organization_id: organizationId, is_pinned: true },
        });
        if (pinnedCount >= ANNOUNCEMENT_MAX_PINNED) {
          throw new ConflictException({
            statusCode: 409,
            code: 'ANNOUNCEMENT_PIN_LIMIT_REACHED',
            message: `Ya tienes ${ANNOUNCEMENT_MAX_PINNED} avisos fijados. Quita el fijado de uno para fijar este.`,
          });
        }
      }

      await this.validateTargetReferences(
        tx,
        organizationId,
        dto.targetScope,
        groupIds,
        studentIds,
      );
      await this.validateAttachmentsOwnership(tx, organizationId, attachmentIds);

      const now = new Date();
      const announcement = await tx.announcement.create({
        data: {
          organization_id: organizationId,
          created_by: userId,
          title: normalizeTitle(dto.title),
          body: dto.body.trim(),
          target_scope: dto.targetScope,
          links,
          is_pinned: isPinned,
          pinned_at: isPinned ? now : null,
        },
      });

      if (groupIds.length > 0) {
        await tx.announcementGroup.createMany({
          data: groupIds.map((groupId) => ({
            organization_id: organizationId,
            announcement_id: announcement.id,
            group_id: groupId,
          })),
        });
      }

      if (studentIds.length > 0) {
        await tx.announcementStudent.createMany({
          data: studentIds.map((studentId) => ({
            organization_id: organizationId,
            announcement_id: announcement.id,
            student_id: studentId,
          })),
        });
      }

      if (attachmentIds.length > 0) {
        await tx.announcementAttachment.updateMany({
          where: {
            organization_id: organizationId,
            id: { in: attachmentIds },
            announcement_id: null,
            status: MediaAssetStatus.ready,
          },
          data: {
            announcement_id: announcement.id,
          },
        });
      }

      return tx.announcement.findFirstOrThrow({
        where: { id: announcement.id, organization_id: organizationId },
        include: ANNOUNCEMENT_INCLUDE,
      });
    });

    const allApproved = await this.loadApprovedRecipients(organizationId);
    return this.toTeacherView(created, allApproved);
  }

  async update(
    organizationId: string,
    id: string,
    dto: UpdateAnnouncementDto,
  ): Promise<TeacherAnnouncementView> {
    const links = dto.links !== undefined ? normalizeAndValidateLinks(dto.links) : undefined;
    const attachmentIds =
      dto.attachmentIds !== undefined ? validateAttachmentLimit(dto.attachmentIds) : undefined;

    let detachedAttachments: Array<{ id: string; key: string }> = [];

    const updated = await this.prisma.$transaction(async (tx) => {
      if (dto.isPinned !== undefined) {
        await this.lockOrganization(tx, organizationId);
      }

      const existing = await tx.announcement.findFirst({
        where: { id, organization_id: organizationId },
        include: {
          target_groups: { select: { group_id: true } },
          target_students: { select: { student_id: true } },
          attachments: { select: { id: true, key: true } },
        },
      });

      if (!existing) {
        throw new NotFoundException({
          statusCode: 404,
          code: 'ANNOUNCEMENT_NOT_FOUND',
          message: 'Aviso no encontrado',
        });
      }

      const nextScope = dto.targetScope ?? existing.target_scope;
      const shouldUpdateTargets =
        dto.targetScope !== undefined ||
        dto.groupIds !== undefined ||
        dto.studentIds !== undefined;

      const nextGroupIds =
        nextScope === AnnouncementTargetScope.targeted
          ? deduplicateIds(
              dto.groupIds !== undefined
                ? dto.groupIds
                : existing.target_groups.map((g) => g.group_id),
            )
          : [];
      const nextStudentIds =
        nextScope === AnnouncementTargetScope.targeted
          ? deduplicateIds(
              dto.studentIds !== undefined
                ? dto.studentIds
                : existing.target_students.map((s) => s.student_id),
            )
          : [];

      if (shouldUpdateTargets) {
        await this.validateTargetReferences(
          tx,
          organizationId,
          nextScope,
          nextGroupIds,
          nextStudentIds,
        );
      }

      const now = new Date();
      let nextIsPinned = existing.is_pinned;
      let nextPinnedAt = existing.pinned_at;

      if (dto.isPinned !== undefined && dto.isPinned !== existing.is_pinned) {
        if (dto.isPinned) {
          const pinnedCount = await tx.announcement.count({
            where: {
              organization_id: organizationId,
              is_pinned: true,
              id: { not: existing.id },
            },
          });
          if (pinnedCount >= ANNOUNCEMENT_MAX_PINNED) {
            throw new ConflictException({
              statusCode: 409,
              code: 'ANNOUNCEMENT_PIN_LIMIT_REACHED',
              message: `Ya tienes ${ANNOUNCEMENT_MAX_PINNED} avisos fijados. Quita el fijado de uno para fijar este.`,
            });
          }
          nextIsPinned = true;
          nextPinnedAt = now;
        } else {
          nextIsPinned = false;
          nextPinnedAt = null;
        }
      }

      if (attachmentIds !== undefined) {
        await this.validateAttachmentsOwnership(
          tx,
          organizationId,
          attachmentIds,
          existing.id,
        );
        const keepSet = new Set(attachmentIds);
        detachedAttachments = existing.attachments.filter((a) => !keepSet.has(a.id));

        if (detachedAttachments.length > 0) {
          await tx.announcementAttachment.updateMany({
            where: {
              organization_id: organizationId,
              id: { in: detachedAttachments.map((a) => a.id) },
            },
            data: {
              announcement_id: null,
              status: MediaAssetStatus.pending_delete,
            },
          });
        }

        if (attachmentIds.length > 0) {
          await tx.announcementAttachment.updateMany({
            where: {
              organization_id: organizationId,
              id: { in: attachmentIds },
              status: MediaAssetStatus.ready,
            },
            data: {
              announcement_id: existing.id,
            },
          });
        }
      }

      if (shouldUpdateTargets) {
        await tx.announcementGroup.deleteMany({
          where: { organization_id: organizationId, announcement_id: existing.id },
        });
        await tx.announcementStudent.deleteMany({
          where: { organization_id: organizationId, announcement_id: existing.id },
        });
        if (nextGroupIds.length > 0) {
          await tx.announcementGroup.createMany({
            data: nextGroupIds.map((groupId) => ({
              organization_id: organizationId,
              announcement_id: existing.id,
              group_id: groupId,
            })),
          });
        }
        if (nextStudentIds.length > 0) {
          await tx.announcementStudent.createMany({
            data: nextStudentIds.map((studentId) => ({
              organization_id: organizationId,
              announcement_id: existing.id,
              student_id: studentId,
            })),
          });
        }
      }

      const data: Prisma.AnnouncementUpdateInput = {
        edited_at: now,
        is_pinned: nextIsPinned,
        pinned_at: nextPinnedAt,
      };
      if (dto.title !== undefined) data.title = normalizeTitle(dto.title);
      if (dto.body !== undefined) data.body = dto.body.trim();
      if (dto.targetScope !== undefined) data.target_scope = dto.targetScope;
      if (links !== undefined) data.links = links;

      await tx.announcement.update({
        where: { id: existing.id, organization_id: organizationId },
        data,
      });

      return tx.announcement.findFirstOrThrow({
        where: { id: existing.id, organization_id: organizationId },
        include: ANNOUNCEMENT_INCLUDE,
      });
    });

    for (const att of detachedAttachments) {
      await this.attachmentsService.deleteObjectBestEffort(
        organizationId,
        att.id,
        att.key,
      );
    }

    const allApproved = await this.loadApprovedRecipients(organizationId);
    return this.toTeacherView(updated, allApproved);
  }

  async togglePin(
    organizationId: string,
    id: string,
    isPinned: boolean,
  ): Promise<TeacherAnnouncementView> {
    const updated = await this.prisma.$transaction(async (tx) => {
      await this.lockOrganization(tx, organizationId);

      const existing = await tx.announcement.findFirst({
        where: { id, organization_id: organizationId },
        select: { id: true, is_pinned: true, pinned_at: true },
      });

      if (!existing) {
        throw new NotFoundException({
          statusCode: 404,
          code: 'ANNOUNCEMENT_NOT_FOUND',
          message: 'Aviso no encontrado',
        });
      }

      if (isPinned && !existing.is_pinned) {
        const pinnedCount = await tx.announcement.count({
          where: {
            organization_id: organizationId,
            is_pinned: true,
            id: { not: existing.id },
          },
        });
        if (pinnedCount >= ANNOUNCEMENT_MAX_PINNED) {
          throw new ConflictException({
            statusCode: 409,
            code: 'ANNOUNCEMENT_PIN_LIMIT_REACHED',
            message: `Ya tienes ${ANNOUNCEMENT_MAX_PINNED} avisos fijados. Quita el fijado de uno para fijar este.`,
          });
        }
      }

      await tx.announcement.update({
        where: { id: existing.id, organization_id: organizationId },
        data: {
          is_pinned: isPinned,
          pinned_at: isPinned ? (existing.is_pinned && existing.pinned_at ? existing.pinned_at : new Date()) : null,
        },
      });

      return tx.announcement.findFirstOrThrow({
        where: { id: existing.id, organization_id: organizationId },
        include: ANNOUNCEMENT_INCLUDE,
      });
    });

    const allApproved = await this.loadApprovedRecipients(organizationId);
    return this.toTeacherView(updated, allApproved);
  }

  async remove(organizationId: string, id: string): Promise<void> {
    const existing = await this.prisma.announcement.findFirst({
      where: { id, organization_id: organizationId },
      select: {
        id: true,
        attachments: {
          select: { id: true, key: true },
        },
      },
    });

    if (!existing) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'ANNOUNCEMENT_NOT_FOUND',
        message: 'Aviso no encontrado',
      });
    }

    for (const att of existing.attachments) {
      await this.attachmentsService.deleteObjectBestEffort(
        organizationId,
        att.id,
        att.key,
      );
    }

    await this.prisma.announcement.deleteMany({
      where: { id: existing.id, organization_id: organizationId },
    });
  }

  async getReadsDetail(
    organizationId: string,
    id: string,
  ): Promise<AnnouncementReadsDetailResponse> {
    const [row, allApproved] = await Promise.all([
      this.prisma.announcement.findFirst({
        where: { id, organization_id: organizationId },
        include: ANNOUNCEMENT_INCLUDE,
      }),
      this.loadApprovedRecipients(organizationId),
    ]);

    if (!row) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'ANNOUNCEMENT_NOT_FOUND',
        message: 'Aviso no encontrado',
      });
    }

    const recipients = this.computeRecipientsForAnnouncement(row, allApproved);
    const readMap = new Map(row.reads.map((r) => [r.student_id, r.read_at]));
    const readBy: AnnouncementReadEntry[] = [];
    const unreadBy: AnnouncementUnreadEntry[] = [];

    for (const recipient of recipients) {
      const readAt = readMap.get(recipient.id);
      if (readAt) {
        readBy.push({
          studentId: recipient.id,
          studentName: recipient.name,
          groupName: recipient.groupName,
          // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
          readAt: readAt.toISOString(),
        });
      } else {
        unreadBy.push({
          studentId: recipient.id,
          studentName: recipient.name,
          groupName: recipient.groupName,
        });
      }
    }

    readBy.sort((a, b) => a.studentName.localeCompare(b.studentName, 'es'));
    unreadBy.sort((a, b) => a.studentName.localeCompare(b.studentName, 'es'));

    return {
      announcementId: row.id,
      readCount: readBy.length,
      totalRecipientsCount: recipients.length,
      readBy,
      unreadBy,
    };
  }

  async getTeacherAttachmentUrl(
    organizationId: string,
    announcementId: string,
    attachmentId: string,
    disposition: AnnouncementAttachmentDisposition = 'inline',
  ): Promise<AnnouncementAttachmentUrlResponse> {
    const attachment = await this.prisma.announcementAttachment.findFirst({
      where: {
        id: attachmentId,
        organization_id: organizationId,
        announcement_id: announcementId,
        status: MediaAssetStatus.ready,
      },
      select: {
        id: true,
        key: true,
        kind: true,
        original_filename: true,
        mime_type: true,
      },
    });

    if (!attachment) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'ANNOUNCEMENT_NOT_FOUND',
        message: 'Adjunto no encontrado',
      });
    }

    return this.attachmentsService.signDeliveryUrl(attachment, disposition);
  }

  private async ensureStudentAccess(
    organizationId: string,
    userId: string,
  ): Promise<{ studentId: string; activeGroupId: string | null }> {
    const isEnabled = await this.featureFlagsService.isFeatureEnabled(
      organizationId,
      'announcements',
    );
    if (!isEnabled) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'ANNOUNCEMENTS_DISABLED',
        message: 'La sección de avisos no está disponible en este momento.',
      });
    }

    const student = await this.prisma.student.findFirst({
      where: {
        organization_id: organizationId,
        OR: [{ user_id: userId }, { id: userId }],
      },
      select: {
        id: true,
        approval_status: true,
        memberships: {
          where: { left_at: null },
          select: { group_id: true },
          take: 1,
        },
      },
    });

    if (!student || student.approval_status !== ApprovalStatus.approved) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'FORBIDDEN',
        message: 'No tienes acceso a esta sección.',
      });
    }

    return {
      studentId: student.id,
      activeGroupId: student.memberships[0]?.group_id ?? null,
    };
  }

  private buildStudentVisibilityWhere(
    organizationId: string,
    studentId: string,
    activeGroupId: string | null,
  ): Prisma.AnnouncementWhereInput {
    return {
      organization_id: organizationId,
      OR: [
        { target_scope: AnnouncementTargetScope.all },
        {
          target_students: {
            some: {
              organization_id: organizationId,
              student_id: studentId,
            },
          },
        },
        ...(activeGroupId
          ? [
              {
                target_groups: {
                  some: {
                    organization_id: organizationId,
                    group_id: activeGroupId,
                  },
                },
              },
            ]
          : []),
      ],
    };
  }

  async listForStudent(
    organizationId: string,
    userId: string,
    query?: ListStudentAnnouncementsQueryDto,
  ): Promise<StudentAnnouncementListResponse> {
    const { studentId, activeGroupId } = await this.ensureStudentAccess(
      organizationId,
      userId,
    );
    const offset = query?.offset ?? 0;
    const limit = Math.min(Math.max(query?.limit ?? 20, 1), 50);
    const where = this.buildStudentVisibilityWhere(
      organizationId,
      studentId,
      activeGroupId,
    );

    const [total, unreadCount, rows] = await Promise.all([
      this.prisma.announcement.count({ where }),
      this.prisma.announcement.count({
        where: {
          ...where,
          reads: {
            none: {
              organization_id: organizationId,
              student_id: studentId,
            },
          },
        },
      }),
      this.prisma.announcement.findMany({
        where: { ...where, organization_id: organizationId },
        orderBy: [
          { is_pinned: 'desc' },
          { pinned_at: { sort: 'desc', nulls: 'last' } },
          { created_at: 'desc' },
        ],
        skip: offset,
        take: limit,
        select: {
          id: true,
          title: true,
          body: true,
          links: true,
          is_pinned: true,
          pinned_at: true,
          edited_at: true,
          created_at: true,
          creator: { select: { name: true } },
          attachments: {
            where: { status: MediaAssetStatus.ready },
            orderBy: { created_at: 'asc' },
            select: {
              id: true,
              kind: true,
              original_filename: true,
              key: true,
              mime_type: true,
              size_bytes: true,
              width: true,
              height: true,
              status: true,
            },
          },
          reads: {
            where: {
              organization_id: organizationId,
              student_id: studentId,
            },
            select: { read_at: true },
            take: 1,
          },
        },
      }),
    ]);

    const items: StudentAnnouncementView[] = await Promise.all(
      rows.map(async (row) => {
        const readAt = row.reads[0]?.read_at ?? null;
        return {
          id: row.id,
          title: row.title,
          body: row.body,
          authorName: row.creator.name,
          links: parseStoredLinks(row.links),
          attachments: await this.mapAttachments(row.attachments),
          isPinned: row.is_pinned,
          // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
          pinnedAt: row.pinned_at ? row.pinned_at.toISOString() : null,
          // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
          editedAt: row.edited_at ? row.edited_at.toISOString() : null,
          // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
          createdAt: row.created_at.toISOString(),
          isRead: readAt !== null,
          // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
          readAt: readAt ? readAt.toISOString() : null,
        };
      }),
    );

    return { items, total, unreadCount };
  }

  async getUnreadCount(
    organizationId: string,
    userId: string,
  ): Promise<StudentAnnouncementUnreadCountResponse> {
    const { studentId, activeGroupId } = await this.ensureStudentAccess(
      organizationId,
      userId,
    );
    const where = this.buildStudentVisibilityWhere(
      organizationId,
      studentId,
      activeGroupId,
    );

    const unreadCount = await this.prisma.announcement.count({
      where: {
        ...where,
        reads: {
          none: {
            organization_id: organizationId,
            student_id: studentId,
          },
        },
      },
    });

    return { unreadCount };
  }

  async markAsRead(
    organizationId: string,
    userId: string,
    announcementId: string,
  ): Promise<StudentAnnouncementReadResponse> {
    const { studentId, activeGroupId } = await this.ensureStudentAccess(
      organizationId,
      userId,
    );
    const visibilityWhere = this.buildStudentVisibilityWhere(
      organizationId,
      studentId,
      activeGroupId,
    );

    const visible = await this.prisma.announcement.findFirst({
      where: {
        ...visibilityWhere,
        id: announcementId,
        organization_id: organizationId,
      },
      select: { id: true },
    });

    if (!visible) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'ANNOUNCEMENT_NOT_FOUND',
        message: 'Aviso no encontrado',
      });
    }

    const existing = await this.prisma.announcementRead.findFirst({
      where: {
        organization_id: organizationId,
        announcement_id: announcementId,
        student_id: studentId,
      },
      select: { read_at: true },
    });

    if (existing) {
      return {
        announcementId,
        // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
        readAt: existing.read_at.toISOString(),
      };
    }

    try {
      const created = await this.prisma.announcementRead.create({
        data: {
          organization_id: organizationId,
          announcement_id: announcementId,
          student_id: studentId,
        },
        select: { read_at: true },
      });
      return {
        announcementId,
        // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
        readAt: created.read_at.toISOString(),
      };
    } catch (err: unknown) {
      if (getErrorCode(err) === 'P2002') {
        const retry = await this.prisma.announcementRead.findFirstOrThrow({
          where: {
            organization_id: organizationId,
            announcement_id: announcementId,
            student_id: studentId,
          },
          select: { read_at: true },
        });
        return {
          announcementId,
          // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
          readAt: retry.read_at.toISOString(),
        };
      }
      throw err;
    }
  }

  async getStudentAttachmentUrl(
    organizationId: string,
    userId: string,
    announcementId: string,
    attachmentId: string,
    disposition: AnnouncementAttachmentDisposition = 'inline',
  ): Promise<AnnouncementAttachmentUrlResponse> {
    const { studentId, activeGroupId } = await this.ensureStudentAccess(
      organizationId,
      userId,
    );
    const visibilityWhere = this.buildStudentVisibilityWhere(
      organizationId,
      studentId,
      activeGroupId,
    );

    const visible = await this.prisma.announcement.findFirst({
      where: {
        ...visibilityWhere,
        id: announcementId,
        organization_id: organizationId,
      },
      select: { id: true },
    });

    if (!visible) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'ANNOUNCEMENT_NOT_FOUND',
        message: 'Aviso no encontrado',
      });
    }

    const attachment = await this.prisma.announcementAttachment.findFirst({
      where: {
        id: attachmentId,
        organization_id: organizationId,
        announcement_id: announcementId,
        status: MediaAssetStatus.ready,
      },
      select: {
        id: true,
        key: true,
        kind: true,
        original_filename: true,
        mime_type: true,
      },
    });

    if (!attachment) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'ANNOUNCEMENT_NOT_FOUND',
        message: 'Aviso no encontrado',
      });
    }

    return this.attachmentsService.signDeliveryUrl(attachment, disposition);
  }
}
