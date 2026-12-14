import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  assertSafeRestoreTarget,
  buildBackupKey,
  buildPgToolInvocation,
  parseDatabaseName,
  selectExpiredBackupKeys,
  validateBackupConfig,
} from './db-backup.mjs';

const validProdEnv = {
  APP_ENV: 'production',
  MIGRATION_DATABASE_URL: 'postgresql://user:pass@ep-cool-sky.us-east-1.aws.neon.tech/upward_prod?sslmode=require',
  R2_ACCOUNT_ID: '9762b50f57f7b7559823b3624d751e1a',
  R2_BUCKET_NAME: 'upward-english-prod',
  R2_ACCESS_KEY_ID: 'r2-access-key-test',
  R2_SECRET_ACCESS_KEY: 'r2-secret-key-test',
};

test('ENG-132: validateBackupConfig acepta configuración válida R2 y MinIO local', () => {
  const prod = validateBackupConfig(validProdEnv);
  assert.equal(prod.appEnv, 'production');
  assert.equal(prod.endpoint, 'https://9762b50f57f7b7559823b3624d751e1a.r2.cloudflarestorage.com');
  assert.equal(prod.forcePathStyle, false);
  assert.equal(prod.retentionCount, 8);
  assert.equal(prod.backupPrefix, 'backups/db');

  const local = validateBackupConfig({
    APP_ENV: 'local',
    BACKUP_DATABASE_URL: 'postgresql://postgres:postgres@postgres:5432/upward_english_load',
    R2_ENDPOINT: 'http://127.0.0.1:9000',
    R2_BUCKET_NAME: 'upward-english-dev',
    R2_ACCESS_KEY_ID: 'minioadmin',
    R2_SECRET_ACCESS_KEY: 'minioadmin',
    BACKUP_RETENTION_COUNT: '4',
  });
  assert.equal(local.appEnv, 'local');
  assert.equal(local.endpoint, 'http://127.0.0.1:9000');
  assert.equal(local.forcePathStyle, true);
  assert.equal(local.retentionCount, 4);
});

test('ENG-132: validateBackupConfig rechaza URL pooler de Neon, http fuera de local y faltantes sin exponer secretos', () => {
  assert.throws(
    () =>
      validateBackupConfig({
        ...validProdEnv,
        MIGRATION_DATABASE_URL:
          'postgresql://user:pass@ep-cool-sky-pooler.us-east-1.aws.neon.tech/upward_prod',
      }),
    /conexión directa de Neon, no al host -pooler/,
  );

  assert.throws(
    () =>
      validateBackupConfig({
        ...validProdEnv,
        R2_ENDPOINT: 'http://127.0.0.1:9000',
      }),
    /https:\/\/ fuera de entorno local/,
  );

  assert.throws(
    () =>
      validateBackupConfig({
        ...validProdEnv,
        R2_SECRET_ACCESS_KEY: '',
      }),
    (err) => {
      assert.match(err.message, /R2_SECRET_ACCESS_KEY/);
      assert.doesNotMatch(err.message, /r2-access-key-test/);
      return true;
    },
  );
});

test('ENG-132: buildBackupKey genera clave determinista por entorno y fecha UTC', () => {
  const key = buildBackupKey({
    prefix: '/backups/db/',
    appEnv: 'staging',
    now: new Date('2026-12-13T08:05:09.123Z'),
  });
  assert.equal(key, 'backups/db/staging/upward-english-staging-20261213T080509Z.dump');
});

test('ENG-132: selectExpiredBackupKeys conserva los más recientes y excluye objetos ajenos', () => {
  const objects = [
    { Key: 'backups/db/production/readme.txt', LastModified: '2026-10-01T00:00:00Z' },
    { Key: 'backups/db/production/d1.dump', LastModified: '2026-10-01T00:00:00Z' },
    { Key: 'backups/db/production/d2.dump', LastModified: '2026-10-08T00:00:00Z' },
    { Key: 'backups/db/production/d3.dump', LastModified: '2026-10-15T00:00:00Z' },
    { Key: 'backups/db/production/d4.dump', LastModified: '2026-10-22T00:00:00Z' },
  ];

  assert.deepEqual(selectExpiredBackupKeys(objects, 4), []);
  assert.deepEqual(selectExpiredBackupKeys(objects, 2), [
    'backups/db/production/d2.dump',
    'backups/db/production/d1.dump',
  ]);
});

test('ENG-132: assertSafeRestoreTarget exige confirmación exacta, distinto destino y sin -pooler', () => {
  const src = 'postgresql://postgres:postgres@127.0.0.1:5433/upward_english_load';
  const dst = 'postgresql://postgres:postgres@127.0.0.1:5433/upward_english_restore_drill';

  assert.equal(parseDatabaseName(dst), 'upward_english_restore_drill');
  assert.throws(() => assertSafeRestoreTarget(src, dst, ''), /--confirm-target-db=upward_english_restore_drill/);
  assert.throws(() => assertSafeRestoreTarget(src, dst, 'otra_db'), /--confirm-target-db=upward_english_restore_drill/);
  assert.throws(
    () => assertSafeRestoreTarget(src, src, 'upward_english_load'),
    /misma base origen/,
  );
  assert.throws(
    () =>
      assertSafeRestoreTarget(
        src,
        'postgresql://user:pass@ep-test-pooler.us-east-1.aws.neon.tech/upward_restore',
        'upward_restore',
      ),
    /conexión directa de Neon/,
  );

  assert.doesNotThrow(() => assertSafeRestoreTarget(src, dst, 'upward_english_restore_drill'));
});

test('ENG-132: buildPgToolInvocation soporta binario directo y contenedor postgres:18-alpine fijado', () => {
  const direct = buildPgToolInvocation({
    tool: 'pg_dump',
    args: ['--format=custom', 'postgresql://localhost/db'],
  });
  assert.equal(direct.command, 'pg_dump');
  assert.deepEqual(direct.args, ['--format=custom', 'postgresql://localhost/db']);

  const image =
    'postgres:18-alpine@sha256:160c9d77c84f677c94b26bd4756374f9e5a482a2d225b727776e4d8ad864bf58';
  const viaDocker = buildPgToolInvocation({
    tool: 'pg_restore',
    pgDockerImage: image,
    pgDockerNetwork: 'englove_default',
    mountDir: '/tmp/backup-dir',
    args: ['--list', '/backup/test.dump'],
  });
  assert.equal(viaDocker.command, 'docker');
  assert.deepEqual(viaDocker.args, [
    'run',
    '--rm',
    '-e',
    'PGCONNECT_TIMEOUT=15',
    '--network',
    'englove_default',
    '-v',
    '/tmp/backup-dir:/backup',
    image,
    'pg_restore',
    '--list',
    '/backup/test.dump',
  ]);
});
