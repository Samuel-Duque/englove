import { expect, type Locator, type Page } from '@playwright/test';

export interface TouchTargetOptions {
  minWidth?: number;
  minHeight?: number;
  tolerancePx?: number;
  label?: string;
}

export interface FocusRingOptions {
  expectedColor: string;
  minWidthPx?: number;
  label?: string;
}

/**
 * Comprueba que el documento no presente desbordamiento horizontal en el viewport actual.
 */
export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(
    overflow.scrollWidth,
    `Horizontal overflow detected: scrollWidth (${overflow.scrollWidth}) > clientWidth (${overflow.clientWidth})`,
  ).toBeLessThanOrEqual(overflow.clientWidth);
}

/**
 * Comprueba que un control interactivo cumpla el área mínima táctil con tolerancia subpíxel explícita.
 */
export async function expectTouchTargetMinSize(
  locator: Locator,
  options: TouchTargetOptions = {},
): Promise<void> {
  const {
    minWidth = 48,
    minHeight = 48,
    tolerancePx = 0.5,
    label = 'touch target',
  } = options;

  const box = await locator.boundingBox();
  expect(box, `${label} boundingBox should not be null`).not.toBeNull();
  expect(
    box?.height ?? 0,
    `${label} height (${box?.height ?? 0}px) must be >= ${minHeight - tolerancePx}px`,
  ).toBeGreaterThanOrEqual(minHeight - tolerancePx);
  expect(
    box?.width ?? 0,
    `${label} width (${box?.width ?? 0}px) must be >= ${minWidth - tolerancePx}px`,
  ).toBeGreaterThanOrEqual(minWidth - tolerancePx);
}

/**
 * Comprueba que todos los elementos visibles de un localizador cumplan el área mínima táctil.
 */
export async function expectAllVisibleTouchTargetsMinSize(
  locator: Locator,
  options: TouchTargetOptions = {},
): Promise<void> {
  const baseLabel = options.label ?? 'touch target';
  const count = await locator.count();
  for (let i = 0; i < count; i++) {
    const item = locator.nth(i);
    if (await item.isVisible()) {
      await expectTouchTargetMinSize(item, {
        ...options,
        label: `${baseLabel}[${i}]`,
      });
    }
  }
}

/**
 * Comprueba que un elemento reciba un aro de foco visible con color y grosor mínimo esperados.
 */
export async function expectVisibleFocusRing(
  locator: Locator,
  options: FocusRingOptions,
): Promise<void> {
  const {
    expectedColor,
    minWidthPx = 2,
    label = 'focused element',
  } = options;

  await locator.scrollIntoViewIfNeeded();
  await locator.focus();
  const focusStyle = await locator.evaluate((el) => {
    const style = getComputedStyle(el);
    return {
      outlineColor: style.outlineColor,
      outlineWidth: style.outlineWidth,
      outlineStyle: style.outlineStyle,
    };
  });

  expect(focusStyle.outlineStyle, `${label} outlineStyle`).not.toBe('none');
  expect(focusStyle.outlineColor, `${label} outlineColor`).toBe(expectedColor);
  const parsedWidth = Number.parseFloat(focusStyle.outlineWidth);
  expect(
    Number.isFinite(parsedWidth) ? parsedWidth : 0,
    `${label} outlineWidth (${focusStyle.outlineWidth}) must be >= ${minWidthPx}px`,
  ).toBeGreaterThanOrEqual(minWidthPx);
}
