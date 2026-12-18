import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AgeSegment, Level, Role } from '@upward-english/shared';
import { TeacherShell } from '../src/components/teacher-shell';
import { AccessibleModal } from '../src/components/ui/modal';
import { PwaUpdateBanner } from '../src/components/pwa-update-banner';
import { GroupScoreTrendChart } from '../src/app/(teacher)/estadisticas/components/stats-formatters';
import { clearSharedSession, setSharedSession } from '../src/lib/auth-session';
import { checkAppMinVersion, _resetPwaManagerState } from '../src/lib/pwa-manager';
import { resolveUserSegment } from '../src/lib/user-segment';

function readWebFile(relativePath: string): string {
  return readFileSync(resolve(process.cwd(), relativePath), 'utf8');
}

describe('SPEC-15 — Diseño visual Kids para el panel docente', () => {
  const originalWindow = globalThis.window;
  const originalDocument = globalThis.document;

  beforeEach(() => {
    _resetPwaManagerState();
    clearSharedSession();
    globalThis.window = {
      localStorage: {
        getItem: () => null,
        setItem: () => {},
        removeItem: () => {},
        clear: () => {},
      },
      location: { pathname: '/inicio', reload: () => {} },
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => true,
    } as unknown as Window & typeof globalThis;
    globalThis.document = {
      documentElement: {
        getAttribute: () => null,
        setAttribute: () => {},
        removeAttribute: () => {},
      },
    } as unknown as Document;
  });

  afterEach(() => {
    clearSharedSession();
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      globalThis.window = originalWindow;
    }
    if (originalDocument === undefined) {
      delete (globalThis as { document?: unknown }).document;
    } else {
      globalThis.document = originalDocument;
    }
  });

  it('SPEC-15 RF-1: TeacherShell monta data-teacher-theme="kids" sin data-theme="kids", preserva copia docente en PwaUpdateBanner y AccessibleModal respeta max-w-3xl', () => {
    setSharedSession({
      user: {
        id: 'tch-15',
        name: 'Prof. Laura',
        email: 'laura@upwardenglish.app',
        role: Role.teacher,
      },
      student: null,
      organizationId: 'org-1',
    });

    const client = new QueryClient();
    const shellHtml = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <TeacherShell teacherName="Prof. Laura">
          <p>Contenido docente</p>
        </TeacherShell>
      </QueryClientProvider>,
    );

    expect(shellHtml).toContain('data-teacher-shell=""');
    expect(shellHtml).toContain('data-teacher-theme="kids"');
    expect(shellHtml).not.toContain('data-theme="kids"');
    expect(resolveUserSegment()).toBe('teacher');

    checkAppMinVersion('99.0.0');
    const bannerHtml = renderToStaticMarkup(<PwaUpdateBanner />);
    expect(bannerHtml).toContain(
      'Hay una actualización disponible. La aplicación necesita reiniciarse para aplicar los cambios.',
    );
    expect(bannerHtml).toContain('Reiniciar y actualizar');

    const modalHtml = renderToStaticMarkup(
      <AccessibleModal
        isOpen={true}
        onClose={() => {}}
        title="Previsualización Docente"
        maxWidthClass="max-w-3xl"
      >
        <p>Escenario amplio</p>
      </AccessibleModal>,
    );
    expect(modalHtml).toContain('max-w-3xl');
    expect(modalHtml).toContain('student-modal');
  });

  it('SPEC-15 RF-2: vistas docentes usan CSS puro sin motion/react, sin rotaciones ni bucles infinitos y con semántica roja en modales destructivos', () => {
    const portalCss = readWebFile('src/components/teacher-portal.module.css');
    const statsCss = readWebFile('src/app/(teacher)/estadisticas/estadisticas.module.css');
    const revisionCss = readWebFile('src/app/(teacher)/revision/revision.module.css');
    const teacherHomeTsx = readWebFile('src/app/inicio/teacher-home.tsx');

    expect(teacherHomeTsx).not.toContain('motion/react');
    expect(portalCss).toContain('prefers-reduced-motion: reduce');
    expect(portalCss).toContain('--border-brand: #4a2511');
    expect(portalCss).toContain('radial-gradient');
    expect(statsCss).not.toContain('infinite');
    expect(revisionCss).not.toContain('rotate(');
    expect(portalCss).toContain('data-destructive=\'true\'');
  });

  it('SPEC-15 RF-4: activity-editor.module.css y revision.module.css heredan tokens sin redeclaraciones locales y ActivityPreviewModal aísla Teens (#1f1916)', () => {
    const editorCss = readWebFile('src/app/(teacher)/actividades/activity-editor.module.css');
    const revisionCss = readWebFile('src/app/(teacher)/revision/revision.module.css');
    const previewTsx = readWebFile('src/app/(teacher)/actividades/editor/ActivityPreviewModal.tsx');

    expect(editorCss).not.toMatch(/--bg-canvas\s*:/);
    expect(editorCss).not.toMatch(/--surface-card\s*:/);
    expect(editorCss).not.toMatch(/--accent-primary\s*:/);
    expect(revisionCss).not.toMatch(/--bg-canvas\s*:/);
    expect(revisionCss).not.toMatch(/--surface-card\s*:/);
    expect(revisionCss).not.toMatch(/--accent-primary\s*:/);
    expect(editorCss).toContain('.previewStageTeens');
    expect(editorCss).toContain('#1f1916');
    expect(previewTsx).toContain('maxWidthClass="max-w-3xl"');
    expect(previewTsx).toContain('previewMode={true}');
    expect(previewTsx).not.toContain('/api/v1/attempts');
  });

  it('SPEC-15 RF-8: GroupScoreTrendChart SVG usa tokens Kids, escala 0,0–5,0, línea umbral 3,0 y role="img"', () => {
    const html = renderToStaticMarkup(
      <GroupScoreTrendChart
        groupName="Kids A1 — Exploradores"
        students={[
          {
            studentId: 's1',
            studentName: 'Sofía Ramírez',
            level: Level.A1,
            ageSegment: AgeSegment.kids,
            isCurrentMember: true,
            averageScore: 4.5,
            previousAverageScore: 4.0,
            scoreTrendDelta: 0.5,
            scoreTrend: 'up',
            trend30d: {
              currentAverageScore: 4.5,
              previousAverageScore: 4.0,
              delta: 0.5,
              direction: 'up',
            },
            trend7d: {
              currentAverageScore: 4.5,
              previousAverageScore: 4.0,
              delta: 0.5,
              direction: 'up',
            },
            activeWeeksInPeriod: 4,
            currentStreakWeeks: 4,
            forgivenessAvailable: false,
            assignedCount: 4,
            completedAssignedCount: 4,
            completionRatePercent: 100,
            timeSpentSeconds: 600,
            lastActivityAt: null,
          },
          {
            studentId: 's2',
            studentName: 'Mateo López',
            level: Level.A1,
            ageSegment: AgeSegment.kids,
            isCurrentMember: true,
            averageScore: 2.8,
            previousAverageScore: 3.1,
            scoreTrendDelta: -0.3,
            scoreTrend: 'down',
            trend30d: {
              currentAverageScore: 2.8,
              previousAverageScore: 3.1,
              delta: -0.3,
              direction: 'down',
            },
            trend7d: {
              currentAverageScore: 2.8,
              previousAverageScore: 3.1,
              delta: -0.3,
              direction: 'down',
            },
            activeWeeksInPeriod: 2,
            currentStreakWeeks: 2,
            forgivenessAvailable: true,
            assignedCount: 4,
            completedAssignedCount: 3,
            completionRatePercent: 75,
            timeSpentSeconds: 450,
            lastActivityAt: null,
          },
        ]}
      />,
    );

    expect(html).toContain('role="img"');
    expect(html).toContain('Tendencia académica del grupo Kids A1 — Exploradores');
    expect(html).toContain('#C78E54');
    expect(html).toContain('#E8C79B');
    expect(html).toContain('#61361F');
    expect(html).toContain('#C6470B');
    expect(html).toContain('Umbral 3,0');
    expect(html).toContain('5,0');
    expect(html).toContain('0,0');
  });

  it('SPEC-15 RF-9: resolveUserSegment mantiene separación teacher vs. student y proxy.ts no introduce lógica de temas', () => {
    globalThis.window = {
      ...globalThis.window,
      location: { pathname: '/revision', reload: () => {} },
    } as unknown as Window & typeof globalThis;
    expect(resolveUserSegment()).toBe('teacher');

    const proxySource = readWebFile('src/proxy.ts');
    expect(proxySource).not.toContain('data-teacher-theme');
    expect(proxySource).not.toContain('data-theme');
  });
});
