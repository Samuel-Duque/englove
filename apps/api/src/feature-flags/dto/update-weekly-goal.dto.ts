import { IsInt, Max, Min } from 'class-validator';
import { MAX_WEEKLY_GOAL_ACTIONS, MIN_WEEKLY_GOAL_ACTIONS } from '@upward-english/shared';

export class UpdateWeeklyGoalDto {
  @IsInt({ message: 'weeklyGoalActions debe ser un número entero' })
  @Min(MIN_WEEKLY_GOAL_ACTIONS, {
    message: `weeklyGoalActions debe ser al menos ${MIN_WEEKLY_GOAL_ACTIONS}`,
  })
  @Max(MAX_WEEKLY_GOAL_ACTIONS, {
    message: `weeklyGoalActions no puede superar ${MAX_WEEKLY_GOAL_ACTIONS}`,
  })
  weeklyGoalActions!: number;
}
