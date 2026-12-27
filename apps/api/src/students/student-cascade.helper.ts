import { Logger, NotFoundException } from '@nestjs/common';
import {
  AgeSegment,
  ApprovalStatus,
  Level,
  MediaAssetStatus,
  StudentView,
} from '@upward-english/shared';
import { PrismaService } from '../prisma/prisma.service';
import { MediaService } from '../media/media.service';

export function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

export function mapStudentToView(student: {
  id: string;
  user_id: string;
  birth_date: Date;
  level: Level | null;
  age_segment: AgeSegment;
  can_switch_interface: boolean;
  approval_status: ApprovalStatus;
  guardian_name: string | null;
  guardian_contact: string | null;
  guardian_email?: string | null;
  guardian_summary_enabled?: boolean;
  guardian_summary_unsubscribed_at?: Date | null;
  user: {
    name: string;
    email: string;
    locked_until: Date | null;
  };
  memberships?: Array<{ group_id: string; left_at: Date | null }>;
}): StudentView {
  const bDate = student.birth_date;
  const birthDateStr = `${bDate.getUTCFullYear()}-${String(bDate.getUTCMonth() + 1).padStart(2, '0')}-${String(bDate.getUTCDate()).padStart(2, '0')}`;
  const activeMembership = student.memberships?.find((m) => m.left_at === null);

  return {
    id: student.id,
    userId: student.user_id,
    name: student.user.name,
    email: student.user.email,
    birthDate: birthDateStr,
    level: student.level,
    ageSegment: student.age_segment,
    canSwitchInterface: student.can_switch_interface,
    approvalStatus: student.approval_status,
    guardianName: student.guardian_name,
    guardianContact: student.guardian_contact,
    guardianEmail: student.guardian_email ?? null,
    guardianSummaryEnabled: Boolean(student.guardian_summary_enabled),
    guardianSummaryUnsubscribedAt: student.guardian_summary_unsubscribed_at
      ? student.guardian_summary_unsubscribed_at.toISOString()
      : null,
    groupId: activeMembership ? activeMembership.group_id : null,
    lockedUntil: student.user.locked_until ? student.user.locked_until.toISOString() : null,
  };
}

