import { Module, forwardRef } from '@nestjs/common';
import { AssignmentsController } from './assignments.controller';
import { AssignmentsService } from './assignments.service';
import { AssignmentItemAnalysisService } from './assignment-item-analysis.service';
import { AttemptsModule } from '../attempts/attempts.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [forwardRef(() => AttemptsModule), AuthModule],
  controllers: [AssignmentsController],
  providers: [AssignmentsService, AssignmentItemAnalysisService],
  exports: [AssignmentsService, AssignmentItemAnalysisService],
})
export class AssignmentsModule {}
