import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { Role } from '@upward-english/shared';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(),
}));

import { LoginClient, buildGoogleOAuthStartUrl } from '../src/app/(public)/login/login-client';
import {
  AUTH_ERROR_MAP,
  OAUTH_ERROR_ALLOWLIST,
  getOAuthErrorMessage,
} from '../src/lib/auth-errors';
import { buildContentSecurityPolicy } from '../src/lib/csp';
import { clearSharedSession, fetchSharedSession } from '../src/lib/auth-session';

function renderWithQueryClient(node: React.ReactElement): string {
  const client = new QueryClient();
  client.setQueryData(['auth', 'silent-refresh', null], false);
  return renderToStaticMarkup(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
}

describe('SPEC-13: Inicio de sesión con Google (Web + CSP + Higiene)', () => {
  it('SPEC-13 RF-9: LoginClient renderiza botón «Iniciar sesión con Google» con SVG local y separador «o» solo cuando googleOAuthEnabled=true', () => {
    const enabledHtml = renderWithQueryClient(
      <LoginClient demoAccounts={[]} googleOAuthEnabled={true} />,
    );
    expect(enabledHtml).toContain('Iniciar sesión con Google');
    expect(enabledHtml).toContain('data-testid="auth-google-login-button"');
    expect(enabledHtml).toContain('role="separator"');
    expect(enabledHtml).toContain('<svg');
    expect(enabledHtml).not.toContain('accounts.google.com/gsi');
    expect(enabledHtml).not.toContain('apis.google.com');

    const disabledHtml = renderWithQueryClient(
      <LoginClient demoAccounts={[]} googleOAuthEnabled={false} />,
    );
    expect(disabledHtml).not.toContain('Iniciar sesión con Google');
    expect(disabledHtml).not.toContain('data-testid="auth-google-login-button"');
  });

  it('SPEC-13 RF-9: AUTH_ERROR_MAP y getOAuthErrorMessage traducen solo códigos permitidos y neutralizan desconocidos', () => {
    expect(getOAuthErrorMessage(null)).toBeNull();
    expect(getOAuthErrorMessage('')).toBeNull();

    for (const code of OAUTH_ERROR_ALLOWLIST) {
      expect(AUTH_ERROR_MAP[code]).toBeTruthy();
      expect(getOAuthErrorMessage(code)).toBe(AUTH_ERROR_MAP[code]);
    }

    const injected = getOAuthErrorMessage('<script>alert(1)</script>');
    expect(injected).toBe(AUTH_ERROR_MAP.OAUTH_FAILED);
    expect(injected).not.toContain('<script>');
  });

  it('SPEC-13 RF-9: buildGoogleOAuthStartUrl conserva solo rutas internas seguras en next', () => {
    expect(buildGoogleOAuthStartUrl('https://api-staging.upwardenglish.app/', '/progreso')).toBe(
      'https://api-staging.upwardenglish.app/api/v1/auth/google?next=%2Fprogreso',
    );
    expect(buildGoogleOAuthStartUrl('https://api-staging.upwardenglish.app', '//evil.com')).toBe(
      'https://api-staging.upwardenglish.app/api/v1/auth/google',
    );
    expect(buildGoogleOAuthStartUrl('https://api-staging.upwardenglish.app', '/login')).toBe(
      'https://api-staging.upwardenglish.app/api/v1/auth/google',
    );
  });

  it('SPEC-13 RF-10: csp.ts no incluye dominios de Google en local, staging ni production', () => {
    for (const appEnv of ['local', 'staging', 'production']) {
      const csp = buildContentSecurityPolicy(appEnv);
      expect(csp).not.toContain('google.com');
      expect(csp).not.toContain('googleapis.com');
      expect(csp).not.toContain('gstatic.com');
      expect(csp).toContain("form-action 'self'");
    }
  });

  it('SPEC-13 RF-10: hidratación de sesión tras callback Google purga IndexedDB de usuarios previos y actualiza la época de sesión', async () => {
    clearSharedSession();
    const deletedEventIds: number[] = [];
    const originalWindow = globalThis.window;
    const originalFetch = globalThis.fetch;

    const fakeStorage = new Map<string, string>();
    const fakeEvents: Array<{ id: number; userId: string }> = [
      { id: 1, userId: 'prev-student-id' },
      { id: 2, userId: 'next-student-id' },
    ];

    try {
      const mockWindow = {
        location: { pathname: '/inicio', protocol: 'http:', hostname: 'localhost' },
        localStorage: {
          getItem: (k: string) => fakeStorage.get(k) ?? null,
          setItem: (k: string, v: string) => {
            fakeStorage.set(k, v);
          },
          removeItem: (k: string) => {
            fakeStorage.delete(k);
          },
        },
        indexedDB: {
          databases: async () => [{ name: 'upward_english_offline' }],
          deleteDatabase: () => ({}),
          open: () => {
            const req: {
              result: {
                objectStoreNames: { contains: (n: string) => boolean };
                transaction: () => {
                  objectStore: (storeName: string) => {
                    getAll: () => { result: unknown[]; onsuccess?: () => void };
                    delete: (key: number | string) => void;
                  };
                  oncomplete?: () => void;
                };
                close: () => void;
              };
              onsuccess?: () => void;
            } = {
              result: {
                objectStoreNames: {
                  contains: (n: string) => n === 'pendingEvents' || n === 'pendingUploads',
                },
                transaction: () => {
                  const tx: {
                    objectStore: (storeName: string) => {
                      getAll: () => { result: unknown[]; onsuccess?: () => void };
                      delete: (key: number | string) => void;
                    };
                    oncomplete?: () => void;
                  } = {
                    objectStore: (storeName: string) => ({
                      getAll: () => {
                        const r: { result: unknown[]; onsuccess?: () => void } = {
                          result: storeName === 'pendingEvents' ? [...fakeEvents] : [],
                        };
                        queueMicrotask(() => r.onsuccess?.());
                        return r;
                      },
                      delete: (key: number | string) => {
                        if (storeName === 'pendingEvents' && typeof key === 'number') {
                          deletedEventIds.push(key);
                          const idx = fakeEvents.findIndex((e) => e.id === key);
                          if (idx >= 0) fakeEvents.splice(idx, 1);
                        }
                      },
                    }),
                  };
                  setTimeout(() => tx.oncomplete?.(), 0);
                  return tx;
                },
                close: () => undefined,
              },
            };
            queueMicrotask(() => req.onsuccess?.());
            return req;
          },
        },
      };

      Reflect.set(globalThis, 'window', mockWindow);
      Reflect.set(globalThis, 'fetch', async () =>
        new Response(
          JSON.stringify({
            user: {
              id: 'next-student-id',
              name: 'Camila',
              email: 'camila@upwardenglish.app',
              role: Role.student,
            },
            student: {
              id: 'stu-2',
              ageSegment: 'teens',
              canSwitchInterface: true,
              level: 'A2',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

      const session = await fetchSharedSession(true);
      expect(session?.user.id).toBe('next-student-id');
      expect(deletedEventIds).toEqual([1]);
      expect(fakeEvents).toEqual([{ id: 2, userId: 'next-student-id' }]);
      const epochRaw = fakeStorage.get('upward_english_session_epoch') ?? '';
      expect(epochRaw).toContain('"uid":"next-student-id"');
      expect(epochRaw).toContain('"state":"active"');
    } finally {
      clearSharedSession();
      Reflect.set(globalThis, 'window', originalWindow);
      Reflect.set(globalThis, 'fetch', originalFetch);
    }
  });
});
