import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  ActivityType,
  ApprovalStatus,
  AttemptStatus,
  GRADEBOOK_DEFAULT_COLUMN_LIMIT,
  GRADEBOOK_DEFAULT_WINDOW_DAYS,
  GRADEBOOK_EXPORT_MAX_ASSIGNMENTS,
  GRADEBOOK_EXPORT_MAX_STUDENTS,
  GRADEBOOK_MAX_COLUMN_LIMIT,
  GradebookActivityType,
  GradebookAssignmentColumn,
  GradebookCell,
  GradebookCellStatus,
  GradebookExportFormat,
  GradebookStudentRow,
  GroupGradebookResponse,
  formatCsvDecimal,
  sanitizeCsvCell,
  slugifyGradebookFilename,
} from '@upward-english/shared';
import { PrismaService } from '../prisma/prisma.service';
import { FeatureFlagsService } from '../feature-flags/feature-flags.service';
import { UNIT_REF_SELECT, toUnitRef } from '../units/unit-ref.helper';
import { StatsGradebookExportQueryDto, StatsGradebookQueryDto } from './dto/stats-query.dto';
import { formatBogotaDay, round1 } from './stats-helpers';

const bogotaShortDateFormatter = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MS_PER_24H = 24 * 60 * 60 * 1000;

interface MembershipSpan {
  joined_at: Date;
  left_at: Date | null;
}

interface StudentCandidate {
  studentId: string;
  studentName: string;
  level: GradebookStudentRow['level'];
  isCurrentMember: boolean;
  memberships: MembershipSpan[];
}

interface AttemptRecord {
  id: string;
  assignment_id: string | null;
  student_id: string;
  attempt_number: number;
  status: AttemptStatus;
  score: unknown;
  flags: string[];
  graded_at: Date | null;
  finished_at: Date | null;
  started_at: Date;
  previous_attempt: { retry_extend_until: Date | null } | null;
}

interface BuiltGradebookMatrix {
  group: { id: string; name: string; archivedAt: string | null };
  window: { from: string | null; to: string | null; all: boolean };
  passingScore: number;
  activeStudentCount: number;
  includedStudentCount: number;
  groupAverageScore: number | null;
  groupCompletionRatePercent: number | null;
  assignments: GradebookAssignmentColumn[];
  students: GradebookStudentRow[];
  now: Date;
}

/**
 * Regla canónica de solape de membresías (Decisión 151, SPEC-17 §4.1).
 */
export function hasMembershipOverlap(
  memberships: ReadonlyArray<MembershipSpan>,
  opensAt: Date,
  dueAt: Date,
): boolean {
  const opensMs = opensAt.getTime();
  const dueMs = dueAt.getTime();
  return memberships.some((m) => {
    const joinedMs = m.joined_at.getTime();
    const leftMs = m.left_at ? m.left_at.getTime() : null;
    return (
      joinedMs <= dueMs &&
      (leftMs === null || leftMs > opensMs) &&
      (leftMs === null || joinedMs < leftMs)
    );
  });
}

function toNumericScore(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const num = Number(value);
  return Number.isFinite(num) ? round1(num) : null;
}

function toGradebookActivityType(type: ActivityType): GradebookActivityType | null {
  switch (type) {
    case ActivityType.fill_blank:
    case ActivityType.open_question:
    case ActivityType.speaking:
    case ActivityType.exam:
    case ActivityType.listening:
      return type;
    default:
      return null;
  }
}

function parseGradebookWindow(
  fromStr: string | undefined,
  toStr: string | undefined,
  all: boolean,
  now: Date,
): { from: Date | null; to: Date | null; all: boolean } {
  if (all) {
    return { from: null, to: null, all: true };
  }

  const to = toStr ? new Date(toStr) : now;
  const from = fromStr
    ? new Date(fromStr)
    : new Date(to.getTime() - GRADEBOOK_DEFAULT_WINDOW_DAYS * MS_PER_DAY);

  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    throw new BadRequestException({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Formato de fecha inválido',
    });
  }

  if (from.getTime() > to.getTime()) {
    throw new BadRequestException({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'La fecha inicial (from) no puede ser posterior a la fecha final (to)',
    });
  }

  return { from, to, all: false };
}

