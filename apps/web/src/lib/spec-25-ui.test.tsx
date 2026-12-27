import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { AgeSegment, ApprovalStatus, Level, Role, type StudentView } from '@upward-english/shared';
import { TeacherHome } from '../app/inicio/teacher-home';
import { StudentDetailCards } from '../app/(teacher)/alumnos/[id]/components/StudentDetailCards';
import { BajaResumenClient } from '../app/(public)/baja-resumen/baja-resumen-client';
import { metadata as bajaResumenMetadata } from '../app/(public)/baja-resumen/page';

let mockedSearchParams = new URLSearchParams();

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

vi.mock('next/navigation', () => ({
  useSearchParams: () => mockedSearchParams,
  usePathname: () => '/inicio',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

function renderWithQueryClient(node: React.ReactElement): string {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return renderToStaticMarkup(<QueryClientProvider client={qc}>{node}</QueryClientProvider>);
}

const sampleStudent: StudentView = {
  id: '22222222-2222-4222-8222-222222222222',
  userId: '11111111-1111-4111-8111-111111111111',
  name: 'Sofía Morales',
  email: 'sofia@upwardenglish.local',
  birthDate: '2017-05-15',
  level: Level.A1,
  ageSegment: AgeSegment.kids,
  canSwitchInterface: false,
  approvalStatus: ApprovalStatus.approved,
  guardianName: 'Laura Morales',
  guardianContact: '+57 300 1234567',
  guardianEmail: 'laura@ejemplo.com',
  guardianSummaryEnabled: false,
  guardianSummaryUnsubscribedAt: '2026-12-20T17:00:00.000Z',
  groupId: null,
  lockedUntil: null,
};

describe('SPEC-25 RF-7 y RF-8: UI docente de resúmenes semanales y /baja-resumen', () => {
  it('RF-7: TeacherHome renderiza la tarjeta Resúmenes semanales a acudientes con testids y estado', () => {
    const html = renderWithQueryClient(
      <TeacherHome
        user={{
          id: 'tch-1',
          name: 'Profe Ana',
          email: 'ana@upwardenglish.local',
          role: Role.teacher,
        }}
      />,
    );

    expect(html).toContain('Resúmenes semanales a acudientes');
    expect(html).toContain('data-testid="teacher-guardian-summaries-card"');
    expect(html).toContain('data-testid="teacher-guardian-summaries-toggle"');
    expect(html).toContain('data-testid="teacher-guardian-summaries-cap-select"');
    expect(html).toContain('data-testid="teacher-guardian-summaries-save"');
    expect(html).toContain('sin notas numéricas');
  });

  it('RF-7: StudentDetailCards separa contacto y correo, muestra aviso global apagado y fecha de baja', () => {
    const readHtml = renderWithQueryClient(
      <StudentDetailCards
        student={sampleStudent}
        memberships={[]}
        activeGroups={[]}
        currentGroupName={undefined}
        isMembershipsError={false}
        isGroupsError={false}
        isEditingProfile={false}
        isSavingProfile={false}
        isTransferringGroup={false}
        isResettingPassword={false}
        editName={sampleStudent.name}
        editBirthDate="2017-05-15"
        editLevel={Level.A1}
        editGuardianName="Laura Morales"
        editGuardianContact="+57 300 1234567"
        editGuardianEmail="laura@ejemplo.com"
        editGuardianSummaryEnabled={false}
        isGlobalSummariesEnabled={false}
        selectedDestinationGroup=""
        onStartEditProfile={vi.fn()}
        onCancelEditProfile={vi.fn()}
        onSaveProfile={vi.fn()}
        onEditNameChange={vi.fn()}
        onEditBirthDateChange={vi.fn()}
        onEditLevelChange={vi.fn()}
        onEditGuardianNameChange={vi.fn()}
        onEditGuardianContactChange={vi.fn()}
        onEditGuardianEmailChange={vi.fn()}
        onEditGuardianSummaryEnabledChange={vi.fn()}
        onDestinationGroupChange={vi.fn()}
        onGroupTransfer={vi.fn()}
        onSendPasswordReset={vi.fn()}
        onOpenChangeEmail={vi.fn()}
        onOpenDeleteModal={vi.fn()}
      />,
    );

    expect(readHtml).toContain('Contacto del acudiente (teléfono o WhatsApp)');
    expect(readHtml).toContain('Correo para resumen semanal');
    expect(readHtml).toContain('laura@ejemplo.com');
    expect(readHtml).toContain('Dado de baja por acudiente el');
    expect(readHtml).toContain('20/12/2026');
    expect(readHtml).toContain('desactivados globalmente en Inicio');
    expect(readHtml).toContain('data-testid="teacher-student-guardian-summary-status"');

    const editHtml = renderWithQueryClient(
      <StudentDetailCards
        student={sampleStudent}
        memberships={[]}
        activeGroups={[]}
        currentGroupName={undefined}
        isMembershipsError={false}
        isGroupsError={false}
        isEditingProfile
        isSavingProfile={false}
        isTransferringGroup={false}
        isResettingPassword={false}
        editName={sampleStudent.name}
        editBirthDate="2017-05-15"
        editLevel={Level.A1}
        editGuardianName="Laura Morales"
        editGuardianContact="+57 300 1234567"
        editGuardianEmail="laura@ejemplo.com"
        editGuardianSummaryEnabled={false}
        isGlobalSummariesEnabled={false}
        selectedDestinationGroup=""
        onStartEditProfile={vi.fn()}
        onCancelEditProfile={vi.fn()}
        onSaveProfile={vi.fn()}
        onEditNameChange={vi.fn()}
        onEditBirthDateChange={vi.fn()}
        onEditLevelChange={vi.fn()}
        onEditGuardianNameChange={vi.fn()}
        onEditGuardianContactChange={vi.fn()}
        onEditGuardianEmailChange={vi.fn()}
        onEditGuardianSummaryEnabledChange={vi.fn()}
        onDestinationGroupChange={vi.fn()}
        onGroupTransfer={vi.fn()}
        onSendPasswordReset={vi.fn()}
        onOpenChangeEmail={vi.fn()}
        onOpenDeleteModal={vi.fn()}
      />,
    );

    expect(editHtml).toContain('data-testid="teacher-student-guardian-email-input"');
    expect(editHtml).toContain('data-testid="teacher-student-guardian-summary-toggle"');
  });

  it('RF-8: /baja-resumen emite no-referrer y noindex y renderiza estados token presente / ausente', () => {
    expect(bajaResumenMetadata.referrer).toBe('no-referrer');
    expect(bajaResumenMetadata.robots).toEqual({ index: false, follow: false });

    mockedSearchParams = new URLSearchParams();
    const missingTokenHtml = renderWithQueryClient(<BajaResumenClient />);
    expect(missingTokenHtml).toContain('data-testid="public-unsubscribe-card"');
    expect(missingTokenHtml).toContain('data-testid="public-unsubscribe-error"');
    expect(missingTokenHtml).toContain('no es válido o ya venció');

    mockedSearchParams = new URLSearchParams('token=validpayloadpart.validsignaturepart');
    const confirmHtml = renderWithQueryClient(<BajaResumenClient />);
    expect(confirmHtml).toContain('data-testid="public-unsubscribe-confirm"');
    expect(confirmHtml).toContain('Confirmar baja');
    expect(confirmHtml).not.toContain('Sofía');
  });
});
