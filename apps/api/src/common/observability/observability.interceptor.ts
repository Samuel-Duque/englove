import {
  CallHandler,
  ExecutionContext,
  HttpException,
  Injectable,
  Logger,
  NestInterceptor,
  Optional,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { Observable, catchError, tap, throwError } from 'rxjs';
import { ObservabilityService } from './observability.service';

const SLOW_REQUEST_THRESHOLD_MS = 2_000;

@Injectable()
export class ObservabilityInterceptor implements NestInterceptor {
  private readonly logger = new Logger(ObservabilityInterceptor.name);

  constructor(@Optional() private readonly observability?: ObservabilityService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const startedAt = performance.now();
    const request = context.switchToHttp().getRequest<Request>();
    const response = context.switchToHttp().getResponse<Response>();

    const recordCompletion = (statusCode: number) => {
      const durationMs = performance.now() - startedAt;
      this.observability?.recordHttpLatency(durationMs, statusCode);
      if (durationMs >= SLOW_REQUEST_THRESHOLD_MS) {
        const rawUrl = request.originalUrl || request.url || '';
        const sanitizedPath = rawUrl.split('?')[0] ?? '';
        this.logger.warn(
          `[SlowRequest] ${request.method} ${sanitizedPath} status=${statusCode} durationMs=${Math.round(durationMs)}`,
        );
      }
    };

    return next.handle().pipe(
      tap(() => {
        recordCompletion(response.statusCode || 200);
      }),
      catchError((err: unknown) => {
        const statusCode = err instanceof HttpException ? err.getStatus() : 500;
        recordCompletion(statusCode);
        return throwError(() => err);
      }),
    );
  }
}
