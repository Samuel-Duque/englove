import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const services = ['activities', 'attempts', 'reviews', 'students', 'groups', 'maintenance', 'me'];
const mutationNames = new Set(['update', 'updateMany', 'delete', 'deleteMany', 'upsert']);

function getServiceSourceFiles(service: string): string[] {
  if (service === 'me') {
    return [resolve(__dirname, '../src/auth/me.controller.ts')];
  }
  const dir = resolve(__dirname, `../src/${service}`);
  return readdirSync(dir)
    .filter(
      (name) =>
        name.endsWith('.ts') &&
        !name.endsWith('.spec.ts') &&
        !name.endsWith('.controller.ts') &&
        !name.endsWith('.module.ts'),
    )
    .map((name) => resolve(dir, name));
}

function hasTenantFilter(node: ts.Node): boolean {
  return (ts.isPropertyAssignment(node) && node.name.getText() === 'organization_id')
    || node.getChildren().some(hasTenantFilter);
}

describe('TEN-01: defensa tenant explícita en mutaciones', () => {
  it.each(services)('%s conserva organization_id en cada mutación', (service) => {
    const filePaths = getServiceSourceFiles(service);
    const missing: string[] = [];
    let mutations = 0;

    for (const filePath of filePaths) {
      const source = ts.createSourceFile(filePath, readFileSync(filePath, 'utf8'), ts.ScriptTarget.Latest, true);

      function visit(node: ts.Node): void {
        if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)
          && mutationNames.has(node.expression.name.text)) {
          mutations += 1;
          const args = node.arguments[0];
          const where = args && ts.isObjectLiteralExpression(args)
            ? args.properties.find((property) => ts.isPropertyAssignment(property)
              && property.name.getText(source) === 'where')
            : undefined;
          const hasTenant = where && ts.isPropertyAssignment(where)
            && ts.isObjectLiteralExpression(where.initializer)
            && hasTenantFilter(where.initializer);
          if (!hasTenant) {
            const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
            missing.push(`${service}:${line + 1} ${node.expression.getText(source)}`);
          }
        }
        ts.forEachChild(node, visit);
      }

      visit(source);
    }

    expect(mutations).toBeGreaterThan(0);
    expect(missing).toEqual([]);
  });

  it('SEC-01: auth.service.ts incluye organization_id explícito en cada mutación Prisma (incluidos todos los user.update)', () => {
    const filePaths = getServiceSourceFiles('auth');
    const prismaDelegates = new Set(['user', 'authSession', 'passwordResetToken', 'emailChangeRequest', 'userOAuthAccount']);
    const missing: string[] = [];
    let userUpdateCount = 0;
    let totalPrismaMutations = 0;

    for (const filePath of filePaths) {
      const source = ts.createSourceFile(filePath, readFileSync(filePath, 'utf8'), ts.ScriptTarget.Latest, true);

      function visit(node: ts.Node): void {
        if (
          ts.isCallExpression(node) &&
          ts.isPropertyAccessExpression(node.expression) &&
          mutationNames.has(node.expression.name.text) &&
          ts.isPropertyAccessExpression(node.expression.expression) &&
          prismaDelegates.has(node.expression.expression.name.text)
        ) {
          totalPrismaMutations += 1;
          if (
            node.expression.expression.name.text === 'user' &&
            node.expression.name.text === 'update'
          ) {
            userUpdateCount += 1;
          }
          const args = node.arguments[0];
          const where =
            args && ts.isObjectLiteralExpression(args)
              ? args.properties.find(
                  (property) =>
                    ts.isPropertyAssignment(property) && property.name.getText(source) === 'where',
                )
              : undefined;
          const hasTenant =
            where &&
            ts.isPropertyAssignment(where) &&
            ts.isObjectLiteralExpression(where.initializer) &&
            hasTenantFilter(where.initializer);
          if (!hasTenant) {
            const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
            missing.push(`auth:${line + 1} ${node.expression.getText(source)}`);
          }
        }
        ts.forEachChild(node, visit);
      }

      visit(source);
    }

    expect(userUpdateCount).toBeGreaterThanOrEqual(4);
    expect(totalPrismaMutations).toBeGreaterThan(10);
    expect(missing).toEqual([]);
  });
});
