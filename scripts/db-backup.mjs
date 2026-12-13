#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createReadStream, createWriteStream, mkdtempSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT_DIR = fileURLToPath(new URL('../', import.meta.url));
const VALID_APP_ENVS = new Set(['local', 'staging', 'production']);

function isLoopbackOrInternalHost(hostname) {
  const normalized = hostname.trim().toLowerCase();
  return ['localhost', '127.0.0.1', '[::1]', 'minio', 'upward-english-minio'].includes(normalized);
}

function assertDirectDatabaseUrl(rawUrl, envName) {
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error(`${envName} debe ser una URL PostgreSQL válida`);
  }
  if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) {
    throw new Error(`${envName} debe usar protocolo postgresql:// o postgres://`);
  }
  const dbName = parsed.pathname.replace(/^\/+/, '');
  if (!dbName) {
    throw new Error(`${envName} debe incluir el nombre de la base de datos`);
  }
  if (parsed.hostname.toLowerCase().endsWith('.neon.tech') && parsed.hostname.toLowerCase().includes('-pooler.')) {
    throw new Error(`${envName} debe apuntar a la conexión directa de Neon, no al host -pooler`);
  }
  return parsed;
}

export function parseDatabaseName(connectionString) {
  const parsed = assertDirectDatabaseUrl(connectionString, 'DATABASE_URL');
  return parsed.pathname.replace(/^\/+/, '');
}