export async function executeStudentDeleteCascade(options: {
  prisma: PrismaService;
  mediaService?: MediaService;
  logger: Logger;
  organizationId: string;
  studentId: string;
}): Promise<void> {
  const { prisma, mediaService, logger, organizationId, studentId } = options;

  const student = await prisma.student.findFirst({
    where: { id: studentId, organization_id: organizationId },
    include: {
      user: { select: { id: true, name: true, email: true, locked_until: true } },
      memberships: { select: { id: true, group_id: true, joined_at: true, left_at: true } },
      attempts: { select: { id: true } },
      media_assets: { select: { id: true, key: true, converted_key: true } },
    },
  });

  if (!student) {
    throw new NotFoundException({
      statusCode: 404,
      code: 'STUDENT_NOT_FOUND',
      message: 'Alumno no encontrado',
    });
  }

  // Step 1: Freeze historical denominator (RF-25, Decision 34 §14, Decision 73)
  for (const membership of student.memberships) {
    const assignments = await prisma.assignment.findMany({
      where: {
        organization_id: organizationId,
        group_id: membership.group_id,
        historical_student_count: null,
        opens_at: { lte: membership.left_at ?? new Date(8640000000000000) },
        due_at: { gte: membership.joined_at },
      },
    });

    for (const assignment of assignments) {
      const overlappingMemberships = await prisma.groupMembership.findMany({
        where: {
          organization_id: organizationId,
          group_id: assignment.group_id,
          joined_at: { lte: assignment.due_at },
          OR: [{ left_at: null }, { left_at: { gte: assignment.opens_at } }],
        },
        select: { student_id: true },
      });

      const distinctStudentIds = new Set(overlappingMemberships.map((m) => m.student_id));
      await prisma.assignment.update({
        where: { id: assignment.id, organization_id: organizationId },
        data: { historical_student_count: distinctStudentIds.size },
      });
    }
  }

  const attemptIds = student.attempts.map((a) => a.id);

  // Step 2: Mark media and review audio assets pending_delete before R2 deletion (incl. portfolio highlights, SPEC-24 RF-6)
  if (student.media_assets.length > 0 && typeof prisma.mediaAsset?.updateMany === 'function') {
    await prisma.mediaAsset.updateMany({
      where: {
        organization_id: organizationId,
        student_id: studentId,
        status: { not: MediaAssetStatus.deleted },
      },
      data: { status: MediaAssetStatus.pending_delete, is_portfolio_highlight: false },
    });
  }

  const reviewAudioAssets =
    attemptIds.length > 0 && typeof prisma.reviewAudioAsset?.findMany === 'function'
      ? await prisma.reviewAudioAsset.findMany({
          where: {
            organization_id: organizationId,
            attempt_id: { in: attemptIds },
          },
          select: { id: true, key: true, converted_key: true, status: true },
        })
      : [];

  if (
    reviewAudioAssets.length > 0 &&
    typeof prisma.reviewAudioAsset?.updateMany === 'function'
  ) {
    await prisma.reviewAudioAsset.updateMany({
      where: {
        organization_id: organizationId,
        attempt_id: { in: attemptIds },
        status: { not: MediaAssetStatus.deleted },
      },
      data: { status: MediaAssetStatus.pending_delete },
    });
  }

  // Step 2b: Delete R2 storage objects idempotently before DB cascade
  if (mediaService) {
    let deletedCount = 0;
    for (const media of student.media_assets) {
      if ('status' in media && media.status === MediaAssetStatus.deleted) {
        deletedCount++;
        continue;
      }
      try {
        await mediaService.deleteFile(media.key);
        if (media.converted_key) {
          await mediaService.deleteFile(media.converted_key);
        }
        if (typeof prisma.mediaAsset?.update === 'function') {
          await prisma.mediaAsset.update({
            where: { id: media.id, organization_id: organizationId },
            data: { status: MediaAssetStatus.deleted, deleted_at: new Date() },
          });
        }
        deletedCount++;
      } catch (err: unknown) {
        logger.warn(
          `Borrado R2 incompleto en baja de alumno (${deletedCount}/${student.media_assets.length} assets eliminados; assetId=${media.id})`,
        );
        throw err;
      }
    }

    let deletedReviewAudioCount = 0;
    for (const audio of reviewAudioAssets) {
      if (audio.status === MediaAssetStatus.deleted) {
        deletedReviewAudioCount++;
        continue;
      }
      try {
        await mediaService.deleteFile(audio.key);
        if (audio.converted_key) {
          await mediaService.deleteFile(audio.converted_key);
        }
        if (typeof prisma.reviewAudioAsset?.update === 'function') {
          await prisma.reviewAudioAsset.update({
            where: { id: audio.id, organization_id: organizationId },
            data: { status: MediaAssetStatus.deleted, deleted_at: new Date() },
          });
        }
        deletedReviewAudioCount++;
      } catch (err: unknown) {
        logger.warn(
          `Borrado R2 de notas de voz incompleto en baja de alumno (${deletedReviewAudioCount}/${reviewAudioAssets.length} eliminados; assetId=${audio.id})`,
        );
        throw err;
      }
    }
  }

  // Step 3: Relational database cascade in transaction

  await prisma.$transaction(async (tx) => {
    const logs = await tx.auditLog.findMany({
      where: { organization_id: organizationId, target_student_id: studentId },
    });

    for (const log of logs) {
      const details = isRecord(log.details) ? log.details : {};
      const redactedDetails: Record<string, string | number | boolean> = {};
      for (const [k, v] of Object.entries(details)) {
        if (typeof v === 'string') {
          redactedDetails[k] = v.includes('@') ? '[REDACTADO]' : v;
        } else if (typeof v === 'number' || typeof v === 'boolean') {
          redactedDetails[k] = v;
        }
      }

      await tx.auditLog.update({
        where: { id: log.id, organization_id: organizationId },
        data: { target_student_id: null, details: redactedDetails },
      });
    }

    if (attemptIds.length > 0) {
      if ('reviewAudioAsset' in tx && tx.reviewAudioAsset) {
        await tx.reviewAudioAsset.deleteMany({
          where: { organization_id: organizationId, attempt_id: { in: attemptIds } },
        });
      }
      await tx.review.deleteMany({
        where: { organization_id: organizationId, attempt_id: { in: attemptIds } },
      });
    }

    await tx.progressEvent.deleteMany({
      where: { organization_id: organizationId, student_id: studentId },
    });

    await tx.badgeAward.deleteMany({
      where: { organization_id: organizationId, student_id: studentId },
    });

    await tx.attempt.deleteMany({
      where: { organization_id: organizationId, student_id: studentId },
    });

    await tx.groupMembership.deleteMany({
      where: { organization_id: organizationId, student_id: studentId },
    });

    await tx.mediaAsset.deleteMany({
      where: { organization_id: organizationId, student_id: studentId },
    });

    await tx.authSession.deleteMany({
      where: { organization_id: organizationId, user_id: student.user_id },
    });

    await tx.passwordResetToken.deleteMany({
      where: { organization_id: organizationId, user_id: student.user_id },
    });

    await tx.emailChangeRequest.deleteMany({
      where: { organization_id: organizationId, user_id: student.user_id },
    });

    if ('userOAuthAccount' in tx && tx.userOAuthAccount) {
      await tx.userOAuthAccount.deleteMany({
        where: { organization_id: organizationId, user_id: student.user_id },
      });
    }

    if ('announcementRead' in tx && tx.announcementRead) {
      await tx.announcementRead.deleteMany({
        where: { organization_id: organizationId, student_id: studentId },
      });
    }

    if ('announcementStudent' in tx && tx.announcementStudent) {
      await tx.announcementStudent.deleteMany({
        where: { organization_id: organizationId, student_id: studentId },
      });
    }

    if ('weeklySummaryDelivery' in tx && tx.weeklySummaryDelivery) {
      await tx.weeklySummaryDelivery.deleteMany({
        where: { organization_id: organizationId, student_id: studentId },
      });
    }

    await tx.student.delete({
      where: { id: studentId, organization_id: organizationId },
    });

    await tx.user.delete({
      where: { id: student.user_id, organization_id: organizationId },
    });
  });
}
