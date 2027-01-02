import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import {
  ActivityType,
  Level,
  MediaAssetStatus,
  SkillTag,
  type SkillMasteryItem,
  type StudentPortfolioResponse,
} from '@upward-english/shared';
import { ActivityMetadataSection } from '../app/(teacher)/actividades/editor/ActivityMetadataSection';
import {
  PortfolioHighlightBox,
  mapPortfolioErrorMessage,
  needsUnpinGraceWarning,
} from '../app/(teacher)/revision/components/PortfolioHighlightBox';
import { SkillMasterySection } from '../app/(teacher)/estadisticas/estudiantes/[id]/SkillMasterySection';
import { StudentVoicePortfolio } from '../components/student-voice-portfolio';

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    className?: string;
    'data-testid'?: string;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

function renderWithQueryClient(node: React.ReactElement): string {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return renderToStaticMarkup(<QueryClientProvider client={qc}>{node}</QueryClientProvider>);
}

const samplePortfolio: StudentPortfolioResponse = {
  studentId: '22222222-2222-4222-8222-222222222222',
  count: 2,
  maxItems: 5,
  items: [
    {
      mediaId: '11111111-1111-4111-8111-111111111101',
      attemptId: '33333333-3333-4333-8333-333333333301',
      activityId: '44444444-4444-4444-8444-444444444401',
      activityTitle: 'My Family',
      level: Level.A1,
      score: 3.5,
      recordedAt: '2026-10-15T15:00:00.000Z',
      pinnedAt: '2026-10-16T15:00:00.000Z',
      note: 'Buen inicio, sigue practicando vocales.',
      durationSeconds: 14,
      isConverted: true,
      transcodeFailed: false,
      retentionUntil: '2026-11-15T15:00:00.000Z',
      status: MediaAssetStatus.ready,
    },
    {
      mediaId: '11111111-1111-4111-8111-111111111102',
      attemptId: '33333333-3333-4333-8333-333333333302',
      activityId: '44444444-4444-4444-8444-444444444402',
      activityTitle: 'My Daily Routine',
      level: Level.A2,
      score: 4.8,
      recordedAt: '2026-12-20T15:00:00.000Z',
      pinnedAt: '2026-12-21T15:00:00.000Z',
      note: '¡Excelente fluidez y entonación!',
      durationSeconds: 22,
      isConverted: true,
      transcodeFailed: false,
      retentionUntil: '2027-01-20T15:00:00.000Z',
      status: MediaAssetStatus.ready,
    },
  ],
};