export function validateBackupConfig(env = process.env) {
  const rawAppEnv = (env.APP_ENV || 'production').trim().toLowerCase();
  if (!VALID_APP_ENVS.has(rawAppEnv)) {
    throw new Error('APP_ENV debe ser local, staging o production');
  }

  const dbSourceName = env.BACKUP_DATABASE_URL?.trim() ? 'BACKUP_DATABASE_URL' : 'MIGRATION_DATABASE_URL';
  const databaseUrl = (env.BACKUP_DATABASE_URL || env.MIGRATION_DATABASE_URL || '').trim();
  if (!databaseUrl) {
    throw new Error('Falta BACKUP_DATABASE_URL o MIGRATION_DATABASE_URL (conexión directa)');
  }
  assertDirectDatabaseUrl(databaseUrl, dbSourceName);

  const bucketName = (env.R2_BUCKET_NAME || '').trim();
  const accessKeyId = (env.R2_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (env.R2_SECRET_ACCESS_KEY || '').trim();
  const missingS3 = [];
  if (!bucketName) missingS3.push('R2_BUCKET_NAME');
  if (!accessKeyId) missingS3.push('R2_ACCESS_KEY_ID');
  if (!secretAccessKey) missingS3.push('R2_SECRET_ACCESS_KEY');
  if (missingS3.length > 0) {
    throw new Error(`Faltan variables de R2 requeridas: ${missingS3.join(', ')}`);
  }

  const rawEndpoint = (env.R2_ENDPOINT || '').trim();
  let endpoint;
  let forcePathStyle = false;

  if (rawEndpoint) {
    let parsedEndpoint;
    try {
      parsedEndpoint = new URL(rawEndpoint);
    } catch {
      throw new Error('R2_ENDPOINT debe ser una URL válida');
    }
    if (parsedEndpoint.username || parsedEndpoint.password || parsedEndpoint.search || parsedEndpoint.hash) {
      throw new Error('R2_ENDPOINT no debe incluir credenciales ni query string');
    }
    const isHttpLocal =
      parsedEndpoint.protocol === 'http:' &&
      rawAppEnv === 'local' &&
      isLoopbackOrInternalHost(parsedEndpoint.hostname);
    if (parsedEndpoint.protocol !== 'https:' && !isHttpLocal) {
      throw new Error('R2_ENDPOINT debe usar https:// fuera de entorno local controlado');
    }
    endpoint = parsedEndpoint.origin;
    forcePathStyle = true;
  } else {
    const accountId = (env.R2_ACCOUNT_ID || '').trim();
    if (!accountId) {
      throw new Error('Falta R2_ACCOUNT_ID o R2_ENDPOINT para conectar con Cloudflare R2');
    }
    endpoint = `https://${accountId}.r2.cloudflarestorage.com`;
  }

  const rawPrefix = (env.BACKUP_PREFIX || 'backups/db').trim().replace(/^\/+|\/+$/g, '');
  if (!rawPrefix || rawPrefix.includes('..')) {
    throw new Error('BACKUP_PREFIX debe ser un prefijo de ruta válido');
  }

  const rawRetention = (env.BACKUP_RETENTION_COUNT || '8').trim();
  if (!/^\d+$/.test(rawRetention) || Number(rawRetention) < 1) {
    throw new Error('BACKUP_RETENTION_COUNT debe ser un entero positivo');
  }

  return {
    appEnv: rawAppEnv,
    databaseUrl,
    bucketName,
    accessKeyId,
    secretAccessKey,
    endpoint,
    forcePathStyle,
    backupPrefix: rawPrefix,
    retentionCount: Number(rawRetention),
    pgDockerImage: (env.PG_DOCKER_IMAGE || '').trim(),
    pgDockerNetwork: (env.PG_DOCKER_NETWORK || '').trim(),
  };
}

export function buildBackupKey({ prefix = 'backups/db', appEnv, now = new Date() }) {
  const cleanPrefix = prefix.trim().replace(/^\/+|\/+$/g, '');
  const isoCompact = now
    .toISOString()
    .replace(/\.\d{3}Z$/, 'Z')
    .replace(/[-:]/g, '');
  return `${cleanPrefix}/${appEnv}/upward-english-${appEnv}-${isoCompact}.dump`;
}

export function selectExpiredBackupKeys(objects, retentionCount) {
  if (!Number.isInteger(retentionCount) || retentionCount < 1) {
    throw new Error('retentionCount debe ser un entero positivo');
  }
  const dumps = (objects || [])
    .filter((obj) => typeof obj?.Key === 'string' && obj.Key.endsWith('.dump'))
    .slice()
    .sort((a, b) => {
      const timeA = a.LastModified ? new Date(a.LastModified).getTime() : 0;
      const timeB = b.LastModified ? new Date(b.LastModified).getTime() : 0;
      if (timeB !== timeA) return timeB - timeA;
      return b.Key.localeCompare(a.Key);
    });

  if (dumps.length <= retentionCount) {
    return [];
  }
  return dumps.slice(retentionCount).map((obj) => obj.Key);
}

export function assertSafeRestoreTarget(sourceUrl, targetUrl, confirmTargetDb) {
  const sourceParsed = assertDirectDatabaseUrl(sourceUrl, 'BACKUP_DATABASE_URL');
  const targetParsed = assertDirectDatabaseUrl(targetUrl, 'RESTORE_DATABASE_URL');
  const targetDbName = targetParsed.pathname.replace(/^\/+/, '');
  const sourceDbName = sourceParsed.pathname.replace(/^\/+/, '');

  if (!confirmTargetDb || confirmTargetDb.trim() !== targetDbName) {
    throw new Error(
      `Confirmación obligatoria faltante o distinta: usa --confirm-target-db=${targetDbName}`,
    );
  }

  const sourcePort = sourceParsed.port || '5432';
  const targetPort = targetParsed.port || '5432';
  const sameTarget =
    sourceParsed.hostname.toLowerCase() === targetParsed.hostname.toLowerCase() &&
    sourcePort === targetPort &&
    sourceDbName === targetDbName;

  if (sameTarget) {
    throw new Error(
      'RESTORE_DATABASE_URL no puede apuntar a la misma base origen del respaldo',
    );
  }
}

export function buildPgToolInvocation({
  tool,
  pgDockerImage = '',
  pgDockerNetwork = '',
  mountDir = '',
  args = [],
}) {
  if (!pgDockerImage) {
    return { command: tool, args: [...args] };
  }

  const dockerArgs = ['run', '--rm', '-e', 'PGCONNECT_TIMEOUT=15'];
  if (pgDockerNetwork) {
    dockerArgs.push('--network', pgDockerNetwork);
  }
  if (mountDir) {
    dockerArgs.push('-v', `${mountDir}:/backup`);
  }
  dockerArgs.push(pgDockerImage, tool, ...args);
  return { command: 'docker', args: dockerArgs };
}

function createR2Client(config) {
  const require = createRequire(resolve(ROOT_DIR, 'apps/api/package.json'));
  const {
    S3Client,
    HeadBucketCommand,
    PutObjectCommand,
    HeadObjectCommand,
    ListObjectsV2Command,
    GetObjectCommand,
    DeleteObjectCommand,
  } = require('@aws-sdk/client-s3');

  const client = new S3Client({
    endpoint: config.endpoint,
    region: 'auto',
    forcePathStyle: config.forcePathStyle,
    // guardrails-ignore G-A09: reintentos del SDK S3, no intentos académicos ni campo del modelo retirado
    maxAttempts: 2,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });

  return {
    client,
    commands: {
      HeadBucketCommand,
      PutObjectCommand,
      HeadObjectCommand,
      ListObjectsV2Command,
      GetObjectCommand,
      DeleteObjectCommand,
    },
  };
}

function runPgTool({ tool, pgDockerImage, pgDockerNetwork, mountDir, args }) {
  const invocation = buildPgToolInvocation({
    tool,
    pgDockerImage,
    pgDockerNetwork,
    mountDir,
    args,
  });

  const result = spawnSync(invocation.command, invocation.args, {
    shell: false,
    encoding: 'utf8',
    env: { ...process.env, PGCONNECT_TIMEOUT: '15' },
    maxBuffer: 10 * 1024 * 1024,
  });

  if (result.error) {
    throw new Error(`No se pudo ejecutar ${tool}: ${result.error.message}`);
  }
  if (result.status !== 0) {
    const stderrSummary = (result.stderr || '').trim().split(/\r?\n/).slice(-5).join(' | ');
    throw new Error(
      `${tool} falló con código ${result.status}${stderrSummary ? `: ${stderrSummary}` : ''}`,
    );
  }
  return result.stdout || '';
}

async function computeFileSha256(filePath) {
  const hash = createHash('sha256');
  await pipeline(createReadStream(filePath), hash);
  return hash.digest('hex');
}

async function listBackupObjects(client, ListObjectsV2Command, config) {
  const prefix = `${config.backupPrefix}/${config.appEnv}/`;
  const objects = [];
  let continuationToken;

  do {
    const response = await client.send(
      new ListObjectsV2Command({
        Bucket: config.bucketName,
        Prefix: prefix,
        ContinuationToken: continuationToken,
      }),
    );
    if (Array.isArray(response.Contents)) {
      objects.push(...response.Contents);
    }
    continuationToken = response.IsTruncated ? response.NextContinuationToken : undefined;
  } while (continuationToken);

  return objects;
}

async function runCheck(config) {
  const { client, commands } = createR2Client(config);
  try {
    await client.send(new commands.HeadBucketCommand({ Bucket: config.bucketName }), {
      abortSignal: AbortSignal.timeout(10_000),
    });
    console.log(
      `Check OK: entorno=${config.appEnv}, bucket=${config.bucketName}, endpoint=${config.endpoint}`,
    );
  } finally {
    client.destroy();
  }
}

async function runBackup(config) {
  const workDir = mkdtempSync(join(tmpdir(), 'upward-db-backup-'));
  const backupKey = buildBackupKey({
    prefix: config.backupPrefix,
    appEnv: config.appEnv,
  });
  const fileName = basename(backupKey);
  const hostDumpPath = join(workDir, fileName);
  const toolDumpPath = config.pgDockerImage ? `/backup/${fileName}` : hostDumpPath;

  const { client, commands } = createR2Client(config);
  try {
    runPgTool({
      tool: 'pg_dump',
      pgDockerImage: config.pgDockerImage,
      pgDockerNetwork: config.pgDockerNetwork,
      mountDir: workDir,
      args: [
        '--format=custom',
        '--compress=gzip:6',
        '--no-owner',
        '--no-privileges',
        `--file=${toolDumpPath}`,
        config.databaseUrl,
      ],
    });

    const stats = statSync(hostDumpPath);
    if (stats.size <= 0) {
      throw new Error('pg_dump generó un archivo vacío');
    }

    runPgTool({
      tool: 'pg_restore',
      pgDockerImage: config.pgDockerImage,
      pgDockerNetwork: config.pgDockerNetwork,
      mountDir: workDir,
      args: ['--list', toolDumpPath],
    });

    const sha256 = await computeFileSha256(hostDumpPath);

    await client.send(
      new commands.PutObjectCommand({
        Bucket: config.bucketName,
        Key: backupKey,
        Body: createReadStream(hostDumpPath),
        ContentLength: stats.size,
        ContentType: 'application/octet-stream',
        Metadata: {
          sha256,
          app_env: config.appEnv,
          format: 'pg_custom',
        },
      }),
    );

    const head = await client.send(
      new commands.HeadObjectCommand({
        Bucket: config.bucketName,
        Key: backupKey,
      }),
    );
    if (head.ContentLength !== stats.size || head.Metadata?.sha256 !== sha256) {
      throw new Error('La verificación HeadObject en R2 no coincide en tamaño o sha256');
    }

    const objects = await listBackupObjects(client, commands.ListObjectsV2Command, config);
    const expiredKeys = selectExpiredBackupKeys(objects, config.retentionCount);
    for (const expiredKey of expiredKeys) {
      await client.send(
        new commands.DeleteObjectCommand({
          Bucket: config.bucketName,
          Key: expiredKey,
        }),
      );
    }

    console.log(
      `Respaldo completado: key=${backupKey}, bytes=${stats.size}, sha256=${sha256}, retenidos=${Math.min(objects.length, config.retentionCount)}, eliminados=${expiredKeys.length}`,
    );
  } finally {
    client.destroy();
    rmSync(workDir, { recursive: true, force: true });
  }
}

async function runRestore(config, { key, latest, confirmTargetDb }) {
  const targetUrl = (process.env.RESTORE_DATABASE_URL || '').trim();
  if (!targetUrl) {
    throw new Error('Falta RESTORE_DATABASE_URL para restaurar el respaldo');
  }
  assertSafeRestoreTarget(config.databaseUrl, targetUrl, confirmTargetDb);

  const workDir = mkdtempSync(join(tmpdir(), 'upward-db-restore-'));
  const { client, commands } = createR2Client(config);

  try {
    let targetKey = key;
    if (latest) {
      const objects = await listBackupObjects(client, commands.ListObjectsV2Command, config);
      const sorted = objects
        .filter((obj) => typeof obj?.Key === 'string' && obj.Key.endsWith('.dump'))
        .sort((a, b) => {
          const timeA = a.LastModified ? new Date(a.LastModified).getTime() : 0;
          const timeB = b.LastModified ? new Date(b.LastModified).getTime() : 0;
          if (timeB !== timeA) return timeB - timeA;
          return b.Key.localeCompare(a.Key);
        });
      if (sorted.length === 0) {
        throw new Error(
          `No se encontraron respaldos .dump bajo ${config.backupPrefix}/${config.appEnv}/`,
        );
      }
      targetKey = sorted[0].Key;
    }

    if (!targetKey) {
      throw new Error('Debes indicar --latest o --key=<clave-en-r2>');
    }

    const fileName = basename(targetKey);
    const hostDumpPath = join(workDir, fileName);
    const toolDumpPath = config.pgDockerImage ? `/backup/${fileName}` : hostDumpPath;

    const obj = await client.send(
      new commands.GetObjectCommand({
        Bucket: config.bucketName,
        Key: targetKey,
      }),
    );
    if (!obj.Body) {
      throw new Error(`El objeto ${targetKey} no contiene cuerpo descargable`);
    }

    await pipeline(obj.Body, createWriteStream(hostDumpPath));
    const downloadedSha = await computeFileSha256(hostDumpPath);
    const expectedSha = obj.Metadata?.sha256;
    if (expectedSha && expectedSha !== downloadedSha) {
      throw new Error('El sha256 del archivo descargado no coincide con los metadatos en R2');
    }

    runPgTool({
      tool: 'pg_restore',
      pgDockerImage: config.pgDockerImage,
      pgDockerNetwork: config.pgDockerNetwork,
      mountDir: workDir,
      args: [
        '--no-owner',
        '--no-privileges',
        '--exit-on-error',
        `--dbname=${targetUrl}`,
        toolDumpPath,
      ],
    });

    const verificationSql = [
      'SELECT',
      '(SELECT count(*) FROM _prisma_migrations) AS migrations,',
      '(SELECT count(*) FROM organizations) AS organizations,',
      '(SELECT count(*) FROM users) AS users,',
      '(SELECT count(*) FROM students) AS students,',
      '(SELECT count(*) FROM groups) AS groups,',
      '(SELECT count(*) FROM group_memberships) AS memberships,',
      '(SELECT count(*) FROM activities) AS activities,',
      '(SELECT count(*) FROM assignments) AS assignments,',
      '(SELECT count(*) FROM attempts) AS attempts,',
      '(SELECT count(*) FROM media_assets) AS media_assets,',
      '(SELECT count(*) FROM progress_events) AS progress_events;',
    ].join(' ');

    const countsOut = runPgTool({
      tool: 'psql',
      pgDockerImage: config.pgDockerImage,
      pgDockerNetwork: config.pgDockerNetwork,
      args: [targetUrl, '-t', '-A', '-F', ',', '-c', verificationSql],
    }).trim();

    console.log(
      `Restauración verificada: key=${targetKey}, sha256=${downloadedSha}, targetDb=${parseDatabaseName(targetUrl)}, conteos=${countsOut}`,
    );
  } finally {
    client.destroy();
    rmSync(workDir, { recursive: true, force: true });
  }
}

function parseCliArgs(argv) {
  let command = '';
  let key = '';
  let latest = false;
  let confirmTargetDb = '';

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      return { command: 'help' };
    }
    if (arg === '--check') {
      command = 'check';
    } else if (arg === 'backup' || arg === 'restore') {
      command = arg;
    } else if (arg === '--latest') {
      latest = true;
    } else if (arg.startsWith('--key=')) {
      key = arg.slice('--key='.length);
    } else if (arg === '--key' && argv[i + 1]) {
      key = argv[++i];
    } else if (arg.startsWith('--confirm-target-db=')) {
      confirmTargetDb = arg.slice('--confirm-target-db='.length);
    } else if (arg === '--confirm-target-db' && argv[i + 1]) {
      confirmTargetDb = argv[++i];
    } else {
      throw new Error(`Argumento no reconocido: ${arg}`);
    }
  }

  return { command, key, latest, confirmTargetDb };
}

function printHelp() {
  console.log('Uso:');
  console.log('  node scripts/db-backup.mjs --check');
  console.log('  node scripts/db-backup.mjs backup');
  console.log('  node scripts/db-backup.mjs restore [--latest | --key=<r2Key>] --confirm-target-db=<db>');
  console.log('');
  console.log('Variables requeridas:');
  console.log('  APP_ENV (local|staging|production), MIGRATION_DATABASE_URL (directa),');
  console.log('  R2_BUCKET_NAME, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_ACCOUNT_ID o R2_ENDPOINT.');
  console.log('  Para restore: RESTORE_DATABASE_URL (distinta de la base origen).');
}

async function main() {
  try {
    const parsed = parseCliArgs(process.argv.slice(2));
    if (parsed.command === 'help' || !parsed.command) {
      printHelp();
      if (!parsed.command) process.exitCode = 1;
      return;
    }
    const config = validateBackupConfig(process.env);
    if (parsed.command === 'check') {
      await runCheck(config);
    } else if (parsed.command === 'backup') {
      await runBackup(config);
    } else if (parsed.command === 'restore') {
      await runRestore(config, parsed);
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Error en respaldo/restauración');
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
