import {
  Controller,
  Get,
  Post,
  Body,
  Query,
  Req,
  Res,
  HttpCode,
  HttpStatus,
  Optional,
  UseInterceptors,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { ConfigService } from '@nestjs/config';
import { AuthService } from './auth.service';
import { GoogleOAuthService } from './google-oauth.service';
import { Public } from '../common/decorators/public.decorator';
import { CurrentUser, AuthenticatedUser } from '../common/decorators/current-user.decorator';
import { NoCacheInterceptor } from '../common/interceptors/no-cache.interceptor';
import {
  LoginDto,
  SignupDto,
  ForgotPasswordDto,
  ResetPasswordDto,
} from './dto/auth.dto';
import { SessionView, MessageResponse } from '@upward-english/shared';

import { extractClientIp } from '../common/utils/identity.utils';

@Controller('auth')
@UseInterceptors(NoCacheInterceptor)
export class AuthController {
  private readonly cookiePrefix: string;

  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
    @Optional() private readonly googleOAuthService?: GoogleOAuthService,
  ) {
    this.cookiePrefix = this.configService.get<string>('COOKIE_PREFIX', 'upward_english_');
  }

  private extractIp(req: Request): string {
    return extractClientIp(req);
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionView> {
    const ip = this.extractIp(req);
    return this.authService.login(dto, ip, res);
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionView> {
    const cookieName = `${this.cookiePrefix}refresh_token`;
    const tokenValue = req.cookies?.[cookieName];
    return this.authService.refresh(tokenValue, res);
  }

  @Get('session')
  @HttpCode(HttpStatus.OK)
  async getSession(@CurrentUser() user: AuthenticatedUser): Promise<SessionView> {
    return this.authService.getSession(user);
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const refreshCookieName = `${this.cookiePrefix}refresh_token`;
    const accessCookieName = `${this.cookiePrefix}access_token`;

    const refreshTokenValue = req.cookies?.[refreshCookieName];
    const authHeader = req.headers.authorization;
    const headerToken =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.substring(7)
        : undefined;
    const accessTokenValue = req.cookies?.[accessCookieName] || headerToken;

    await this.authService.logout(refreshTokenValue, accessTokenValue, res);
  }

  @Public()
  @Post('signup')
  @HttpCode(HttpStatus.CREATED)
  async signup(
    @Body() dto: SignupDto,
    @Req() req: Request,
  ): Promise<MessageResponse> {
    const ip = this.extractIp(req);
    return this.authService.signup(dto, ip);
  }

  @Public()
  @Post('forgot-password')
  @HttpCode(HttpStatus.ACCEPTED)
  async forgotPassword(
    @Body() dto: ForgotPasswordDto,
    @Req() req: Request,
  ): Promise<MessageResponse> {
    const ip = this.extractIp(req);
    return this.authService.forgotPassword(dto, ip);
  }

  @Public()
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  async resetPassword(
    @Body() dto: ResetPasswordDto,
  ): Promise<MessageResponse> {
    return this.authService.resetPassword(dto);
  }

  @Public()
  @Get('google')
  googleStart(
    @Query('next') next: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ): void {
    if (!this.googleOAuthService) {
      res.setHeader('Cache-Control', 'no-store');
      const webBaseUrl = this.configService
        .get<string>('WEB_BASE_URL', 'http://localhost:3000')
        .replace(/\/+$/, '');
      res.redirect(302, `${webBaseUrl}/login?oauthError=OAUTH_PROVIDER_DISABLED`);
      return;
    }
    this.googleOAuthService.startLogin(next, this.extractIp(req), res);
  }

  @Public()
  @Get('google/callback')
  async googleCallback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') error: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    if (!this.googleOAuthService) {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Referrer-Policy', 'no-referrer');
      const webBaseUrl = this.configService
        .get<string>('WEB_BASE_URL', 'http://localhost:3000')
        .replace(/\/+$/, '');
      res.redirect(302, `${webBaseUrl}/login?oauthError=OAUTH_PROVIDER_DISABLED`);
      return;
    }
    await this.googleOAuthService.handleCallback({ code, state, error }, req, res);
  }
}
