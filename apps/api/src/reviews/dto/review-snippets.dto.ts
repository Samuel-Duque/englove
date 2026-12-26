import { IsArray, IsEnum, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import {
  FEEDBACK_SNIPPET_MAX_LENGTH,
  FeedbackSnippetCategory,
} from '@upward-english/shared';

export class ReviewSnippetQueryDto {
  @IsOptional()
  @IsEnum(FeedbackSnippetCategory)
  category?: FeedbackSnippetCategory;
}

export class CreateReviewSnippetDto {
  @IsEnum(FeedbackSnippetCategory)
  category!: FeedbackSnippetCategory;

  @IsString()
  @MaxLength(FEEDBACK_SNIPPET_MAX_LENGTH)
  text!: string;
}

export class UpdateReviewSnippetDto {
  @IsOptional()
  @IsEnum(FeedbackSnippetCategory)
  category?: FeedbackSnippetCategory;

  @IsOptional()
  @IsString()
  @MaxLength(FEEDBACK_SNIPPET_MAX_LENGTH)
  text?: string;
}

export class ReorderReviewSnippetsDto {
  @IsArray()
  @IsUUID('4', { each: true })
  orderedIds!: string[];
}
