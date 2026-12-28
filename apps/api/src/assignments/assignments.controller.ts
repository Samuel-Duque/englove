import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Query,
  HttpCode,
  HttpStatus,
  UseInterceptors,
  ParseUUIDPipe,
  BadRequestException,
  Inject,
  forwardRef,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AssignmentsService } from './assignments.service';
import { AssignmentItemAnalysisService } from './assignment-item-analysis.service';
import { AttemptsService } from '../attempts/attempts.service';
import { RateLimiterService } from '../common/rate-limiting/rate-limiter.service';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser, AuthenticatedUser } from '../common/decorators/current-user.decorator';
import { NoCacheInterceptor } from '../common/interceptors/no-cache.interceptor';
import { CreateAssignmentDto, AssignmentQueryDto, CloneAssignmentsBatchDto } from './dto/assignments.dto';
import {
  Role,
  AssignmentView,
  AssignmentItemAnalysisResponse,
  CloneAssignmentsBatchResponse,
  CreateAssignmentResponse,
  AssignmentListResponse,
} from '@upward-english/shared';

const uuidPipe = new ParseUUIDPipe({
  version: '4',
  exceptionFactory: () =>
    new BadRequestException({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'ID debe ser un UUID v4 válido',
    }),
});

@Controller('assignments')
@Roles(Role.teacher)
@UseInterceptors(NoCacheInterceptor)
export class AssignmentsController {
  constructor(
    private readonly assignmentsService: AssignmentsService,
    @Inject(forwardRef(() => AttemptsService))
    private readonly attemptsService?: AttemptsService,
    @Optional()
    private readonly itemAnalysisService?: AssignmentItemAnalysisService,
    @Optional()
    private readonly rateLimiterService?: RateLimiterService,
  ) {}

  @Post(':id/attempts')
  @Roles(Role.student)
  @HttpCode(HttpStatus.CREATED)
  async startAttempt(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
  ): Promise<import('@upward-english/shared').RuntimeView> {
    if (!user.studentId) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'STUDENT_PROFILE_REQUIRED',
        message: 'Se requiere perfil de estudiante para iniciar un intento',
      });
    }

    if (!this.attemptsService) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'ATTEMPTS_NOT_CONFIGURED',
        message: 'Módulo de intentos no disponible',
      });
    }

    return this.attemptsService.startAttempt(user.organizationId, user.studentId, id);
  }

  @Post('clone-batch')
  @HttpCode(HttpStatus.CREATED)
  async cloneBatch(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CloneAssignmentsBatchDto,
  ): Promise<CloneAssignmentsBatchResponse> {
    this.rateLimiterService?.check(`assignment-clone-batch:${user.id}`, 20, 60 * 1000);
    return this.assignmentsService.cloneBatch(user.organizationId, dto);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createAssignments(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateAssignmentDto,
  ): Promise<CreateAssignmentResponse> {
    return this.assignmentsService.createAssignments(user.organizationId, dto);
  }

  @Get()
  @HttpCode(HttpStatus.OK)
  async listAssignments(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: AssignmentQueryDto,
  ): Promise<AssignmentListResponse> {
    return this.assignmentsService.listAssignments(user.organizationId, query);
  }

  @Get(':id/item-analysis')
  @Roles(Role.teacher)
  @HttpCode(HttpStatus.OK)
  async getItemAnalysis(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
  ): Promise<AssignmentItemAnalysisResponse> {
    if (!this.itemAnalysisService) {
      throw new ServiceUnavailableException({
        statusCode: 503,
        code: 'ITEM_ANALYSIS_UNAVAILABLE',
        message: 'Servicio de diagnóstico por pregunta no disponible',
      });
    }
    return this.itemAnalysisService.getItemAnalysis(user.organizationId, id);
  }

  @Get(':id')
  @HttpCode(HttpStatus.OK)
  async getAssignment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
  ): Promise<AssignmentView> {
    return this.assignmentsService.getAssignment(user.organizationId, id);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  async cancelAssignment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
  ): Promise<AssignmentView> {
    return this.assignmentsService.cancelAssignment(user.organizationId, id);
  }
}