function emptyCell(status: GradebookCellStatus): GradebookCell {
  return {
    status,
    attemptId: null,
    attemptNumber: null,
    score: null,
    passed: null,
    previousGradedScore: null,
    flags: [],
    gradedAt: null,
    finishedAt: null,
  };
}

function formatCellForCsv(cell: GradebookCell | undefined, format: GradebookExportFormat): string {
  if (!cell) return '';
  switch (cell.status) {
    case 'graded':
      return formatCsvDecimal(cell.score, format);
    case 'pending_review':
      return 'Pendiente';
    case 'in_progress':
      return 'En curso';
    case 'not_started_open':
      return 'Sin iniciar';
    case 'missing_overdue':
      return 'Sin entrega';
    case 'abandoned':
      return 'Abandonada';
    case 'not_applicable':
      return 'N/A';
    case 'cancelled':
      return cell.score !== null
        ? `Cancelada (${formatCsvDecimal(cell.score, format)})`
        : 'Cancelada';
  }
}

@Injectable()
export class GradebookService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly featureFlagsService: FeatureFlagsService,
  ) {}

  private async buildMatrix(
    organizationId: string,
    groupId: string,
    options: {
      from?: string;
      to?: string;
      all: boolean;
      includeCancelled: boolean;
      includeFormerMembers: boolean;
      sortColumns: 'due_desc' | 'due_asc';
      unitId?: string;
    },
  ): Promise<BuiltGradebookMatrix> {
    const now = new Date();
    const window = parseGradebookWindow(options.from, options.to, options.all, now);

    // Consulta 1: Grupo + membresías de alumnos aprobados (filtrado explícito por organization_id)
    const group = await this.prisma.group.findFirst({
      where: { id: groupId, organization_id: organizationId },
      select: {
        id: true,
        name: true,
        archived_at: true,
        memberships: {
          where: {
            organization_id: organizationId,
            student: { approval_status: ApprovalStatus.approved },
          },
          select: {
            student_id: true,
            joined_at: true,
            left_at: true,
            student: {
              select: {
                id: true,
                level: true,
                user: { select: { name: true } },
              },
            },
          },
        },
      },
    });

    if (!group) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'GROUP_NOT_FOUND',
        message: 'Grupo no encontrado',
      });
    }

    // Consulta 2: Asignaciones no-game del grupo en la ventana (+ configuración passing_score organizacional)
    const [rawAssignments, orgConfig] = await Promise.all([
      this.prisma.assignment.findMany({
        where: {
          organization_id: organizationId,
          group_id: groupId,
          activity: {
            type: { not: ActivityType.game },
            ...(options.unitId === 'none'
              ? { unit_id: null }
              : options.unitId
                ? { unit_id: options.unitId }
                : {}),
          },
          ...(options.includeCancelled ? {} : { cancelled_at: null }),
          ...(window.from && window.to
            ? { opens_at: { lte: window.to }, due_at: { gte: window.from } }
            : {}),
        },
        select: {
          id: true,
          activity_id: true,
          opens_at: true,
          due_at: true,
          cancelled_at: true,
          activity: {
            select: {
              id: true,
              title: true,
              type: true,
              level: true,
              unit: {
                select: UNIT_REF_SELECT,
              },
            },
          },
        },
        orderBy: [{ due_at: options.sortColumns === 'due_asc' ? 'asc' : 'desc' }, { id: 'asc' }],
      }),
      this.featureFlagsService.getConfiguration(organizationId),
    ]);

    const passingScore = orgConfig.config.passing_score;

    const allAssignments = rawAssignments.flatMap((asg) => {
      const activityType = toGradebookActivityType(asg.activity.type);
      if (!activityType) return [];
      return [
        {
          id: asg.id,
          activityId: asg.activity_id,
          activityTitle: asg.activity.title,
          activityType,
          level: asg.activity.level,
          unit: toUnitRef(asg.activity.unit),
          opensAt: asg.opens_at,
          dueAt: asg.due_at,
          cancelledAt: asg.cancelled_at,
        },
      ];
    });

    // Agrupar membresías por estudiante
    const studentMap = new Map<string, StudentCandidate>();
    for (const m of group.memberships) {
      const existing = studentMap.get(m.student_id);
      if (existing) {
        existing.memberships.push({ joined_at: m.joined_at, left_at: m.left_at });
        if (m.left_at === null) {
          existing.isCurrentMember = true;
        }
      } else {
        studentMap.set(m.student_id, {
          studentId: m.student.id,
          studentName: m.student.user.name,
          level: m.student.level,
          isCurrentMember: m.left_at === null,
          memberships: [{ joined_at: m.joined_at, left_at: m.left_at }],
        });
      }
    }

    const allStudents = Array.from(studentMap.values());
    const activeStudentCount = allStudents.filter((s) => s.isCurrentMember).length;

    const includedStudents = allStudents
      .filter((student) => {
        if (student.isCurrentMember) return true;
        if (!options.includeFormerMembers) return false;
        return allAssignments.some((asg) =>
          hasMembershipOverlap(student.memberships, asg.opensAt, asg.dueAt),
        );
      })
      .sort((a, b) => {
        const byName = a.studentName.localeCompare(b.studentName, 'es-CO');
        return byName !== 0 ? byName : a.studentId.localeCompare(b.studentId);
      });

    // Consulta 3: Intentos de los alumnos incluidos sobre las asignaciones filtradas
    const attemptsByKey = new Map<string, AttemptRecord[]>();
    if (allAssignments.length > 0 && includedStudents.length > 0) {
      const attempts = await this.prisma.attempt.findMany({
        where: {
          organization_id: organizationId,
          assignment_id: { in: allAssignments.map((a) => a.id) },
          student_id: { in: includedStudents.map((s) => s.studentId) },
        },
        select: {
          id: true,
          assignment_id: true,
          student_id: true,
          attempt_number: true,
          status: true,
          score: true,
          flags: true,
          graded_at: true,
          finished_at: true,
          started_at: true,
          previous_attempt: {
            select: { retry_extend_until: true },
          },
        },
        orderBy: [{ assignment_id: 'asc' }, { student_id: 'asc' }, { attempt_number: 'desc' }],
      });

      for (const att of attempts) {
        if (!att.assignment_id) continue;
        const key = `${att.student_id}:${att.assignment_id}`;
        const list = attemptsByKey.get(key);
        if (list) {
          list.push(att);
        } else {
          attemptsByKey.set(key, [att]);
        }
      }
    }

    const assignmentAccumulators = allAssignments.map(() => ({
      obligatedStudentCount: 0,
      submittedCount: 0,
      gradedCount: 0,
      pendingReviewCount: 0,
      scoreSum: 0,
      scoreCount: 0,
    }));

    let totalObligatedPairs = 0;
    let totalSubmittedPairs = 0;
    const studentAverages: number[] = [];

    const studentRows: GradebookStudentRow[] = includedStudents.map((student) => {
      const cells: Record<string, GradebookCell> = {};
      let studentObligated = 0;
      let studentSubmitted = 0;
      let studentScoreSum = 0;
      let studentGradedCount = 0;

      for (let i = 0; i < allAssignments.length; i++) {
        const asg = allAssignments[i]!;
        const acc = assignmentAccumulators[i]!;
        const key = `${student.studentId}:${asg.id}`;
        const attempts = attemptsByKey.get(key) ?? [];
        const latest = attempts[0];
        const latestGraded = attempts.find(
          (a) => a.status === AttemptStatus.graded && a.score !== null,
        );
        const isCancelled = asg.cancelledAt !== null;

        if (isCancelled) {
          if (latestGraded) {
            const numericScore = toNumericScore(latestGraded.score);
            cells[asg.id] = {
              status: 'cancelled',
              attemptId: latestGraded.id,
              attemptNumber: latestGraded.attempt_number,
              score: numericScore,
              passed: numericScore !== null ? numericScore >= passingScore : null,
              previousGradedScore: null,
              flags: latestGraded.flags ?? [],
              gradedAt: latestGraded.graded_at ? latestGraded.graded_at.toISOString() : null,
              finishedAt: latestGraded.finished_at ? latestGraded.finished_at.toISOString() : null,
            };
          } else {
            cells[asg.id] = emptyCell('cancelled');
          }
          continue;
        }

        const isObligated = hasMembershipOverlap(student.memberships, asg.opensAt, asg.dueAt);
        if (!isObligated) {
          cells[asg.id] = emptyCell('not_applicable');
          continue;
        }

        // Participa en denominadores de estudiante, columna y grupo
        studentObligated += 1;
        acc.obligatedStudentCount += 1;
        totalObligatedPairs += 1;

        const hasSubmission = attempts.some(
          (a) => a.status === AttemptStatus.graded || a.status === AttemptStatus.pending_review,
        );
        if (hasSubmission) {
          studentSubmitted += 1;
          acc.submittedCount += 1;
          totalSubmittedPairs += 1;
        }

        if (latestGraded) {
          const gradedScore = toNumericScore(latestGraded.score);
          if (gradedScore !== null) {
            studentScoreSum += gradedScore;
            studentGradedCount += 1;
            acc.scoreSum += gradedScore;
            acc.scoreCount += 1;
          }
        }

        if (!latest) {
          const status: GradebookCellStatus =
            now.getTime() <= asg.dueAt.getTime() ? 'not_started_open' : 'missing_overdue';
          cells[asg.id] = emptyCell(status);
          continue;
        }

        const previousGraded =
          latest.status === AttemptStatus.graded
            ? null
            : (attempts.find(
                (a) =>
                  a.status === AttemptStatus.graded &&
                  a.attempt_number < latest.attempt_number &&
                  a.score !== null,
              ) ?? null);
        const previousGradedScore = previousGraded ? toNumericScore(previousGraded.score) : null;

        if (latest.status === AttemptStatus.pending_review) {
          acc.pendingReviewCount += 1;
          cells[asg.id] = {
            status: 'pending_review',
            attemptId: latest.id,
            attemptNumber: latest.attempt_number,
            score: null,
            passed: null,
            previousGradedScore,
            flags: latest.flags ?? [],
            gradedAt: null,
            finishedAt: latest.finished_at ? latest.finished_at.toISOString() : null,
          };
          continue;
        }

        if (latestGraded && latest.status === AttemptStatus.graded) {
          acc.gradedCount += 1;
          const numericScore = toNumericScore(latest.score);
          cells[asg.id] = {
            status: 'graded',
            attemptId: latest.id,
            attemptNumber: latest.attempt_number,
            score: numericScore,
            passed: numericScore !== null ? numericScore >= passingScore : null,
            previousGradedScore: null,
            flags: latest.flags ?? [],
            gradedAt: latest.graded_at ? latest.graded_at.toISOString() : null,
            finishedAt: latest.finished_at ? latest.finished_at.toISOString() : null,
          };
          continue;
        }

        if (latestGraded) {
          acc.gradedCount += 1;
        }

        if (latest.status === AttemptStatus.in_progress) {
          const effectiveDueAt = latest.previous_attempt?.retry_extend_until ?? asg.dueAt;
          const completeUntilMs = effectiveDueAt.getTime() + MS_PER_24H;
          const resolvedStatus: GradebookCellStatus =
            now.getTime() <= completeUntilMs ? 'in_progress' : 'abandoned';
          cells[asg.id] = {
            status: resolvedStatus,
            attemptId: latest.id,
            attemptNumber: latest.attempt_number,
            score: null,
            passed: null,
            previousGradedScore,
            flags: latest.flags ?? [],
            gradedAt: null,
            finishedAt: latest.finished_at ? latest.finished_at.toISOString() : null,
          };
          continue;
        }

        // AttemptStatus.abandoned (o graded sin score)
        cells[asg.id] = {
          status: 'abandoned',
          attemptId: latest.id,
          attemptNumber: latest.attempt_number,
          score: null,
          passed: null,
          previousGradedScore,
          flags: latest.flags ?? [],
          gradedAt: latest.graded_at ? latest.graded_at.toISOString() : null,
          finishedAt: latest.finished_at ? latest.finished_at.toISOString() : null,
        };
      }

      const studentAvg =
        studentGradedCount > 0 ? round1(studentScoreSum / studentGradedCount) : null;
      if (studentAvg !== null) {
        studentAverages.push(studentAvg);
      }

      return {
        studentId: student.studentId,
        studentName: student.studentName,
        level: student.level,
        isCurrentMember: student.isCurrentMember,
        averageScore: studentAvg,
        completionRatePercent:
          studentObligated > 0 ? round1((studentSubmitted / studentObligated) * 100) : null,
        gradedCount: studentGradedCount,
        obligatedCount: studentObligated,
        cells,
      };
    });

    const assignmentColumns: GradebookAssignmentColumn[] = allAssignments.map((asg, index) => {
      const acc = assignmentAccumulators[index]!;
      const isCancelled = asg.cancelledAt !== null;
      return {
        assignmentId: asg.id,
        activityId: asg.activityId,
        activityTitle: asg.activityTitle,
        activityType: asg.activityType,
        level: asg.level,
        unit: asg.unit,
        opensAt: asg.opensAt.toISOString(),
        dueAt: asg.dueAt.toISOString(),
        cancelledAt: asg.cancelledAt ? asg.cancelledAt.toISOString() : null,
        obligatedStudentCount: isCancelled ? 0 : acc.obligatedStudentCount,
        submittedCount: isCancelled ? 0 : acc.submittedCount,
        gradedCount: isCancelled ? 0 : acc.gradedCount,
        pendingReviewCount: isCancelled ? 0 : acc.pendingReviewCount,
        averageScore:
          isCancelled || acc.scoreCount === 0 ? null : round1(acc.scoreSum / acc.scoreCount),
        completionRatePercent:
          isCancelled || acc.obligatedStudentCount === 0
            ? null
            : round1((acc.submittedCount / acc.obligatedStudentCount) * 100),
      };
    });

    const groupAverageScore =
      studentAverages.length > 0
        ? round1(studentAverages.reduce((sum, val) => sum + val, 0) / studentAverages.length)
        : null;
    const groupCompletionRatePercent =
      totalObligatedPairs > 0 ? round1((totalSubmittedPairs / totalObligatedPairs) * 100) : null;

    return {
      group: {
        id: group.id,
        name: group.name,
        archivedAt: group.archived_at ? group.archived_at.toISOString() : null,
      },
      window: {
        from: window.from ? window.from.toISOString() : null,
        to: window.to ? window.to.toISOString() : null,
        all: window.all,
      },
      passingScore,
      activeStudentCount,
      includedStudentCount: includedStudents.length,
      groupAverageScore,
      groupCompletionRatePercent,
      assignments: assignmentColumns,
      students: studentRows,
      now,
    };
  }

  async getGroupGradebook(
    organizationId: string,
    groupId: string,
    query: StatsGradebookQueryDto,
  ): Promise<GroupGradebookResponse> {
    const columnOffset = query.columnOffset ?? 0;
    const columnLimit = query.columnLimit ?? GRADEBOOK_DEFAULT_COLUMN_LIMIT;

    if (
      !Number.isInteger(columnOffset) ||
      columnOffset < 0 ||
      !Number.isInteger(columnLimit) ||
      columnLimit < 1 ||
      columnLimit > GRADEBOOK_MAX_COLUMN_LIMIT
    ) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: `columnLimit debe estar entre 1 y ${GRADEBOOK_MAX_COLUMN_LIMIT} y columnOffset debe ser >= 0`,
      });
    }

    const matrix = await this.buildMatrix(organizationId, groupId, {
      from: query.from,
      to: query.to,
      all: query.all ?? false,
      includeCancelled: query.includeCancelled ?? false,
      includeFormerMembers: query.includeFormerMembers ?? false,
      sortColumns: query.sortColumns ?? 'due_desc',
      unitId: query.unitId,
    });

    const slicedAssignments = matrix.assignments.slice(columnOffset, columnOffset + columnLimit);
    const slicedIds = new Set(slicedAssignments.map((a) => a.assignmentId));

    const students = matrix.students.map((student) => {
      const cells: Record<string, GradebookCell> = {};
      for (const [assignmentId, cell] of Object.entries(student.cells)) {
        if (slicedIds.has(assignmentId)) {
          cells[assignmentId] = cell;
        }
      }
      return {
        ...student,
        cells,
      };
    });

    return {
      group: matrix.group,
      window: matrix.window,
      passingScore: matrix.passingScore,
      pagination: {
        columnOffset,
        columnLimit,
        totalAssignments: matrix.assignments.length,
      },
      summary: {
        activeStudentCount: matrix.activeStudentCount,
        includedStudentCount: matrix.includedStudentCount,
        groupAverageScore: matrix.groupAverageScore,
        groupCompletionRatePercent: matrix.groupCompletionRatePercent,
      },
      assignments: slicedAssignments,
      students,
    };
  }

  async exportGroupGradebookCsv(
    organizationId: string,
    groupId: string,
    query: StatsGradebookExportQueryDto,
  ): Promise<{ filename: string; content: string; format: GradebookExportFormat }> {
    const format: GradebookExportFormat = query.format ?? 'excel_es';
    const delimiter: ';' | ',' = format === 'excel_es' ? ';' : ',';

    const matrix = await this.buildMatrix(organizationId, groupId, {
      from: query.from,
      to: query.to,
      all: query.all ?? false,
      includeCancelled: query.includeCancelled ?? false,
      includeFormerMembers: query.includeFormerMembers ?? false,
      sortColumns: query.sortColumns ?? 'due_desc',
      unitId: query.unitId,
    });

    if (
      matrix.students.length > GRADEBOOK_EXPORT_MAX_STUDENTS ||
      matrix.assignments.length > GRADEBOOK_EXPORT_MAX_ASSIGNMENTS
    ) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        code: 'GRADEBOOK_EXPORT_LIMIT_EXCEEDED',
        message:
          'Hay demasiadas tareas o alumnos en este rango para exportar en un solo archivo. Acota las fechas e intenta de nuevo.',
      });
    }

    const headerCells = [
      'Alumno',
      'Nivel',
      'Estado',
      ...matrix.assignments.map((asg) => {
        const dueDateLabel = bogotaShortDateFormatter.format(new Date(asg.dueAt));
        return `${asg.activityTitle} (${dueDateLabel})`;
      }),
      'Promedio',
      '% Entrega',
    ].map((label) => sanitizeCsvCell(label, delimiter));

    const lines: string[] = [headerCells.join(delimiter)];

    for (const student of matrix.students) {
      const row = [
        sanitizeCsvCell(student.studentName, delimiter),
        sanitizeCsvCell(student.level ?? 'Sin nivel', delimiter),
        sanitizeCsvCell(student.isCurrentMember ? 'Activo' : 'Trasladado', delimiter),
        ...matrix.assignments.map((asg) =>
          sanitizeCsvCell(formatCellForCsv(student.cells[asg.assignmentId], format), delimiter),
        ),
        sanitizeCsvCell(formatCsvDecimal(student.averageScore, format), delimiter),
        sanitizeCsvCell(formatCsvDecimal(student.completionRatePercent, format), delimiter),
      ];
      lines.push(row.join(delimiter));
    }

    const summaryRow = [
      sanitizeCsvCell('Promedio del grupo', delimiter),
      '',
      '',
      ...matrix.assignments.map((asg) =>
        sanitizeCsvCell(
          asg.cancelledAt ? 'Cancelada' : formatCsvDecimal(asg.averageScore, format),
          delimiter,
        ),
      ),
      sanitizeCsvCell(formatCsvDecimal(matrix.groupAverageScore, format), delimiter),
      sanitizeCsvCell(formatCsvDecimal(matrix.groupCompletionRatePercent, format), delimiter),
    ];
    lines.push(summaryRow.join(delimiter));

    const filename = `calificaciones-${slugifyGradebookFilename(matrix.group.name)}-${formatBogotaDay(matrix.now)}.csv`;
    const content = `\uFEFF${lines.join('\r\n')}\r\n`;

    return { filename, content, format };
  }
}
