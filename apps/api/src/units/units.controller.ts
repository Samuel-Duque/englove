import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  UseInterceptors,
} from '@nestjs/common';
import { Role, UnitListResponse, UnitView } from '@upward-english/shared';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { NoCacheInterceptor } from '../common/interceptors/no-cache.interceptor';
import {
  CreateUnitDto,
  ReorderUnitsDto,
  UnitsQueryDto,
  UpdateUnitDto,
} from './dto/units.dto';
import { UnitsService } from './units.service';

const uuidPipe = new ParseUUIDPipe({
  version: '4',
  exceptionFactory: () =>
    new BadRequestException({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'ID debe ser un UUID v4 válido',
    }),
});

@Controller('units')
@Roles(Role.teacher)
@UseInterceptors(NoCacheInterceptor)
export class UnitsController {
  constructor(private readonly unitsService: UnitsService) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  async listUnits(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: UnitsQueryDto,
  ): Promise<UnitListResponse> {
    return this.unitsService.list(user.organizationId, query);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createUnit(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateUnitDto,
  ): Promise<UnitView> {
    return this.unitsService.create(user.organizationId, user.id, dto);
  }

  @Put('reorder')
  @HttpCode(HttpStatus.OK)
  async reorderUnits(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ReorderUnitsDto,
  ): Promise<UnitListResponse> {
    return this.unitsService.reorder(user.organizationId, dto);
  }

  @Patch(':id')
  @HttpCode(HttpStatus.OK)
  async updateUnit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
    @Body() dto: UpdateUnitDto,
  ): Promise<UnitView> {
    return this.unitsService.update(user.organizationId, id, dto);
  }

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  async archiveUnit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
  ): Promise<UnitView> {
    return this.unitsService.archive(user.organizationId, id);
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  async restoreUnit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
  ): Promise<UnitView> {
    return this.unitsService.restore(user.organizationId, id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteUnit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
  ): Promise<void> {
    await this.unitsService.delete(user.organizationId, id);
  }
}
