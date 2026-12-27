import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import { SubmitEventsDto } from './dto/attempts.dto';
import { ActivityType, AttemptStatus, LISTENING_AUDIO_PLAY_ITEM_ID } from '@upward-english/shared';
import {
  checkLateSubmissionAndMarkOfflineSync,
  computeAttemptDeadlines,
  extractValidItemIds,
  isRecord,
  parseAttemptPayload,
  toPrismaJson,
  validateEventBatchPayload,
  verifyAttemptTokenSignature,
} from './attempts-helpers';

@Injectable()
export class AttemptEventsService {
  private readonly jwtSecret: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly jwtService: JwtService,
  ) {
    this.jwtSecret =
      typeof this.configService.getOrThrow === 'function'
        ? this.configService.getOrThrow<string>('JWT_SECRET')
        : (this.configService.get<string>('JWT_SECRET') ?? '');
    if (!this.jwtSecret) {
      throw new Error('JWT_SECRET configuration is missing');
    }
  }

  async submitEvents(
    organizationId: string,
    studentId: string,
    attemptId: string,
    token: string,
    dto: SubmitEventsDto,
  ): Promise<{ acceptedEventIds: string[]; audioPlayCount?: number }> {
    validateEventBatchPayload(dto.events);

    const attempt = await this.prisma.attempt.findFirst({
      where: {
        id: attemptId,
        student_id: studentId,
        organization_id: organizationId,
      },
      include: {
        assignment: {
          include: {
            activity: {
              include: {
                fill_blank_detail: true,
                open_question_detail: true,
                speaking_detail: true,
                game_detail: true,
                exam_detail: true,
                listening_detail: true,
              },
            },
          },
        },
        activity: {
          include: {
            fill_blank_detail: true,
            open_question_detail: true,
            speaking_detail: true,
            game_detail: true,
            exam_detail: true,
            listening_detail: true,
          },
        },
        previous_attempt: true,
      },
    });

    if (!attempt) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'ATTEMPT_NOT_FOUND',
        message: 'Intento no encontrado',
      });
    }

    const act = attempt.activity ?? attempt.assignment?.activity;
    if (act) {
      const validItemIds = extractValidItemIds(act);
      if (validItemIds.size > 0) {
        for (const ev of dto.events) {
          if (!validItemIds.has(ev.itemId)) {
            throw new UnprocessableEntityException({
              statusCode: 422,
              code: 'INVALID_ACTIVITY_PAYLOAD',
              message: `El ítem ${ev.itemId} no pertenece a esta actividad`,
            });
          }
        }
      }
    }

    const { completeUntil } = computeAttemptDeadlines(attempt);

    verifyAttemptTokenSignature(
      this.jwtService,
      this.jwtSecret,
      token,
      attempt.id,
      studentId,
      organizationId,
    );

    await checkLateSubmissionAndMarkOfflineSync(
      this.prisma,
      attempt,
      completeUntil,
      organizationId,
    );

    if (attempt.status !== AttemptStatus.in_progress) {
      throw new ConflictException({
        statusCode: 409,
        code: 'ATTEMPT_NOT_IN_PROGRESS',
        message: 'El intento ya no admite cambios',
      });
    }

    return await this.prisma.$transaction(async (tx) => {
      const lockedRows = await tx.$queryRaw<Array<{ status: string; payload: unknown }>>`
        SELECT status, payload
        FROM attempts
        WHERE id = ${attempt.id}::uuid AND organization_id = ${organizationId}::uuid
        FOR UPDATE
      `;
      const locked = lockedRows[0];
      if (!locked || locked.status !== AttemptStatus.in_progress) {
        throw new ConflictException({
          statusCode: 409,
          code: 'ATTEMPT_NOT_IN_PROGRESS',
          message: 'El intento ya no admite cambios',
        });
      }

      const currentPayload = parseAttemptPayload(locked.payload);
      const answers = currentPayload.answers;
      let audioPlayCount = currentPayload.audioPlayCount;
      const processedSet = new Set<string>(currentPayload.processedEventIds);
      const acceptedEventIds: string[] = [];

      for (const ev of dto.events) {
        acceptedEventIds.push(ev.clientEventId);
        if (!processedSet.has(ev.clientEventId)) {
          processedSet.add(ev.clientEventId);
          if (ev.itemId === LISTENING_AUDIO_PLAY_ITEM_ID) {
            audioPlayCount += 1;
            continue;
          }
          const isGameMap = ['pairs', 'tokenIds', 'sentenceTokenIds', 'placements', 'selections', 'choices'].includes(
            ev.itemId,
          );
          if (!isGameMap && isRecord(ev.answer)) {
            const rawExisting = answers[ev.itemId];
            const existing = isRecord(rawExisting) ? rawExisting : {};
            answers[ev.itemId] = { ...existing, ...ev.answer };
          } else {
            answers[ev.itemId] = ev.answer;
          }
        }
      }

      if (processedSet.size > 10_000) {
        throw new UnprocessableEntityException({
          statusCode: 422,
          code: 'VALIDATION_ERROR',
          message: 'El intento superó el límite máximo de eventos permitidos',
        });
      }

      const MAX_ATTEMPT_ANSWER_KEYS = 200;
      const MAX_ATTEMPT_PAYLOAD_BYTES = 128 * 1024;
      if (Object.keys(answers).length > MAX_ATTEMPT_ANSWER_KEYS) {
        throw new UnprocessableEntityException({
          statusCode: 422,
          code: 'VALIDATION_ERROR',
          message: 'El intento superó el límite máximo de respuestas permitidas',
        });
      }

      const finalProcessedEventIds = Array.from(processedSet);
      const isListening = act?.type === ActivityType.listening;
      const nextPayload = {
        answers,
        processedEventIds: finalProcessedEventIds,
        ...(isListening || audioPlayCount > 0 ? { audioPlayCount } : {}),
      };
      const serializedPayloadBytes = Buffer.byteLength(JSON.stringify(nextPayload), 'utf8');
      if (serializedPayloadBytes > MAX_ATTEMPT_PAYLOAD_BYTES) {
        throw new UnprocessableEntityException({
          statusCode: 422,
          code: 'VALIDATION_ERROR',
          message: 'El intento superó el tamaño máximo permitido',
        });
      }

      await tx.attempt.update({
        where: { id: attempt.id, organization_id: organizationId },
        data: {
          payload: toPrismaJson(nextPayload),
        },
      });

      return isListening ? { acceptedEventIds, audioPlayCount } : { acceptedEventIds };
    });
  }
}