describe('SPEC-24 RF-7 y RF-8: UI docente y estudiante de habilidades y portafolio de voz', () => {
  it('RF-7a: ActivityMetadataSection renderiza 6 habilidades y bloquea las restantes al llegar a 3/3', () => {
    const html = renderToStaticMarkup(
      <ActivityMetadataSection
        isEditing={true}
        type={ActivityType.speaking}
        onTypeChange={() => {}}
        gameMechanic="match"
        onGameMechanicChange={() => {}}
        title="Describe your day"
        onTitleChange={() => {}}
        level={Level.A1}
        onLevelChange={() => {}}
        unitId={null}
        onUnitChange={() => {}}
        unitOptions={[]}
        expectedDuration=""
        onExpectedDurationChange={() => {}}
        minPlausible=""
        onMinPlausibleChange={() => {}}
        skillTags={[SkillTag.speaking, SkillTag.vocabulary, SkillTag.grammar]}
        onSkillTagsChange={() => {}}
      />,
    );

    expect(html).toContain('data-testid="teacher-activity-skill-tags"');
    expect(html).toContain('3/3');
    expect(html).toContain('Máximo 3 habilidades por actividad.');
    expect(html).toContain('data-testid="teacher-activity-skill-tag-speaking"');
    expect(html).toContain('data-testid="teacher-activity-skill-tag-listening"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('disabled=""');
  });

  it('RF-7b: PortfolioHighlightBox muestra conteo 5/5, aviso de límite y enlace a la ficha estadística', () => {
    const html = renderWithQueryClient(
      <PortfolioHighlightBox
        mediaId="11111111-1111-4111-8111-111111111109"
        studentId="22222222-2222-4222-8222-222222222222"
        isHighlighted={false}
        initialNote={null}
        retentionUntil={null}
        studentPortfolioCount={5}
      />,
    );

    expect(html).toContain('data-testid="teacher-review-portfolio-count"');
    expect(html).toContain('5/5');
    expect(html).toContain('Este estudiante ya tiene 5 audios en su portafolio');
    expect(html).toContain('/estadisticas/estudiantes/22222222-2222-4222-8222-222222222222#portafolio-voz');
    expect(mapPortfolioErrorMessage('PORTFOLIO_LIMIT_REACHED')).toContain('máximo de 5 audios');
    expect(mapPortfolioErrorMessage('PORTFOLIO_MEDIA_NOT_ELIGIBLE')).toContain('Speaking');
    expect(needsUnpinGraceWarning(new Date(Date.now() - 1000).toISOString())).toBe(true);
    expect(needsUnpinGraceWarning(new Date(Date.now() + 20 * 86_400_000).toISOString())).toBe(false);
  });

  it('RF-7c: SkillMasterySection renderiza 6 barras horizontales con doble codificación', () => {
    const mastery: SkillMasteryItem[] = [
      { skill: SkillTag.speaking, gradedCount: 3, averageScore: 4.3, passedCount: 3, needsImprovementCount: 0 },
      { skill: SkillTag.listening, gradedCount: 2, averageScore: 2.5, passedCount: 1, needsImprovementCount: 1 },
    ];
    const html = renderToStaticMarkup(
      <SkillMasterySection skillMastery={mastery} passingScore={3.0} />,
    );

    expect(html).toContain('data-testid="stats-student-skill-mastery"');
    expect(html).toContain('data-testid="stats-student-skill-row-speaking"');
    expect(html).toContain('data-testid="stats-student-skill-row-listening"');
    expect(html).toContain('data-testid="stats-student-skill-row-reading"');
    expect(html).toContain('data-testid="stats-student-skill-row-writing"');
    expect(html).toContain('data-testid="stats-student-skill-row-vocabulary"');
    expect(html).toContain('data-testid="stats-student-skill-row-grammar"');
    expect(html).toContain('Aprobado');
    expect(html).toContain('Por reforzar');
    expect(html).toContain('Sin actividades aún');
    expect(html).toContain('4,3 / 5,0');
    expect(html).toContain('2,5 / 5,0');
  });

  it('RF-8: StudentVoicePortfolio diferencia Kids y Teens, omite descarga y maneja estado vacío', () => {
    const kidsHtml = renderToStaticMarkup(
      <StudentVoicePortfolio
        variant="kids"
        portfolio={samplePortfolio}
        isLoading={false}
        isError={false}
        onRetry={() => {}}
      />,
    );
    expect(kidsHtml).toContain('data-testid="student-portfolio-section"');
    expect(kidsHtml).toContain('¡Escucha cómo mejoras!');
    expect(kidsHtml).toContain('My Family');
    expect(kidsHtml).toContain('My Daily Routine');
    expect(kidsHtml).toContain('controlsList="nodownload"');
    expect(kidsHtml).not.toContain('download=');

    const teensEmptyHtml = renderToStaticMarkup(
      <StudentVoicePortfolio
        variant="teens"
        portfolio={{ studentId: samplePortfolio.studentId, count: 0, maxItems: 5, items: [] }}
        isLoading={false}
        isError={false}
        onRetry={() => {}}
      />,
    );
    expect(teensEmptyHtml).toContain('data-testid="student-portfolio-empty"');
    expect(teensEmptyHtml).toContain('Todavía no tienes grabaciones destacadas en tu portafolio de voz.');
    expect(teensEmptyHtml).not.toContain('¡Escucha cómo mejoras!');
  });
});
