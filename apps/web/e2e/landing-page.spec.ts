import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import path from 'node:path';
import {
  expectAllVisibleTouchTargetsMinSize,
  expectNoHorizontalOverflow,
  expectTouchTargetMinSize,
  expectVisibleFocusRing,
} from './helpers/assertions';
import { smokeApiUrl, smokeCredentials } from './session';

interface CollectedErrors {
  consoleErrors: string[];
  pageErrors: string[];
  failedRequests: string[];
  httpErrors: string[];
}

function attachErrorListeners(page: Page): CollectedErrors {
  const errors: CollectedErrors = {
    consoleErrors: [],
    pageErrors: [],
    failedRequests: [],
    httpErrors: [],
  };

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.consoleErrors.push(msg.text());
    }
  });

  page.on('pageerror', (err) => {
    if (!err.message.includes('cache-bypass')) {
      errors.pageErrors.push(err.message);
    }
  });

  page.on('requestfailed', (req) => {
    const failureText = req.failure()?.errorText ?? 'unknown failure';
    if (!failureText.includes('ERR_ABORTED')) {
      errors.failedRequests.push(`${req.method()} ${req.url()} (${failureText})`);
    }
  });

  page.on('response', (res) => {
    const status = res.status();
    const url = res.url();
    if (status >= 400 && !url.includes('favicon')) {
      errors.httpErrors.push(`${status} ${url}`);
    }
  });

  return errors;
}

function assertNoPageErrors(errors: CollectedErrors): void {
  expect(errors.httpErrors, `HTTP >=400 responses: ${errors.httpErrors.join('; ')}`).toEqual([]);
  expect(errors.failedRequests, `Failed requests: ${errors.failedRequests.join('; ')}`).toEqual([]);
  expect(errors.pageErrors, `Page errors: ${errors.pageErrors.join('; ')}`).toEqual([]);
  expect(errors.consoleErrors, `Console errors: ${errors.consoleErrors.join('; ')}`).toEqual([]);
}

