import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RULES = [
  {
    id: 'NO_WAIT_FOR_TIMEOUT',
    pattern: /\bwaitForTimeout\s*\(/,
    message: 'Evita waitForTimeout(); usa aserciones web-first (expect().toBeVisible, waitForResponse, etc.).',
  },
  {
    id: 'NO_LEGACY_PAGE_ACTION',
    pattern: /\bpage\.(click|fill|type|check|selectOption)\s*\(/,
    message: 'Evita acciones legadas page.<accion>(selector); usa page.getByRole/getByLabel/getByTestId.<accion>().',
  },
  {
    id: 'USE_GET_BY_TEST_ID',
    pattern: /\.locator\(\s*['"`][^'"`]*data-testid/,
    message: 'Usa getByTestId() en lugar de .locator("[data-testid=...]").',
  },
];

function collectTsFiles(dirPath) {
  const results = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules') continue;
      results.push(...collectTsFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      results.push(fullPath);
    }
  }
  return results;
}

/**
 * Scans all `.ts` files under `dirPath` for legacy Playwright E2E patterns.
 */
export function scanE2eDirectory(dirPath) {
  const violations = [];
  if (!fs.existsSync(dirPath)) return violations;

  for (const filePath of collectTsFiles(dirPath)) {
    const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
    for (let index = 0; index < lines.length; index += 1) {
      const trimmed = lines[index].trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*')) {
        continue;
      }
      for (const rule of RULES) {
        if (rule.pattern.test(lines[index])) {
          violations.push({
            file: path.relative(dirPath, filePath),
            line: index + 1,
            rule: rule.id,
            message: rule.message,
            snippet: trimmed,
          });
        }
      }
    }
  }
  return violations;
}

const isCliEntry =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]).toLowerCase() === path.resolve(fileURLToPath(import.meta.url)).toLowerCase();

if (isCliEntry) {
  const targetDir = process.argv[2]
    ? path.resolve(process.argv[2])
    : path.resolve(process.cwd(), 'apps/web/e2e');
  const violations = scanE2eDirectory(targetDir);

  if (violations.length > 0) {
    console.error(`Se encontraron ${violations.length} problema(s) de calidad E2E en ${targetDir}:`);
    for (const v of violations) {
      console.error(`- [${v.rule}] ${v.file}:${v.line} -> ${v.message}`);
      console.error(`  ${v.snippet}`);
    }
    process.exit(1);
  }

  console.log(`check:e2e-quality OK — 0 violaciones en ${targetDir}`);
}
