'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  Check,
  ClipboardList,
  Mail,
  Plus,
  RefreshCw,
  Target,
  UserRoundPlus,
  Wrench,
} from 'lucide-react';
import {
  DEFAULT_GUARDIAN_SUMMARY_DAILY_CAP,
  DEFAULT_WEEKLY_GOAL_ACTIONS,
  FeatureFlagsResponseSchema,
  GroupListResponseSchema,
  RemindersResponseSchema,
  type FeatureFlagsResponse,
  type GroupListResponse,
  type RemindersResponse,
  type SessionView,
} from '@upward-english/shared';
import { ErrorState } from '../../components/error-state';
import { FoxExplorerIllustration } from '../../components/fox-explorer-illustration';
import { EditorialBadge, EditorialTable } from '../../components/teacher-editorial';
import { teacherDestinations } from '../../components/teacher-nav';
import { TeacherShell } from '../../components/teacher-shell';
import styles from '../../components/teacher-portal.module.css';
import { apiFetch } from '../../lib/api';
import { clearSharedFeatureFlags } from '../../lib/feature-flags-client';
import { POLLING_INTERVAL_MS } from '../../lib/query-client';

const bogotaDate = new Intl.DateTimeFormat('es-CO', { dateStyle: 'full', timeZone: 'America/Bogota' });
const bogotaTime = new Intl.DateTimeFormat('es-CO', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZone: 'America/Bogota' });

function DashboardLink({ href, children, label }: { href: string; children: ReactNode; label?: string }) {
  return (
    <Link href={href} className={styles.actionLink} aria-label={label}>
      {children}<ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
    </Link>
  );
}

function ReminderCard({ title, description, count, tone, icon: Icon, href, action, note }: {
  title: string;
  description: string;
  count: number;
  tone: 'warm' | 'danger';
  icon: typeof ClipboardList;
  href: string;
  action: string;
  note?: string;
}) {
  return (
    <article className={`${styles.card} ${styles.reminder}`} data-tone={count ? tone : 'ok'}>
      <h3>{title}</h3>
      <div className={styles.reminderMetric} aria-hidden="true">
        <span className={styles.iconTile}>{count ? <Icon size={20} strokeWidth={1.75} /> : <Check size={20} strokeWidth={1.75} />}</span>
        <strong className={styles.count}>{count}</strong>
      </div>
      <p>{description}</p>
      {note && <p className={styles.note}>{note}</p>}
      <DashboardLink href={href}>{action}</DashboardLink>
    </article>
  );
}

function Reminders({ data }: { data: RemindersResponse }) {
  const { pendingRegistrations, overdueReviews, ungradedReminderDays } = data;
  const days = ungradedReminderDays === 1 ? '1 día' : `${ungradedReminderDays} días`;
  return (
    <div className={styles.reminderGrid}>
      <ReminderCard
        title="Solicitudes de registro"
        description={pendingRegistrations === 0 ? 'No hay alumnos pendientes de aprobación.' : pendingRegistrations === 1 ? 'Hay 1 alumno esperando aprobación de cuenta.' : `Hay ${pendingRegistrations} alumnos esperando aprobación de cuenta.`}
        count={pendingRegistrations}
        tone="warm"
        icon={UserRoundPlus}
        href="/alumnos/solicitudes"
        action="Revisar solicitudes"
      />
      <ReminderCard
        title="Entregas sin calificar"
        description={overdueReviews === 0 ? `No hay entregas pendientes con más de ${days} desde su cierre.` : overdueReviews === 1 ? `Hay 1 entrega pendiente de calificar hace más de ${days}.` : `Hay ${overdueReviews} entregas pendientes de calificar hace más de ${days}.`}
        count={overdueReviews}
        tone="danger"
        icon={ClipboardList}
        href="/revision"
        action="Ir a revisión"
        note="Si hay pendientes, se envía un resumen por correo cada 3 días."
      />
    </div>
  );
}

