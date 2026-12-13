import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scanE2eDirectory } from './check-e2e-quality.mjs';

describe('check-e2e-quality', () => {
  it('detecta waitForTimeout, acciones legadas y locator con data-testid e ignora código válido y comentarios', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-quality-'));
    try {
      const sampleFile = path.join(tempDir, 'sample.spec.ts');
      fs.writeFileSync(
        sampleFile,
        [
          '// page.fill("#id", "ignored")',
          '/* page.waitForTimeout(500) */',
          'await page.waitForTimeout(250);',
          'await page.fill("#email-input", "test@example.com");',
          'await expect(page.locator(\'[data-testid="hero-cta"]\')).toBeVisible();',
          'await expect(page.getByTestId("hero-cta")).toBeVisible();',
          'await page.evaluate(() => Boolean(document.querySelector(\'[data-testid="hero-cta"]\')));',
        ].join('\n'),
        'utf8',
      );

      const violations = scanE2eDirectory(tempDir);
      assert.equal(violations.length, 3);
      assert.deepEqual(
        violations.map((v) => v.rule),
        ['NO_WAIT_FOR_TIMEOUT', 'NO_LEGACY_PAGE_ACTION', 'USE_GET_BY_TEST_ID'],
      );
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('el directorio apps/web/e2e del repositorio pasa sin violaciones', () => {
    const e2eDir = path.resolve(process.cwd(), 'apps/web/e2e');
    const violations = scanE2eDirectory(e2eDir);
    assert.deepEqual(violations, []);
  });
});