test.describe('Landing Page Pública de Upward English', () => {
  test('1. Estructura completa, cabecera, imágenes, emblema, tokens, tipografía y exclusiones', async ({
    page,
    baseURL,
  }) => {
    const errors = attachErrorListeners(page);
    const response = await page.goto('/', { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);

    expect(response).not.toBeNull();
    expect(response?.status()).toBe(200);
    expect(new URL(page.url()).pathname).toBe('/');
    await expect(page).toHaveTitle(/Upward English/);

    // Sin elementos de prototipo ni bloques obsoletos
    await expect(page.locator('.studio-bar')).toHaveCount(0);
    await expect(page.locator('dialog')).toHaveCount(0);
    await expect(page.locator('iframe')).toHaveCount(0);
    await expect(page.locator('.hero-pills')).toHaveCount(0);
    await expect(page.locator('.brand-sub')).toHaveCount(0);
    await expect(page.locator('#pruebalo')).toHaveCount(0);
    await expect(page.locator('#kids-y-teens')).toHaveCount(0);
    await expect(page.locator('.challenge-card')).toHaveCount(0);
    await expect(page.locator('.microgames-explorer')).toHaveCount(0);
    await expect(page.locator('.age-comparator')).toHaveCount(0);
    await expect(page.locator('a[href="#main-content"]')).toHaveCount(1);

    // Bloque 1: Cabecera sticky con 4 anclas + Entrar + Crear mi cuenta
    const headerNav = page.getByRole('navigation', { name: 'Navegación principal' });
    const headerNavLinks = headerNav.getByRole('link');
    await expect(headerNavLinks).toHaveCount(4);
    const expectedAnchors = [
      { href: '#que-es', label: 'Qué es' },
      { href: '#juegos', label: 'Juegos' },
      { href: '#personalizada', label: 'Personalizada' },
      { href: '#como-funciona', label: 'Cómo empezar' },
    ];
    for (const [index, anchor] of expectedAnchors.entries()) {
      const link = headerNavLinks.nth(index);
      await expect(link).toHaveText(anchor.label);
      await expect(link).toHaveAttribute('href', anchor.href);
    }
    const headerActions = page.getByTestId('landing-header-actions');
    const headerLoginLink = headerActions.getByRole('link', { name: 'Entrar' });
    const headerSignupLink = headerActions.getByRole('link', { name: 'Crear mi cuenta' });
    await expect(headerLoginLink).toHaveAttribute('href', '/login');
    await expect(headerSignupLink).toHaveAttribute('href', '/registro');

    // Bloque 2: Hero (#inicio)
    const h1 = page.getByRole('heading', { level: 1 });
    await expect(h1).toHaveText('Aprende inglés jugando, hablando y descubriendo nuevas palabras');
    const heroActions = page.getByTestId('landing-hero-actions');
    const heroPrimary = heroActions.getByRole('link', { name: 'Empezar mi aventura' });
    const heroSecondary = heroActions.getByRole('link', { name: 'Descubre los juegos' });
    await expect(heroPrimary).toHaveAttribute('href', '/registro');
    await expect(heroSecondary).toHaveAttribute('href', '#juegos');
    await expectTouchTargetMinSize(heroPrimary, {
      minWidth: 48,
      minHeight: 54,
      label: 'hero primary CTA',
    });
    await expectTouchTargetMinSize(heroSecondary, {
      minWidth: 48,
      minHeight: 54,
      label: 'hero secondary CTA',
    });

    // Bloque 3: #que-es (3 pilares)
    const queEs = page.getByTestId('landing-section-what-is');
    await expect(queEs.getByRole('heading', { level: 2 })).toHaveText(
      '¿Qué hace especial a Upward English?',
    );
    await expect(queEs.getByTestId('landing-pillar-card')).toHaveCount(3);

    // Bloque 4: #juegos (ilustración + 3 tarjetas de beneficios)
    const juegos = page.getByTestId('landing-section-games');
    await expect(juegos.getByRole('heading', { level: 2 })).toHaveText(
      'Aprende inglés jugando, sin presión y con ganas de volver',
    );
    await expect(juegos.getByTestId('landing-benefit-card')).toHaveCount(3);

    // Bloque 5: #personalizada (postal docente + blockquote + 2 stickers + rejilla 2x2)
    const personalizada = page.getByTestId('landing-section-personalized');
    await expect(personalizada.getByRole('heading', { level: 2 })).toHaveText(
      'Una educación más personalizada',
    );
    await expect(personalizada.getByTestId('landing-teacher-postcard')).toHaveCount(1);
    await expect(personalizada.getByTestId('landing-teacher-quote')).toBeVisible();
    await expect(personalizada.getByTestId('landing-sticker-pill')).toHaveCount(2);
    await expect(personalizada.getByTestId('landing-personal-item')).toHaveCount(4);

    // Bloque 6: #como-funciona (3 pasos + franja de tranquilidad con 4 garantías)
    const comoFunciona = page.getByTestId('landing-section-how-it-works');
    await expect(comoFunciona.getByRole('heading', { level: 2 })).toHaveText(
      'Así empiezas tu aventura en 3 pasos',
    );
    await expect(comoFunciona.getByTestId('landing-step-item')).toHaveCount(3);
    await expect(comoFunciona.getByTestId('landing-trust-item')).toHaveCount(4);

    // Bloque 7a: Banner CTA final oscuro
    const ctaBanner = page.getByTestId('landing-cta-banner');
    await expect(ctaBanner.getByRole('heading', { level: 2 })).toHaveText(
      '¿Listo para descubrir cuánto inglés puedes aprender jugando?',
    );
    const ctaBannerActions = ctaBanner.getByTestId('landing-cta-banner-actions');
    const bannerSignupLink = ctaBannerActions.getByRole('link', { name: 'Crear mi cuenta' });
    const bannerLoginLink = ctaBannerActions.getByRole('link', { name: 'Ya tengo cuenta' });
    await expect(bannerSignupLink).toHaveAttribute('href', '/registro');
    await expect(bannerLoginLink).toHaveAttribute('href', '/login');

    // Bloque 7b: Footer de 4 columnas
    const footer = page.getByTestId('landing-footer');
    await expect(footer).toBeVisible();
    await expect(footer.getByTestId('landing-footer-column')).toHaveCount(4);
    await expect(footer.getByRole('link', { name: 'Crear cuenta' })).toHaveAttribute(
      'href',
      '/registro',
    );
    await expect(footer.getByRole('link', { name: 'Iniciar sesión' })).toHaveAttribute(
      'href',
      '/login',
    );
    await expect(footer.getByRole('link', { name: 'Recuperar contraseña' })).toHaveAttribute(
      'href',
      '/recuperar-contrasena',
    );
    await expect(footer.getByRole('link', { name: 'Términos y condiciones' })).toHaveAttribute(
      'href',
      '/terminos',
    );
    await expect(footer).toContainText('Niveles MCER A1 · A2 · B1 · B2');
    await expect(footer).toContainText('Plataforma educativa sin publicidad');

    // Las 3 imágenes editoriales cargan correctamente (incluyendo lazy al hacer scroll)
    const imagePaths = [
      '/landing/hero-expedition.webp',
      '/landing/games-adventure.webp',
      '/landing/speaking-journey.webp',
    ];
    for (const imgPath of imagePaths) {
      const img = page.locator(`img[src="${imgPath}"]`);
      await expect(img).toBeVisible();
      await img.scrollIntoViewIfNeeded();
      await expect
        .poll(
          () =>
            img.evaluate((node) => {
              if (!(node instanceof HTMLImageElement)) return false;
              return node.complete && node.naturalWidth > 0;
            }),
          { timeout: 10_000 },
        )
        .toBe(true);
      const altText = await img.getAttribute('alt');
      expect(altText?.trim().length ?? 0).toBeGreaterThan(20);
    }

    // Logotipo (estrella PNG transparente) presente en cabecera y footer
    const headerEmblem = page.getByTestId('landing-header-emblem');
    const footerEmblem = page.getByTestId('landing-footer-emblem');
    await expect(headerEmblem.locator("img[src='/brand/upward-star.png']")).toBeVisible();
    await expect(footerEmblem.locator("img[src='/brand/upward-star.png']")).toBeVisible();
    await expectTouchTargetMinSize(headerEmblem, {
      minWidth: 42,
      minHeight: 42,
      label: 'header emblem',
    });

    // Tokens visuales, colores de marca y tipografía
    const styles = await page.evaluate(() => {
      const root = document.querySelector('[data-testid="landing-root"]');
      const headerCta = document.querySelector('[data-testid="landing-header-actions"] a[href="/registro"]');
      const heroPrimaryEl = document.querySelector('[data-testid="landing-hero-actions"] a[href="/registro"]');
      const heroSecondaryEl = document.querySelector('[data-testid="landing-hero-actions"] a[href="#juegos"]');
      const bannerEl = document.querySelector('[data-testid="landing-cta-banner"]');
      const footerEl = document.querySelector('[data-testid="landing-footer"]');
      const h1El = document.querySelector('h1');
      const uiBtn = document.querySelector('[data-testid="landing-header-actions"] a');

      const htmlStyle = getComputedStyle(document.documentElement);
      return {
        landingBg: root ? getComputedStyle(root).backgroundColor : '',
        landingBodyFont: root ? getComputedStyle(root).fontFamily : '',
        h1Font: h1El ? getComputedStyle(h1El).fontFamily : '',
        uiFont: uiBtn ? getComputedStyle(uiBtn).fontFamily : '',
        varDisplay: htmlStyle.getPropertyValue('--font-upward-display').trim(),
        varBody: htmlStyle.getPropertyValue('--font-upward-body').trim(),
        varUi: htmlStyle.getPropertyValue('--font-upward-ui').trim(),
        headerCtaBg: headerCta ? getComputedStyle(headerCta).backgroundColor : '',
        heroPrimaryBg: heroPrimaryEl ? getComputedStyle(heroPrimaryEl).backgroundColor : '',
        heroSecondaryBg: heroSecondaryEl ? getComputedStyle(heroSecondaryEl).backgroundColor : '',
        bannerBgImage: bannerEl ? getComputedStyle(bannerEl).backgroundImage : '',
        footerBg: footerEl ? getComputedStyle(footerEl).backgroundColor : '',
      };
    });

    expect(styles.landingBg).toBe('rgb(255, 249, 236)'); // #FFF9EC
    expect(styles.headerCtaBg).toBe('rgb(198, 71, 11)'); // #C6470B
    expect(styles.heroPrimaryBg).toBe('rgb(185, 37, 29)'); // #B9251D
    expect(styles.heroSecondaryBg).toBe('rgb(255, 202, 58)'); // #FFCA3A
    expect(styles.bannerBgImage).toContain('rgb(43, 21, 10)'); // #2B150A
    expect(styles.bannerBgImage).toContain('rgb(62, 32, 17)'); // #3E2011
    expect(styles.footerBg).toBe('rgb(35, 18, 9)'); // #231209

    expect(styles.varDisplay.length > 0 || /bricolage/i.test(styles.h1Font)).toBe(true);
    expect(styles.varBody.length > 0 || /nunito/i.test(styles.landingBodyFont)).toBe(true);
    expect(styles.varUi.length > 0 || /jakarta/i.test(styles.uiFont)).toBe(true);
    expect(styles.h1Font.toLowerCase()).toMatch(/bricolage/);
    expect(styles.landingBodyFont.toLowerCase()).toMatch(/nunito/);
    expect(styles.uiFont.toLowerCase()).toMatch(/jakarta/);

    // Verificación de foco visible por teclado en superficie clara (#1D4ED8) y oscura (#FFCA3A)
    await expectVisibleFocusRing(heroPrimary, {
      expectedColor: 'rgb(29, 78, 216)',
      minWidthPx: 2,
      label: 'hero primary CTA',
    });
    await expectVisibleFocusRing(bannerLoginLink, {
      expectedColor: 'rgb(255, 202, 58)',
      minWidthPx: 2,
      label: 'CTA banner login link',
    });

    // Cero menciones a "microjuegos", jerga técnica ni exclusiones del piloto (CONTEXT.md §2.4)
    const visibleText = await page.locator('body').innerText();
    expect(visibleText).not.toMatch(/microjuegos?/i);
    expect(visibleText).not.toMatch(
      /\b(next\.?js|indexeddb|rbac|backend|base de datos|supabase|postgresql|prisma|vinext|cloudflare)\b/i,
    );
    expect(visibleText).not.toMatch(
      /\b(google play|app store|capacitor|phaser|educaplay|wompi|epayco|stripe|suscripci[oó]n|suscripciones|tarifa|precio|descuento|prueba gratis|cuenta de padres|portal de padres)\b/i,
    );

    if (baseURL) {
      expect(page.url()).toContain(baseURL.replace(/\/$/, ''));
    }
    assertNoPageErrors(errors);
  });

  test('2. Navegación real desde / hacia /login, /registro, /recuperar-contrasena y /terminos (HTTP 200)', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const routes = [
      {
        label: 'Entrar',
        scopeTestId: 'landing-header-actions',
        expectedPath: '/login',
        expectedHeading: /Inicia sesión/,
      },
      {
        label: 'Empezar mi aventura',
        scopeTestId: 'landing-hero-actions',
        expectedPath: '/registro',
        expectedHeading: /Crea tu cuenta/,
      },
      {
        label: 'Recuperar contraseña',
        scopeTestId: 'landing-footer',
        expectedPath: '/recuperar-contrasena',
        expectedHeading: /Recuperar contraseña/,
      },
      {
        label: 'Términos y condiciones',
        scopeTestId: 'landing-footer',
        expectedPath: '/terminos',
        expectedHeading: /Términos y Condiciones de Uso/,
      },
    ];

    for (const item of routes) {
      const errors = attachErrorListeners(page);
      await page.goto('/', { waitUntil: 'load' });
      const link = page.getByTestId(item.scopeTestId).getByRole('link', { name: item.label });
      await link.scrollIntoViewIfNeeded();
      await link.click();
      await page.waitForURL(new RegExp(`${item.expectedPath}$`), { timeout: 20_000 });
      await expect(page.getByRole('heading', { level: 1 })).toContainText(item.expectedHeading);

      const docRes = await page.request.get(item.expectedPath);
      expect(docRes.status()).toBe(200);
      assertNoPageErrors(errors);
    }
  });

  test('3. Flujo real /inicio + /login + proxy.ts contra API local y PostgreSQL Docker', { tag: '@fullstack' }, async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const { email, password } = smokeCredentials('kids');
    const healthRes = await page.request.get(`${smokeApiUrl}/health`);
    expect(healthRes.status(), 'Local API /health debe estar activa').toBe(200);

    const errors = attachErrorListeners(page);

    // 3.1 /inicio sin sesión redirige a /login?next=%2Finicio
    await page.goto('/inicio', { waitUntil: 'load' });
    await expect(page).toHaveURL(/\/login\?next=%2Finicio/);

    // 3.2 Login real con usuario seed en Docker Postgres -> redirige a /inicio (HTTP 200)
    await page.getByLabel('Correo electrónico').fill(email);
    await page.getByLabel('Contraseña', { exact: true }).fill(password);

    const [loginResponse] = await Promise.all([
      page.waitForResponse(
        (res) => res.url().includes('/api/v1/auth/login') && res.request().method() === 'POST',
      ),
      page.getByRole('button', { name: 'Entrar', exact: true }).click(),
    ]);
    expect(loginResponse.status()).toBe(200);

    await page.waitForURL(/\/inicio$/, { timeout: 20_000 });
    await expect(page.getByRole('heading', { level: 1 })).toContainText('¡Hola, Lucas Diaz!', {
      timeout: 15_000,
    });

    // 3.3 Navegar a / estando autenticado redirige a /inicio (proxy.ts)
    const rootRedirectRes = await page.goto('/', { waitUntil: 'load' });
    expect(rootRedirectRes?.status()).toBe(200);
    await expect(page).toHaveURL(/\/inicio$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('¡Hola, Lucas Diaz!', {
      timeout: 15_000,
    });

    assertNoPageErrors(errors);

    // Cierre de sesión limpio para no dejar cookies activas
    await page.getByRole('button', { name: 'Salir', exact: true }).click();
    await page.waitForURL(/\/login/, { timeout: 15_000 });
  });

  test('4. Layout responsive (1280x900, 800x1280, 390x844), menú móvil, objetivos táctiles >=48px, axe WCAG 2.2 AA y capturas', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const screenshotDir = process.env.LANDING_SCREENSHOT_DIR;
    const viewports = [
      { name: 'desktop', width: 1280, height: 900, file: 'landing-desktop.png' },
      { name: 'tablet', width: 800, height: 1280, file: 'landing-tablet.png' },
      { name: 'mobile', width: 390, height: 844, file: 'landing-mobile.png' },
    ] as const;

    for (const vp of viewports) {
      const errors = attachErrorListeners(page);
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/', { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);

      // Cero desbordamiento horizontal
      await expectNoHorizontalOverflow(page);

      const headerNav = page.getByRole('navigation', { name: 'Navegación principal' });
      const headerActions = page.getByTestId('landing-header-actions');
      const heroActions = page.getByTestId('landing-hero-actions');
      const ctaBannerActions = page.getByTestId('landing-cta-banner-actions');
      const footer = page.getByTestId('landing-footer');

      // Objetivos táctiles >= 48px en controles principales, enlaces de cabecera y footer
      await expectAllVisibleTouchTargetsMinSize(headerNav.getByRole('link'), {
        label: `headerNav[${vp.name}]`,
      });
      await expectAllVisibleTouchTargetsMinSize(headerActions.getByRole('link'), {
        label: `headerActions[${vp.name}]`,
      });
      await expectAllVisibleTouchTargetsMinSize(heroActions.getByRole('link'), {
        label: `heroActions[${vp.name}]`,
      });
      await expectAllVisibleTouchTargetsMinSize(ctaBannerActions.getByRole('link'), {
        label: `ctaBannerActions[${vp.name}]`,
      });
      await expectAllVisibleTouchTargetsMinSize(footer.getByRole('link'), {
        label: `footerLinks[${vp.name}]`,
      });

      const menuBtn = page.getByTestId('landing-mobile-menu-toggle');

      if (vp.name === 'desktop' || vp.name === 'tablet') {
        // En escritorio (1280) y tablet (800 > 680) se conserva cabecera horizontal compacta
        await expect(headerNav).toBeVisible();
        await expect(headerActions).toBeVisible();
        await expect(menuBtn).toBeHidden();

        if (screenshotDir) {
          await page.screenshot({
            path: path.join(screenshotDir, vp.file),
            fullPage: false,
          });
        }
      } else {
        // Móvil (390 <= 680): oculta nav/acciones de escritorio y muestra landing-mobile-menu-toggle >= 48x48
        await expect(headerNav).toBeHidden();
        await expect(headerActions).toBeHidden();
        await expect(menuBtn).toBeVisible();
        await expectTouchTargetMinSize(menuBtn, { label: 'mobile menu toggle' });
        await expect(menuBtn).toHaveAttribute('aria-expanded', 'false');

        // Captura de ventana completa antes de abrir el menú móvil
        if (screenshotDir) {
          await page.screenshot({
            path: path.join(screenshotDir, vp.file),
            fullPage: false,
          });
        }

        await menuBtn.click();
        await expect(menuBtn).toHaveAttribute('aria-expanded', 'true');
        const mobileNav = page.getByTestId('landing-mobile-menu-panel');
        await expect(mobileNav).toBeVisible();
        await expect(mobileNav.locator('a[href^="#"]')).toHaveCount(4);
        await expect(mobileNav.getByRole('link', { name: 'Entrar' })).toBeVisible();
        await expect(mobileNav.getByRole('link', { name: 'Crear mi cuenta' })).toBeVisible();

        await expectNoHorizontalOverflow(page);

        await page.keyboard.press('Escape');
        await expect(menuBtn).toHaveAttribute('aria-expanded', 'false');
        await expect(mobileNav).toBeHidden();
      }

      // Auditoría WCAG 2.2 AA con @axe-core/playwright en cada viewport
      const axeResults = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(
        axeResults.violations,
        `Axe violations at ${vp.name}: ${JSON.stringify(axeResults.violations, null, 2)}`,
      ).toEqual([]);

      assertNoPageErrors(errors);
    }
  });
});
