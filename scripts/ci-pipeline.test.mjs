import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';

const workflow = parse(readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8'));
const turbo = JSON.parse(readFileSync(new URL('../turbo.json', import.meta.url), 'utf8'));
const compose = parse(readFileSync(new URL('../docker-compose.yml', import.meta.url), 'utf8'));
test('SEG-01: dependencias moderadas/altas bloquean la compuerta de calidad', () => {
  assert.ok(workflow.jobs['quality-gates'].steps.some(step => step.run === 'pnpm audit --prod --audit-level=moderate'));
});
test('CI-01: fallo de navegador bloquea promoción y conserva evidencia', () => {
  const e2e = workflow.jobs['e2e-tests'];
  assert.ok(e2e.steps.some(step => step.run === 'pnpm test:e2e --project=mocked-ci' && !step['continue-on-error']));
  assert.ok(!e2e['continue-on-error']);
  assert.ok(workflow.jobs['staging-deploy'].needs.includes('e2e-tests'));
  assert.ok(e2e.steps.some(step => step.uses?.startsWith('actions/upload-artifact@') && step.if === 'always()'));
});
test('CI-02: la base efímera se migra y las pruebas la reciben bajo Turbo strict', () => {
  const quality = workflow.jobs['quality-gates'];
  assert.equal(quality.services.postgres.image, 'postgres:18-alpine');
  assert.match(quality.env.DATABASE_URL, /127\.0\.0\.1:5433\/upward_english_ci$/);
  assert.equal(quality.env.REQUIRE_POSTGRES_TESTS, '1');
  const migration = quality.steps.findIndex(step => step.run === 'pnpm db:migrate');
  const tests = quality.steps.findIndex(step => step.run === 'pnpm test');
  assert.ok(migration >= 0 && tests > migration);
  assert.ok(quality.steps.findIndex(step => step.run === 'pnpm build') < tests);
  assert.equal(turbo.tasks.test.cache, false);
  for (const key of ['DATABASE_URL', 'REQUIRE_POSTGRES_TESTS', 'RUN_AUDIT_MIGRATION_POSTGRES', 'AUDIT_MIGRATION_ADMIN_URL']) {
    assert.ok(turbo.tasks.test.passThroughEnv.includes(key));
  }
});
test('CI-BLOCK-02: las pruebas de calidad disponen de MinIO privado y herramientas de audio', () => {
  const quality = workflow.jobs['quality-gates'];
  const minio = quality.services.minio;
  assert.equal(minio.command, 'server /data');
  assert.ok(minio.ports.includes('127.0.0.1:9000:9000'));
  assert.equal(quality.env.R2_ENDPOINT, 'http://127.0.0.1:9000');
  assert.equal(quality.env.R2_BUCKET_NAME, 'upward-english-dev');
  assert.equal(quality.env.R2_ACCESS_KEY_ID, minio.env.MINIO_ROOT_USER);
  assert.equal(quality.env.R2_SECRET_ACCESS_KEY, minio.env.MINIO_ROOT_PASSWORD);
  assert.ok(turbo.tasks.test.passThroughEnv.includes('R2_*'));

  const tests = quality.steps.findIndex(step => step.run === 'pnpm test');
  const bucket = quality.steps.findIndex(step => step.run?.includes('mc mb --ignore-existing'));
  const media = quality.steps.findIndex(step => step.run?.includes('apt-get install -y --no-install-recommends ffmpeg'));
  assert.ok(bucket >= 0 && bucket < tests);
  assert.ok(media >= 0 && media < tests);
  assert.match(quality.steps[bucket].run, /minio\/health\/ready/);
  assert.ok(quality.steps[bucket].run.includes('mc anonymous set none "ci/$R2_BUCKET_NAME"'));
  assert.match(quality.steps[media].run, /^ffmpeg -version$/m);
  assert.match(quality.steps[media].run, /^ffprobe -version$/m);
});
test('CI-BLOCK-02: la API puede inicializar su configuración en las pruebas bajo Turbo strict', () => {
  const { env } = workflow.jobs['quality-gates'];
  assert.equal(env.WEB_BASE_URL, 'http://localhost:3000');
  assert.equal(env.MAIL_FROM, 'ci@example.invalid');
  for (const key of ['WEB_BASE_URL', 'MAIL_FROM']) {
    assert.ok(turbo.tasks.test.passThroughEnv.includes(key));
  }
});
test('CI-BLOCK-02: fullstack es manual, siembra una base efímera y espera la API', () => {
  const fullstack = workflow.jobs.fullstack;
  assert.deepEqual(fullstack.services, workflow.jobs['quality-gates'].services);
  assert.equal(fullstack.env.DATABASE_URL, fullstack.env.MIGRATION_DATABASE_URL);
  assert.equal(fullstack.env.DATABASE_URL, workflow.jobs['quality-gates'].env.DATABASE_URL);
  assert.equal(fullstack.env.APP_ENV, 'local');
  assert.equal(fullstack.env.NEXT_PUBLIC_API_URL, fullstack.env.API_URL);
  assert.equal(workflow.on.workflow_dispatch.inputs.fullstack.type, 'boolean');
  assert.equal(workflow.on.workflow_dispatch.inputs.fullstack.default, false);
  assert.match(fullstack.if, /workflow_dispatch.*&& inputs\.fullstack/);
  assert.match(workflow.jobs['staging-deploy'].if, /!inputs\.fullstack/);

  const scripts = fullstack.steps.map(step => step.run);
  const bucket = scripts.findIndex(run => run?.includes('mc mb --ignore-existing'));
  const migration = scripts.indexOf('pnpm db:migrate');
  const seed = scripts.indexOf('pnpm seed:dev');
  const browser = scripts.findIndex(run => run?.includes('test:e2e --project=fullstack'));
  assert.ok(bucket >= 0 && bucket < migration && migration < seed && seed < browser);
  assert.match(scripts[browser], /node dist\/src\/main\.js[\s\S]*\$API_URL\/health[\s\S]*--project=fullstack/);
});
test('DEPLOY-WEB-01: Wrangler conserva el Worker activo y los dominios de cada entorno', () => {
  const { env } = JSON.parse(readFileSync(new URL('../apps/web/wrangler.jsonc', import.meta.url), 'utf8'));
  assert.equal(env.staging.name, 'upward-english-web-staging-staging');
  assert.equal(env.staging.vars.API_URL, 'https://api-staging.upwardenglish.app');
  assert.deepEqual(env.staging.routes, [
    { pattern: 'upwardenglish.app', custom_domain: true },
    { pattern: 'app-staging.upwardenglish.app', custom_domain: true },
  ]);
  assert.equal(env.production.vars.API_URL, 'https://api.upwardenglish.app');
  assert.deepEqual(env.production.routes, [
    { pattern: 'app.upwardenglish.app', custom_domain: true },
  ]);
});
test('OPS-01: promoción serializada, condicionada y construida para staging', () => {
  const deployment = workflow.jobs['staging-deploy'];
  assert.equal(deployment.concurrency['cancel-in-progress'], false);
  assert.equal(deployment.environment, 'staging');
  assert.ok(deployment.needs.includes('docker-build'));
  assert.match(deployment.if, /STAGING_DEPLOY_ENABLED/);
  assert.equal(deployment.env.CLOUDFLARE_ENV, 'staging');
  assert.equal(deployment.env.NEXT_PUBLIC_SENTRY_DSN, '${{ vars.NEXT_PUBLIC_SENTRY_DSN }}');
  assert.ok(turbo.tasks.build.env.includes('NEXT_PUBLIC_*'));
  for (const key of ['CLOUDFLARE_ENV', 'API_URL', 'COOKIE_PREFIX']) assert.ok(turbo.tasks.build.env.includes(key));
  assert.equal(parse(readFileSync(new URL('../render.yaml', import.meta.url), 'utf8')).services[0].autoDeployTrigger, 'off');
});
test('SUPPLY-01: GitHub Actions y contenedores locales quedan fijados por digest/commit SHA inmutable', () => {
  for (const job of Object.values(workflow.jobs)) {
    for (const step of job.steps ?? []) {
      if (typeof step.uses === 'string') {
        assert.match(step.uses, /^[^@]+@[0-9a-f]{40}$/, `La acción ${step.uses} debe estar fijada por SHA de 40 caracteres`);
      }
    }
  }
  for (const service of ['minio', 'minio-init', 'mailpit']) {
    assert.match(compose.services[service].image, /@sha256:[0-9a-f]{64}$/);
  }
  for (const name of ['quality-gates', 'fullstack']) {
    const job = workflow.jobs[name];
    assert.equal(job.services.minio.image, compose.services.minio.image);
    assert.ok(job.steps.some(step => step.run?.includes(`${compose.services['minio-init'].image} -ec`)));
  }
});
test('CI-BLOCK-01: overrides de supply chain parchan effect >= 3.22.1 y esbuild >= 0.28.1 y el lockfile no retiene versiones vulnerables', () => {
  const workspace = parse(readFileSync(new URL('../pnpm-workspace.yaml', import.meta.url), 'utf8'));
  const effectOverride = workspace.overrides?.['effect@<=3.22.0'];
  const esbuildOverride = workspace.overrides?.['esbuild@>=0.27.3 <0.28.1'];
  assert.ok(effectOverride, 'Debe existir override para effect@<=3.22.0');
  assert.match(String(effectOverride), /^(?:>=)?3\.(?:22\.[1-9]\d*|2[3-9]\.\d+|[3-9]\d*\.\d+)/);
  assert.ok(esbuildOverride, 'Debe existir override para esbuild@>=0.27.3 <0.28.1');
  assert.match(String(esbuildOverride), /^(?:>=)?0\.(?:28\.[1-9]\d*|29\.\d+|[3-9]\d*\.\d+)/);

  const lockfile = readFileSync(new URL('../pnpm-lock.yaml', import.meta.url), 'utf8');
  assert.doesNotMatch(lockfile, /^\s*effect@(?:[0-2]\.|3\.(?:[01]?\d\.|2[01]\.|22\.0\b))/m);
  assert.doesNotMatch(lockfile, /^\s*tinypool@(?:[01]\.|2\.0\.|2\.1\.[01]\b)/m);
});
test('B3-01: turbo.json optimiza caché de db:generate, inputs acotados y test sin depender de build', () => {
  assert.deepEqual(turbo.globalDependencies, ['.nvmrc', 'pnpm-workspace.yaml']);
  assert.deepEqual(turbo.tasks.build.outputs, ['dist/**']);
  assert.ok(!turbo.tasks.build.outputs.some(pattern => pattern.includes('.next')));
  assert.deepEqual(turbo.tasks.typecheck.outputs, []);
  assert.deepEqual(turbo.tasks.lint.outputs, []);
  assert.deepEqual(turbo.tasks.test.dependsOn, ['^build', 'db:generate']);
  assert.ok(!turbo.tasks.test.dependsOn.includes('build'));
  assert.notEqual(turbo.tasks['db:generate'].cache, false);
  assert.deepEqual(turbo.tasks['db:generate'].inputs, ['prisma/schema.prisma', 'prisma.config.ts']);
  assert.ok(turbo.tasks['db:generate'].outputs.some(pattern => pattern.includes('.prisma')));
  for (const name of ['build', 'lint', 'typecheck']) {
    assert.ok(Array.isArray(turbo.tasks[name].inputs) && turbo.tasks[name].inputs.length > 0, `${name} debe declarar inputs`);
  }
});
test('B3-02 (PERF-MEM-01): Dockerfile fija digest sha256, heap 256MB, HEALTHCHECK y .dockerignore excluye raíces web/docs', () => {
  const dockerfile = readFileSync(new URL('../apps/api/Dockerfile', import.meta.url), 'utf8');
  const fromLines = dockerfile.match(/^FROM\s+.+$/gm) ?? [];
  assert.equal(fromLines.length, 4);
  const externalFromLines = fromLines.filter(line => line.includes('node:24-alpine'));
  assert.equal(externalFromLines.length, 2);
  for (const line of externalFromLines) {
    assert.match(line, /^FROM\s+node:24-alpine@sha256:[0-9a-f]{64}\s+AS\s+(base|runner)$/);
  }
  assert.match(dockerfile, /ENV NODE_OPTIONS="--max-old-space-size=256"/);
  assert.match(dockerfile, /HEALTHCHECK\s+.*\/health/);

  const dockerignore = readFileSync(new URL('../.dockerignore', import.meta.url), 'utf8');
  for (const required of ['apps/web/**', '!apps/web/package.json', '.agents/', 'planning/', 'specs/', 'design-proposals/']) {
    assert.ok(dockerignore.includes(required), `.dockerignore debe incluir ${required}`);
  }

  const renderConfig = parse(readFileSync(new URL('../render.yaml', import.meta.url), 'utf8'));
  assert.equal(renderConfig.services.length, 2);
  for (const svc of renderConfig.services) {
    assert.equal(svc.numInstances, 1);
    assert.equal(svc.autoDeployTrigger, 'off');
    assert.equal(svc.healthCheckPath, '/health');
  }
});
test('ENG-130: la suite E2E de los tres flujos contra staging corre tras desplegar o por disparo manual, exige secretos y conserva evidencia', () => {
  assert.equal(workflow.on.workflow_dispatch.inputs.staging_e2e.type, 'boolean');
  assert.equal(workflow.on.workflow_dispatch.inputs.staging_e2e.default, false);
  assert.match(workflow.jobs['staging-deploy'].if, /!inputs\.staging_e2e/);

  const stagingE2e = workflow.jobs['staging-e2e'];
  assert.ok(stagingE2e, 'Debe existir el job staging-e2e');
  assert.deepEqual(stagingE2e.needs, ['staging-deploy']);
  assert.equal(stagingE2e.environment, 'staging');
  assert.equal(stagingE2e.concurrency.group, 'upward-english-staging');
  assert.equal(stagingE2e.concurrency['cancel-in-progress'], false);
  assert.match(stagingE2e.if, /STAGING_E2E_ENABLED/);
  assert.match(stagingE2e.if, /inputs\.staging_e2e/);
  assert.ok(!stagingE2e['continue-on-error']);

  for (const secretKey of [
    'STAGING_E2E_TEACHER_EMAIL',
    'STAGING_E2E_TEACHER_PASSWORD',
    'STAGING_E2E_STUDENT_EMAIL',
    'STAGING_E2E_STUDENT_PASSWORD',
  ]) {
    assert.equal(stagingE2e.env[secretKey], `\${{ secrets.${secretKey} }}`);
  }

  const runStep = stagingE2e.steps.find((step) => step.run === 'pnpm test:e2e --project=staging');
  assert.ok(runStep, 'Debe ejecutar pnpm test:e2e --project=staging');
  assert.ok(!runStep['continue-on-error']);
  assert.ok(
    stagingE2e.steps.some(
      (step) => step.uses?.startsWith('actions/upload-artifact@') && step.if === 'always()',
    ),
  );
});
test('ENG-132: el workflow de respaldo semanal a R2 fija digests/SHAs, usa conexión directa Neon y ensaya restauración en PG 18', () => {
  const backupWorkflow = parse(
    readFileSync(new URL('../.github/workflows/db-backup.yml', import.meta.url), 'utf8'),
  );
  assert.ok(Array.isArray(backupWorkflow.on.schedule) && backupWorkflow.on.schedule.length === 1);
  assert.equal(backupWorkflow.on.schedule[0].cron, '0 8 * * 0');
  assert.equal(backupWorkflow.on.workflow_dispatch.inputs.target_environment.type, 'choice');
  assert.deepEqual(backupWorkflow.on.workflow_dispatch.inputs.target_environment.options, [
    'staging',
    'production',
  ]);

  const job = backupWorkflow.jobs['backup-and-verify'];
  assert.ok(job, 'Debe existir el job backup-and-verify');
  assert.match(job.if, /DB_BACKUP_ENABLED/);
  assert.equal(job.concurrency['cancel-in-progress'], false);
  assert.equal(job.env.MIGRATION_DATABASE_URL, '${{ secrets.MIGRATION_DATABASE_URL }}');
  assert.match(
    job.services['postgres-restore-check'].image,
    /^postgres:18-alpine@sha256:[0-9a-f]{64}$/,
  );

  for (const step of job.steps ?? []) {
    if (typeof step.uses === 'string') {
      assert.match(step.uses, /^[^@]+@[0-9a-f]{40}$/, `La acción ${step.uses} debe usar SHA de 40 chars`);
    }
  }

  const runs = (job.steps ?? []).map((step) => step.run);
  assert.ok(runs.includes('node scripts/db-backup.mjs --check'));
  assert.ok(runs.includes('node scripts/db-backup.mjs backup'));
  assert.ok(
    runs.includes(
      'node scripts/db-backup.mjs restore --latest --confirm-target-db=upward_english_restore_check',
    ),
  );
});
test('ENG-138: el workflow de producción es manual sobre master, serializado, con environment production, SHAs fijados y comprobación de /docs en 404', () => {
  const prodWorkflow = parse(
    readFileSync(new URL('../.github/workflows/production-deploy.yml', import.meta.url), 'utf8'),
  );
  assert.equal(prodWorkflow.on.push, undefined);
  assert.equal(prodWorkflow.on.pull_request, undefined);
  assert.ok(prodWorkflow.on.workflow_dispatch);
  assert.equal(prodWorkflow.on.workflow_dispatch.inputs.confirm_production.type, 'string');
  assert.equal(prodWorkflow.on.workflow_dispatch.inputs.confirm_production.required, true);
  assert.equal(prodWorkflow.on.workflow_dispatch.inputs.app_version.type, 'string');

  const job = prodWorkflow.jobs['production-deploy'];
  assert.ok(job, 'Debe existir el job production-deploy');
  assert.equal(job.environment, 'production');
  assert.equal(job.concurrency.group, 'upward-english-production');
  assert.equal(job.concurrency['cancel-in-progress'], false);
  assert.match(job.if, /refs\/heads\/master/);
  assert.match(job.if, /PRODUCTION_DEPLOY_ENABLED/);

  assert.equal(job.env.CLOUDFLARE_ENV, 'production');
  assert.equal(job.env.NEXT_PUBLIC_APP_ENV, 'production');
  assert.equal(job.env.COOKIE_PREFIX, 'upward_english_');
  assert.equal(job.env.NEXT_PUBLIC_COOKIE_PREFIX, 'upward_english_');
  assert.equal(job.env.MIGRATION_DATABASE_URL, '${{ secrets.MIGRATION_DATABASE_URL }}');
  assert.equal(job.env.NEXT_PUBLIC_SENTRY_DSN, '${{ vars.NEXT_PUBLIC_SENTRY_DSN }}');

  for (const step of job.steps ?? []) {
    if (typeof step.uses === 'string') {
      assert.match(step.uses, /^[^@]+@[0-9a-f]{40}$/, `La acción ${step.uses} debe usar SHA de 40 chars`);
    }
  }

  const runs = (job.steps ?? []).map((step) => step.run);
  const precheck = runs.indexOf('node scripts/deploy-render.mjs --check');
  const build = runs.indexOf('pnpm build');
  const workerSize = runs.indexOf('node scripts/check-worker-size.mjs');
  const migrate = runs.indexOf('pnpm db:migrate');
  const renderDeploy = runs.indexOf('node scripts/deploy-render.mjs');
  const docsDisabled = runs.indexOf('node scripts/deploy-render.mjs --check-docs-disabled');
  const wranglerDeploy = runs.indexOf('pnpm --filter @upward-english/web exec wrangler deploy --config dist/server/wrangler.json');
  const webCheck = runs.indexOf('node scripts/deploy-render.mjs --check-web');

  assert.ok(
    precheck >= 0 &&
      precheck < build &&
      build < workerSize &&
      workerSize < migrate &&
      migrate < renderDeploy &&
      renderDeploy < docsDisabled &&
      docsDisabled < wranglerDeploy &&
      wranglerDeploy < webCheck,
    'Los pasos de producción deben respetar precheck -> build -> tamaño -> migración -> Render -> /docs 404 -> Worker -> web check',
  );
});
