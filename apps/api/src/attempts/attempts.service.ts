import { Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import { ScoringService } from '../scoring/scoring.service';
import { GamificationService } from '../gamification/gamification.service';
import { MediaService } from '../media/media.service';
import { FeatureFlagsService } from '../feature-flags/feature-flags.service';
import {
  AssignmentCardQueryDto,
  CompleteAttemptDto,
  SubmitEventsDto,
} from './dto/attempts.dto';
import {
  AssignmentCardListResponse,
  CompletionView,
  RuntimeView,
  StudentGamesListResponse,
  StudentProgressView,
} from '@upward-english/shared';
import { AttemptLifecycleService } from './attempt-lifecycle.service';
import { AttemptCompletionService } from './attempt-completion.service';
import { AttemptEventsService } from './attempt-events.service';
import { StudentAssignmentsQueryService } from './student-assignments-query.service';
import { verifyAttemptTokenSignature as verifyTokenHelper } from './attempts-helpers';

@Injectable()
export class AttemptsService {
  private readonly jwtSecret: string;
  private readonly lifecycle: AttemptLifecycleService;
  private readonly completion: AttemptCompletionService;
  private readonly events: AttemptEventsService;
  private readonly studentQueries: StudentAssignmentsQueryService;

  constructor(
    prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly jwtService: JwtService,
    scoringService: ScoringService,
    gamificationService: GamificationService,
    mediaService: MediaService,
    featureFlagsService: FeatureFlagsService,
    @Optional() lifecycle?: AttemptLifecycleService,
    @Optional() completion?: AttemptCompletionService,
    @Optional() events?: AttemptEventsService,
    @Optional() studentQueries?: StudentAssignmentsQueryService,
  ) {
    this.jwtSecret =
      typeof this.configService.getOrThrow === 'function'
        ? this.configService.getOrThrow<string>('JWT_SECRET')
        : (this.configService.get<string>('JWT_SECRET') ?? '');
    if (!this.jwtSecret) {
      throw new Error('JWT_SECRET configuration is missing');
    }

    this.lifecycle =
      lifecycle ??
      new AttemptLifecycleService(prisma, configService, jwtService, featureFlagsService);
    this.completion =
      completion ??
      new AttemptCompletionService(
        prisma,
        configService,
        jwtService,
        scoringService,
        gamificationService,
        mediaService,
        featureFlagsService,
      );
    this.events = events ?? new AttemptEventsService(prisma, configService, jwtService);
    this.studentQueries =
      studentQueries ??
      new StudentAssignmentsQueryService(
        prisma,
        scoringService,
        gamificationService,
        featureFlagsService,
      );
  }

  async startAttempt(
    organizationId: string,
    studentId: string,
    assignmentId: string,
  ): Promise<RuntimeView> {
    return this.lifecycle.startAttempt(organizationId, studentId, assignmentId);
  }

  async listStudentGames(
    organizationId: string,
    studentId: string,
  ): Promise<StudentGamesListResponse> {
    return this.studentQueries.listStudentGames(organizationId, studentId);
  }

  async startGameAttempt(
    organizationId: string,
    studentId: string,
    activityId: string,
  ): Promise<RuntimeView> {
    return this.lifecycle.startGameAttempt(organizationId, studentId, activityId);
  }

  async getAttempt(
    organizationId: string,
    studentId: string,
    attemptId: string,
  ): Promise<RuntimeView> {
    return this.lifecycle.getAttempt(organizationId, studentId, attemptId);
  }

  async submitEvents(
    organizationId: string,
    studentId: string,
    attemptId: string,
    token: string,
    dto: SubmitEventsDto,
  ): Promise<{ acceptedEventIds: string[]; audioPlayCount?: number }> {
    return this.events.submitEvents(organizationId, studentId, attemptId, token, dto);
  }

  async completeAttempt(
    organizationId: string,
    studentId: string,
    attemptId: string,
    token: string,
    dto: CompleteAttemptDto,
  ): Promise<CompletionView> {
    return this.completion.completeAttempt(organizationId, studentId, attemptId, token, dto);
  }

  async listStudentAssignments(
    organizationId: string,
    studentId: string,
    query: AssignmentCardQueryDto,
  ): Promise<AssignmentCardListResponse> {
    return this.studentQueries.listStudentAssignments(organizationId, studentId, query);
  }

  async getStudentProgress(
    organizationId: string,
    studentId: string,
  ): Promise<StudentProgressView> {
    return this.studentQueries.getStudentProgress(organizationId, studentId);
  }

  public verifyAttemptTokenSignature(
    token: string,
    attemptId: string,
    studentId: string,
    organizationId: string,
  ): void {
    verifyTokenHelper(
      this.jwtService,
      this.jwtSecret,
      token,
      attemptId,
      studentId,
      organizationId,
    );
  }
}
