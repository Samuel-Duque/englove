'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ArrowRight, BarChart3 } from 'lucide-react';
import {
  ActivityType,
  AssignmentItemAnalysisResponse,
  AssignmentItemAnalysisResponseSchema,
} from '@upward-english/shared';
import { ErrorState } from '../../../../components/error-state';
import { ApiError, apiFetch } from '../../../../lib/api';
import { mapReviewSpec20ErrorMessage } from '../../../../lib/review-spec20-errors';
import styles from './asignacion-detail.module.css';

export interface AssignmentItemAnalysisSectionProps {
  assignmentId: string;
  activityType: ActivityType;
}

export function AssignmentItemAnalysisSection({
  assignmentId,
  activityType,
}: AssignmentItemAnalysisSectionProps) {
  const isSupported =
    activityType === ActivityType.fill_blank ||
    activityType === ActivityType.exam ||
    activityType === ActivityType.listening;

  const analysisQuery = useQuery({
    queryKey: ['teacher', 'assignment', assignmentId, 'item-analysis'],
    enabled: isSupported,
    queryFn: ({ signal }) =>
      apiFetch<AssignmentItemAnalysisResponse>(
        `/api/v1/assignments/${encodeURIComponent(assignmentId)}/item-analysis`,
        {
          schema: AssignmentItemAnalysisResponseSchema,
          signal,
        },
      ),
  });

  if (!isSupported) {
    return null;
  }

  const speedGraderHref = `/revision?assignmentId=${encodeURIComponent(assignmentId)}`;
  const data = analysisQuery.data;

  return (
    <section
      className={styles.itemAnalysisSection}
      aria-labelledby="item-analysis-heading"
      data-testid="teacher-assignment-item-analysis"
    >
      <div className={styles.sectionHeader}>
        <div className={styles.sectionHeadingGroup}>
          <h2 id="item-analysis-heading" className={styles.sectionTitle}>
            <BarChart3 size={18} strokeWidth={1.75} aria-hidden="true" />{' '}
            <span>Diagnóstico por pregunta</span>
          </h2>
          {data ? (
            <p className={styles.sectionSummary}>
              Calculado sobre el último intento calificado de{' '}
              <strong className={styles.tabular}>{data.gradedStudentCount}</strong>{' '}
              {data.gradedStudentCount === 1 ? 'estudiante' : 'estudiantes'}
            </p>
          ) : (
            <p className={styles.sectionSummary}>
              Identifica en qué espacios o distractores reforzar en clase.
            </p>
          )}
        </div>

        <Link
          href={speedGraderHref}
          className={styles.actionLink}
          data-testid="teacher-assignment-open-speedgrader"
        >
          <span>Revisar entregas en SpeedGrader</span>
          <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
        </Link>
      </div>

      {analysisQuery.isLoading ? (
        <div className={`${styles.skeletonBlock} ${styles.skeletonTable}`} role="status">
          <span className="sr-only">Cargando diagnóstico por pregunta…</span>
        </div>
      ) : analysisQuery.isError ? (
        <ErrorState
          variant="teacher"
          editorial
          message={
            analysisQuery.error instanceof ApiError
              ? mapReviewSpec20ErrorMessage(
                  analysisQuery.error.code,
                  analysisQuery.error.message,
                )
              : 'No pudimos cargar el diagnóstico por pregunta.'
          }
          onRetry={() => void analysisQuery.refetch()}
        />
      ) : !data || data.gradedStudentCount === 0 ? (
        <div className={styles.emptyCard}>
          <p className={styles.emptyTitle}>
            Aún no hay entregas calificadas para generar el diagnóstico por pregunta.
          </p>
        </div>
      ) : (
        <div className={styles.itemAnalysisList}>
          {data.blanks.map((blank) => (
            <article
              key={`${blank.itemId}-${blank.blankId}`}
              className={styles.itemAnalysisCard}
              data-testid="teacher-assignment-item-analysis-row"
              data-reinforce={blank.needsReinforcement ? 'true' : undefined}
            >
              <div className={styles.itemAnalysisTop}>
                <div className={styles.itemAnalysisTitleGroup}>
                  <span className={styles.itemAnalysisMeta}>
                    {data.activityType === ActivityType.listening
                      ? `Pregunta ${blank.itemIndex}`
                      : `Ítem ${blank.itemIndex} · Espacio ${blank.blankIndex}`}
                  </span>
                  <p className={styles.itemAnalysisPrompt} lang="en">
                    {blank.promptPreview}
                  </p>
                </div>

                <div className={styles.itemAnalysisScoreGroup}>
                  <span className={styles.itemAnalysisPercent}>{blank.accuracyPercent} %</span>
                  {blank.needsReinforcement && (
                    <span
                      className={styles.itemAnalysisAlert}
                      data-testid="teacher-assignment-item-analysis-alert"
                    >
                      <AlertTriangle size={14} strokeWidth={2.2} aria-hidden="true" />
                      <span>Reforzar en clase</span>
                    </span>
                  )}
                </div>
              </div>

              <div
                className={styles.progressTrack}
                role="progressbar"
                aria-label={
                  data.activityType === ActivityType.listening
                    ? `Acierto en pregunta ${blank.itemIndex}: ${blank.accuracyPercent} por ciento`
                    : `Acierto en ítem ${blank.itemIndex} espacio ${blank.blankIndex}: ${blank.accuracyPercent} por ciento`
                }
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={blank.accuracyPercent}
              >
                <div
                  className={styles.itemAnalysisFill}
                  data-reinforce={blank.needsReinforcement ? 'true' : 'false'}
                  style={{ width: `${blank.accuracyPercent}%` }}
                />
              </div>

              <div className={styles.itemAnalysisDetails}>
                <span className={styles.tabular}>
                  Aciertos: <strong>{blank.correctCount}</strong> · Errores:{' '}
                  <strong>{blank.incorrectCount}</strong> · Sin responder:{' '}
                  <strong>{blank.unansweredCount}</strong>
                </span>
                <span>
                  Respuesta esperada: <strong lang="en">&ldquo;{blank.expectedOptionText}&rdquo;</strong>
                </span>
                {blank.topDistractor && (
                  <span className={styles.itemAnalysisDistractor}>
                    Error más frecuente:{' '}
                    <strong lang="en">&ldquo;{blank.topDistractor.text}&rdquo;</strong> (
                    {blank.topDistractor.count}{' '}
                    {blank.topDistractor.count === 1 ? 'alumno' : 'alumnos'})
                  </span>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