export function TeacherHome({ user }: { user: SessionView['user'] }) {
  const queryClient = useQueryClient();
  const reminders = useQuery({
    queryKey: ['teacher', 'reminders', user.id],
    queryFn: ({ signal }) => apiFetch<RemindersResponse>('/api/v1/dashboard/reminders', { schema: RemindersResponseSchema, signal }),
    refetchInterval: POLLING_INTERVAL_MS,
  });
  const groups = useQuery({
    queryKey: ['teacher', 'home-groups', user.id],
    queryFn: ({ signal }) => apiFetch<GroupListResponse>('/api/v1/groups?archived=false&limit=20', { schema: GroupListResponseSchema, signal }),
    refetchInterval: POLLING_INTERVAL_MS,
  });
  const featureFlags = useQuery({
    queryKey: ['teacher', 'feature-flags', user.id],
    queryFn: ({ signal }) =>
      apiFetch<FeatureFlagsResponse>('/api/v1/feature-flags', {
        schema: FeatureFlagsResponseSchema,
        signal,
      }),
  });
  const serverWeeklyGoal =
    featureFlags.data?.config?.weekly_goal_actions ?? DEFAULT_WEEKLY_GOAL_ACTIONS;
  const serverSummariesEnabled = Boolean(featureFlags.data?.flags?.guardian_summaries);
  const serverDailyCap =
    featureFlags.data?.config?.guardian_summary_daily_cap ?? DEFAULT_GUARDIAN_SUMMARY_DAILY_CAP;
  const [weeklyGoalDraft, setWeeklyGoalDraft] = useState<number>(serverWeeklyGoal);
  const [weeklyGoalStatus, setWeeklyGoalStatus] = useState<string | null>(null);
  const [weeklyGoalError, setWeeklyGoalError] = useState<string | null>(null);
  const [summariesEnabledDraft, setSummariesEnabledDraft] = useState<boolean>(serverSummariesEnabled);
  const [dailyCapDraft, setDailyCapDraft] = useState<number>(serverDailyCap);
  const [summariesStatus, setSummariesStatus] = useState<string | null>(null);
  const [summariesError, setSummariesError] = useState<string | null>(null);

  useEffect(() => {
    setWeeklyGoalDraft(serverWeeklyGoal);
  }, [serverWeeklyGoal]);

  useEffect(() => {
    setSummariesEnabledDraft(serverSummariesEnabled);
    setDailyCapDraft(serverDailyCap);
  }, [serverSummariesEnabled, serverDailyCap]);

  const weeklyGoalMutation = useMutation({
    mutationFn: (weeklyGoalActions: number) =>
      apiFetch<FeatureFlagsResponse>('/api/v1/feature-flags/weekly-goal', {
        method: 'PATCH',
        body: JSON.stringify({ weeklyGoalActions }),
        schema: FeatureFlagsResponseSchema,
      }),
    onSuccess: (updated) => {
      clearSharedFeatureFlags();
      queryClient.setQueryData(['teacher', 'feature-flags', user.id], updated);
      void queryClient.invalidateQueries({ queryKey: ['teacher', 'feature-flags'] });
      const saved = updated.config?.weekly_goal_actions ?? weeklyGoalDraft;
      setWeeklyGoalDraft(saved);
      setWeeklyGoalError(null);
      setWeeklyGoalStatus(
        `Meta semanal actualizada a ${saved} ${saved === 1 ? 'actividad o juego' : 'actividades o juegos'}.`,
      );
    },
    onError: () => {
      setWeeklyGoalStatus(null);
      setWeeklyGoalError('No pudimos guardar la meta semanal. Intenta de nuevo.');
    },
  });

  const weeklySummariesMutation = useMutation({
    mutationFn: (payload: { enabled: boolean; dailyCap: number }) =>
      apiFetch<FeatureFlagsResponse>('/api/v1/feature-flags/guardian_summaries', {
        method: 'PATCH',
        body: JSON.stringify(payload),
        schema: FeatureFlagsResponseSchema,
      }),
    onSuccess: (updated) => {
      clearSharedFeatureFlags();
      queryClient.setQueryData(['teacher', 'feature-flags', user.id], updated);
      void queryClient.invalidateQueries({ queryKey: ['teacher', 'feature-flags'] });
      const savedEnabled = Boolean(updated.flags?.guardian_summaries);
      const savedCap =
        updated.config?.guardian_summary_daily_cap ?? dailyCapDraft;
      setSummariesEnabledDraft(savedEnabled);
      setDailyCapDraft(savedCap);
      setSummariesError(null);
      setSummariesStatus(
        savedEnabled
          ? `Resúmenes semanales activados (tope de ${savedCap} correos al día).`
          : 'Resúmenes semanales desactivados.',
      );
    },
    onError: () => {
      setSummariesStatus(null);
      setSummariesError('No pudimos guardar la configuración de resúmenes semanales.');
    },
  });
  const isFetching = reminders.isFetching || groups.isFetching;
  const updateFailed = reminders.isError || groups.isError;
  const lastUpdated = Math.min(reminders.dataUpdatedAt, groups.dataUpdatedAt);
  const utility = (
    <>
      <p role="status">
        {updateFailed ? 'No se pudieron actualizar todos los datos' : lastUpdated
          ? <>Actualizado <time dateTime={new Date(lastUpdated).toISOString()}>{bogotaTime.format(lastUpdated)}</time> · cada 30 s</>
          : 'Actualización cada 30 s'}
      </p>
      <button type="button" className={styles.textButton} disabled={isFetching} onClick={() => {
        void reminders.refetch();
        void groups.refetch();
      }}>
        <RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />Refrescar
      </button>
    </>
  );

  return (
    <TeacherShell teacherName={user.name} utility={utility}>
      <div className={styles.dashboard}>
        <header className={styles.heroCard}>
          <div className={styles.heroCopy}>
            <h1>Buen día, {user.name}</h1>
            <p className={styles.date}>{bogotaDate.format(new Date())}</p>
          </div>
          <div className={styles.heroActions}>
            <Link href="/actividades/nueva" className={styles.primaryButton}>
              <Plus size={20} strokeWidth={1.75} aria-hidden="true" />Nueva actividad
            </Link>
            <FoxExplorerIllustration className={styles.heroFox} />
          </div>
        </header>

        <section className={styles.section} aria-labelledby="teacher-reminders">
          <h2 id="teacher-reminders">Recordatorios prioritarios</h2>
          {reminders.isPending && (
            <div className={styles.reminderGrid} role="status">
              <span className="sr-only">Cargando recordatorios…</span>
              <div className={styles.skeleton} /><div className={styles.skeleton} />
            </div>
          )}
          {reminders.isError && (reminders.data
            ? <p role="status" className={styles.stale}>Mostramos los últimos recordatorios disponibles.</p>
            : <ErrorState variant="teacher" editorial message="No pudimos cargar los recordatorios." onRetry={() => void reminders.refetch()} />)}
          {reminders.data && <Reminders data={reminders.data} />}
        </section>

        <section className={styles.section} aria-labelledby="teacher-groups">
          <div className={styles.sectionHeader}>
            <h2 id="teacher-groups">Grupos activos</h2>
            <DashboardLink href="/grupos">Ver todos los grupos</DashboardLink>
          </div>
          {groups.isPending && <div role="status" className={styles.skeleton}><span className="sr-only">Cargando grupos…</span></div>}
          {groups.isError && (groups.data
            ? <p role="status" className={styles.stale}>Mostramos los últimos grupos disponibles.</p>
            : <ErrorState variant="teacher" editorial message="No pudimos cargar los grupos activos." onRetry={() => void groups.refetch()} />)}
          {groups.data && (groups.data.items.length ? (
            <EditorialTable labelledBy="teacher-groups">
              <thead><tr><th scope="col">Grupo</th><th scope="col">Alumnos activos</th><th scope="col"><span className="sr-only">Acción</span></th></tr></thead>
              <tbody>
                {groups.data.items.map((group) => (
                  <tr key={group.id}>
                    <th scope="row">{group.name}</th>
                    <td>{group.activeStudentCount}</td>
                    <td>
                      <div className={styles.groupRowActions}>
                        <Link
                          href={`/grupos/${encodeURIComponent(group.id)}?tab=herramientas`}
                          className={styles.actionLink}
                          data-testid="teacher-home-group-toolkit"
                          aria-label={`Herramientas del grupo: ${group.name}`}
                        >
                          <Wrench size={15} strokeWidth={1.75} aria-hidden="true" />
                          Herramientas
                        </Link>
                        <DashboardLink href={`/grupos/${encodeURIComponent(group.id)}`} label={`Ver grupo: ${group.name}`}>Ver grupo</DashboardLink>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </EditorialTable>
          ) : (
            <div className={`${styles.card} ${styles.empty}`}>
              <FoxExplorerIllustration className={styles.emptyFox} />
              <EditorialBadge>Sin grupos activos</EditorialBadge>
              <DashboardLink href="/grupos">Crear el primer grupo</DashboardLink>
            </div>
          ))}
        </section>

        <section className={styles.section} aria-labelledby="teacher-weekly-goal-heading">
          <div className={`${styles.card} ${styles.weeklyGoalCard}`}>
            <div className={styles.weeklyGoalCopy}>
              <h2 id="teacher-weekly-goal-heading" className={styles.weeklyGoalTitle}>
                <Target size={20} strokeWidth={1.75} aria-hidden="true" />
                <span>Meta semanal de práctica</span>
              </h2>
              <p className={styles.weeklyGoalDescription}>
                Número sugerido de misiones o juegos por semana para tus alumnos. No penaliza la racha semanal (1 actividad por semana).
              </p>
            </div>
            <div className={styles.weeklyGoalControls}>
              <label htmlFor="teacher-weekly-goal-input" className="sr-only">
                Meta semanal de actividades o juegos
              </label>
              <select
                id="teacher-weekly-goal-input"
                data-testid="teacher-weekly-goal-select"
                value={weeklyGoalDraft}
                onChange={(e) => {
                  const nextVal = Number(e.target.value);
                  if (Number.isInteger(nextVal) && nextVal >= 1 && nextVal <= 7) {
                    setWeeklyGoalDraft(nextVal);
                    setWeeklyGoalStatus(null);
                    setWeeklyGoalError(null);
                  }
                }}
                disabled={weeklyGoalMutation.isPending || featureFlags.isPending}
                className={styles.weeklyGoalSelect}
              >
                {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? 'actividad o juego' : 'actividades o juegos'}
                  </option>
                ))}
              </select>
              <button
                type="button"
                data-testid="teacher-weekly-goal-save"
                disabled={weeklyGoalMutation.isPending || featureFlags.isPending}
                onClick={() => weeklyGoalMutation.mutate(weeklyGoalDraft)}
                className={styles.primaryButton}
              >
                {weeklyGoalMutation.isPending ? 'Guardando…' : 'Guardar meta'}
              </button>
            </div>
            {weeklyGoalStatus && (
              <p role="status" aria-live="polite" className={styles.weeklyGoalSuccess}>
                {weeklyGoalStatus}
              </p>
            )}
            {weeklyGoalError && (
              <p role="alert" className={styles.weeklyGoalError}>
                {weeklyGoalError}
              </p>
            )}
          </div>
        </section>

        <section className={styles.section} aria-labelledby="teacher-guardian-summaries-heading">
          <div
            className={`${styles.card} ${styles.weeklyGoalCard}`}
            data-testid="teacher-guardian-summaries-card"
          >
            <div className={styles.weeklyGoalCopy}>
              <div className={styles.summariesHeader}>
                <h2 id="teacher-guardian-summaries-heading" className={styles.weeklyGoalTitle}>
                  <Mail size={20} strokeWidth={1.75} aria-hidden="true" />
                  <span>Resúmenes semanales a acudientes</span>
                </h2>
                <EditorialBadge>
                  {featureFlags.isPending
                    ? 'Cargando…'
                    : serverSummariesEnabled
                      ? 'Activado'
                      : 'Desactivado'}
                </EditorialBadge>
              </div>
              <p className={styles.weeklyGoalDescription}>
                Envía cada viernes a las 5:00 p. m. un resumen de cumplimiento y constancia (sin notas numéricas) solo a acudientes habilitados.
              </p>
            </div>
            <div className={styles.weeklyGoalControls}>
              <button
                type="button"
                data-testid="teacher-guardian-summaries-toggle"
                aria-pressed={summariesEnabledDraft}
                disabled={weeklySummariesMutation.isPending || featureFlags.isPending}
                onClick={() => {
                  setSummariesEnabledDraft((prev) => !prev);
                  setSummariesStatus(null);
                  setSummariesError(null);
                }}
                className={
                  summariesEnabledDraft ? styles.toggleActiveButton : styles.toggleButton
                }
              >
                {summariesEnabledDraft ? 'Activado' : 'Desactivado'}
              </button>
              <label htmlFor="teacher-guardian-summaries-cap" className="sr-only">
                Tope diario de correos de resumen semanal
              </label>
              <select
                id="teacher-guardian-summaries-cap"
                data-testid="teacher-guardian-summaries-cap-select"
                value={dailyCapDraft}
                onChange={(e) => {
                  const nextCap = Number(e.target.value);
                  if (Number.isInteger(nextCap) && nextCap >= 1 && nextCap <= 60) {
                    setDailyCapDraft(nextCap);
                    setSummariesStatus(null);
                    setSummariesError(null);
                  }
                }}
                disabled={weeklySummariesMutation.isPending || featureFlags.isPending}
                className={styles.weeklyGoalSelect}
              >
                {(
                  [10, 20, 30, 40, 50, 60].includes(dailyCapDraft)
                    ? [10, 20, 30, 40, 50, 60]
                    : [...new Set([10, 20, 30, 40, 50, 60, dailyCapDraft])].sort(
                        (a, b) => a - b,
                      )
                ).map((cap) => (
                  <option key={cap} value={cap}>
                    Hasta {cap} correos por día
                  </option>
                ))}
              </select>
              <button
                type="button"
                data-testid="teacher-guardian-summaries-save"
                disabled={weeklySummariesMutation.isPending || featureFlags.isPending}
                onClick={() =>
                  weeklySummariesMutation.mutate({
                    enabled: summariesEnabledDraft,
                    dailyCap: dailyCapDraft,
                  })
                }
                className={styles.primaryButton}
              >
                {weeklySummariesMutation.isPending ? 'Guardando…' : 'Guardar configuración'}
              </button>
            </div>
            {summariesStatus && (
              <p role="status" aria-live="polite" className={styles.weeklyGoalSuccess}>
                {summariesStatus}
              </p>
            )}
            {summariesError && (
              <p role="alert" className={styles.weeklyGoalError}>
                {summariesError}
              </p>
            )}
          </div>
        </section>

        <section className={styles.section} aria-labelledby="teacher-quick-links">
          <h2 id="teacher-quick-links">Accesos rápidos</h2>
          <div className={styles.quickGrid}>
            {teacherDestinations.filter(({ href }) => href !== '/inicio').map(({ label, href, description, icon: Icon }) => (
              <Link key={href} href={href} className={styles.quickLink}>
                <span className={styles.iconTile}><Icon size={20} strokeWidth={1.65} aria-hidden="true" /></span>
                <h3>{label}</h3>
                <p>{description}</p>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </TeacherShell>
  );
}
