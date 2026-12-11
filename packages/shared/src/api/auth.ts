import { z } from 'zod';
import { AgeSegment, Level, Role } from '../enums';

export interface SessionView {
  user: {
    id: string;
    name: string;
    email: string;
    role: Role;
  };
  student: {
    id: string;
    ageSegment: AgeSegment;
    canSwitchInterface: boolean;
    level?: Level | null;
  } | null;
  organizationId?: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface SignupInput {
  email: string;
  password: string;
  name: string;
  birthDate: string;
  guardianName?: string | null;
  guardianContact?: string | null;
  acceptTerms: boolean;
}

export interface ForgotPasswordInput {
  email: string;
}

export interface ResetPasswordInput {
  token: string;
  newPassword: string;
}

export interface EmailChangeInput {
  newEmail: string;
  password: string;
}

export interface EmailChangeConfirmInput {
  otp: string;
}

export const MessageResponseSchema = z.object({
  message: z.string(),
});

export type MessageResponse = z.infer<typeof MessageResponseSchema>;
