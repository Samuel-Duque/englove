"use client";

import React from "react";
import { StudentView, z } from "@upward-english/shared";
import {
  AccessibleModal,
  ConfirmDialog,
} from "../../../../../components/ui/modal";
import styles from "../student-detail.module.css";

const emailFormat = z.string().email();

export type AffectedRetryActivity =
  | string
  | {
      assignmentId: string;
      activityId: string;
      activityTitle: string;
      effectiveDueAt: string;
      attemptNumber: number;
    };

const bogotaShortDate = new Intl.DateTimeFormat("es-CO", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "America/Bogota",
});

function formatUnsubscribedDate(iso?: string | null): string {
  if (!iso) return "";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "";
  return bogotaShortDate.format(parsed);
}

export interface StudentDetailModalsProps {
  student: StudentView;
  isChangeEmailOpen: boolean;
  isSubmittingEmail: boolean;
  newEmail: string;
  identityConfirmed: boolean;
  changeEmailError: string | null;
  isDeleteModalOpen: boolean;
  isDeletingStudent: boolean;
  deleteConfirmText: string;
  deleteError: string | null;
  retryWarningModalOpen: boolean;
  isTransferringGroup: boolean;
  affectedActivities: AffectedRetryActivity[];
  error: string | null;
  showResetConfirm: boolean;
  isResubscribeModalOpen: boolean;
  isSavingProfile: boolean;
  onCloseChangeEmail: () => void;
  onSubmitChangeEmail: (e: React.FormEvent) => void;
  onNewEmailChange: (value: string) => void;
  onIdentityConfirmedChange: (checked: boolean) => void;
  onCloseDeleteModal: () => void;
  onDeleteConfirmTextChange: (value: string) => void;
  onDeleteStudent: () => void;
  onCloseRetryWarning: () => void;
  onConfirmTransferWithRetryLoss: () => void;
  onConfirmSendPasswordReset: () => void;
  onCancelResetConfirm: () => void;
  onCloseResubscribeModal: () => void;
  onConfirmResubscribe: () => void;
}

export function StudentDetailModals({
  student,
  isChangeEmailOpen,
  isSubmittingEmail,
  newEmail,
  identityConfirmed,
  changeEmailError,
  isDeleteModalOpen,
  isDeletingStudent,
  deleteConfirmText,
  deleteError,
  retryWarningModalOpen,
  isTransferringGroup,
  affectedActivities,
  error,
  showResetConfirm,
  isResubscribeModalOpen,
  isSavingProfile,
  onCloseChangeEmail,
  onSubmitChangeEmail,
  onNewEmailChange,
  onIdentityConfirmedChange,
  onCloseDeleteModal,
  onDeleteConfirmTextChange,
  onDeleteStudent,
  onCloseRetryWarning,
  onConfirmTransferWithRetryLoss,
  onConfirmSendPasswordReset,
  onCancelResetConfirm,
  onCloseResubscribeModal,
  onConfirmResubscribe,
}: StudentDetailModalsProps) {
  return (
    <>
      <AccessibleModal
        isOpen={isChangeEmailOpen}
        onClose={onCloseChangeEmail}
        title="Cambiar correo de acceso"
        dialogClassName={styles.criticalDialog}
        dismissible={!isSubmittingEmail}
      >
        <form onSubmit={onSubmitChangeEmail} className={styles.dialogBody}>
          <div className={styles.field}>
            <label htmlFor="current-access-email">Correo actual</label>
            <input
              id="current-access-email"
              type="email"
              value={student.email ?? ""}
              readOnly
              className={styles.control}
            />
          </div>
          <div className={styles.field}>
            <label htmlFor="change-new-email">Nuevo correo electrónico *</label>
            <input
              id="change-new-email"
              type="email"
              required
              maxLength={255}
              value={newEmail}
              disabled={isSubmittingEmail}
              aria-describedby={
                changeEmailError ? "change-email-error" : undefined
              }
              onChange={(event) => onNewEmailChange(event.target.value)}
              className={styles.control}
            />
            {changeEmailError && (
              <p id="change-email-error" role="alert" className={styles.error}>
                {changeEmailError}
              </p>
            )}
          </div>
          <p className={styles.callout}>
            El cambio cierra las sesiones activas del estudiante, envía avisos
            al correo anterior y al nuevo y queda registrado en la bitácora de
            auditoría.
          </p>
          <label className={styles.checkbox}>
            <input
              type="checkbox"
              required
              checked={identityConfirmed}
              disabled={isSubmittingEmail}
              onChange={(event) =>
                onIdentityConfirmedChange(event.target.checked)
              }
            />
            <span>
              Confirmo que verifiqué la identidad del alumno fuera de la
              plataforma.
            </span>
          </label>
          <div className={`${styles.actions} ${styles.dialogActions}`}>
            <button
              type="button"
              disabled={isSubmittingEmail}
              onClick={onCloseChangeEmail}
              className={styles.button}
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={
                isSubmittingEmail ||
                !identityConfirmed ||
                !emailFormat.safeParse(newEmail.trim()).success
              }
              className={styles.button}
              data-tone="primary"
            >
              {isSubmittingEmail ? "Actualizando…" : "Confirmar cambio"}
            </button>
          </div>
        </form>
      </AccessibleModal>

      <AccessibleModal
        isOpen={isDeleteModalOpen}
        onClose={onCloseDeleteModal}
        title="Confirmar baja definitiva"
        dialogClassName={styles.criticalDialog}
        dismissible={!isDeletingStudent}
      >
        <div className={styles.dialogBody}>
          <p className={styles.error}>
            La baja de <strong>{student.name}</strong> es irreversible.
          </p>
          <ul>
            <li>
              Se conserva el número histórico de alumnos en las asignaciones
              abiertas y cerradas.
            </li>
            <li>
              Se eliminan las referencias a su correo en los registros de
              auditoría.
            </li>
            <li>Se borran los audios guardados en Cloudflare R2.</li>
            <li>
              Se eliminan la cuenta, las membresías y los intentos del
              estudiante.
            </li>
          </ul>
          <div className={styles.field}>
            <label htmlFor="delete-confirm-input">
              Escribe <strong>ELIMINAR</strong> para confirmar la baja
            </label>
            <input
              id="delete-confirm-input"
              type="text"
              value={deleteConfirmText}
              disabled={isDeletingStudent}
              autoComplete="off"
              spellCheck={false}
              placeholder="ELIMINAR"
              onChange={(event) =>
                onDeleteConfirmTextChange(event.target.value)
              }
              className={styles.control}
            />
          </div>
          {deleteError && (
            <p role="alert" className={styles.error}>
              {deleteError}
            </p>
          )}
          <div className={`${styles.actions} ${styles.dialogActions}`}>
            <button
              type="button"
              disabled={isDeletingStudent}
              onClick={onCloseDeleteModal}
              className={styles.button}
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={isDeletingStudent || deleteConfirmText !== "ELIMINAR"}
              onClick={onDeleteStudent}
              className={styles.button}
              data-tone="danger"
            >
              {isDeletingStudent
                ? "Dando de baja…"
                : "Confirmar baja definitiva"}
            </button>
          </div>
        </div>
      </AccessibleModal>

      <AccessibleModal
        isOpen={retryWarningModalOpen}
        onClose={onCloseRetryWarning}
        title="Pérdida definitiva de reintentos"
        dialogClassName={styles.criticalDialog}
        dismissible={!isTransferringGroup}
      >
        <div className={styles.dialogBody}>
          <p className={styles.error}>
            El traslado revocará definitivamente los reintentos pendientes en el
            grupo actual, incluso si el alumno vuelve a ese grupo.
          </p>
          {affectedActivities.length > 0 && (
            <div className={styles.callout}>
              <p>
                <strong>Actividades con reintentos que se revocarán</strong>
              </p>
              <ul>
                {affectedActivities.map((activity, index) => (
                  <li
                    key={
                      typeof activity === "string"
                        ? index
                        : activity.assignmentId
                    }
                  >
                    {typeof activity === "string"
                      ? activity
                      : activity.activityTitle}
                    {typeof activity !== "string" && activity.attemptNumber
                      ? ` (Intento #${activity.attemptNumber})`
                      : null}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {error && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
          <div className={`${styles.actions} ${styles.dialogActions}`}>
            <button
              type="button"
              disabled={isTransferringGroup}
              onClick={onCloseRetryWarning}
              className={styles.button}
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={isTransferringGroup}
              onClick={onConfirmTransferWithRetryLoss}
              className={styles.button}
              data-tone="danger"
            >
              {isTransferringGroup
                ? "Trasladando…"
                : "Confirmar traslado definitivo"}
            </button>
          </div>
        </div>
      </AccessibleModal>

      <ConfirmDialog
        isOpen={showResetConfirm}
        title="Recuperación de contraseña"
        message="¿Deseas enviar un enlace de recuperación de contraseña al correo del alumno?"
        confirmText="Enviar enlace"
        onConfirm={onConfirmSendPasswordReset}
        onCancel={onCancelResetConfirm}
      />

      <AccessibleModal
        isOpen={isResubscribeModalOpen}
        onClose={onCloseResubscribeModal}
        title="Confirmar reactivación del resumen semanal"
        dialogClassName={styles.criticalDialog}
        dismissible={!isSavingProfile}
      >
        <div className={styles.dialogBody}>
          <p>
            El acudiente solicitó dejar de recibir estos correos el{" "}
            <strong>
              {formatUnsubscribedDate(student.guardianSummaryUnsubscribedAt) || "—"}
            </strong>
            . ¿Confirmas que pidió reactivarlos?
          </p>
          <div className={`${styles.actions} ${styles.dialogActions}`}>
            <button
              type="button"
              disabled={isSavingProfile}
              onClick={onCloseResubscribeModal}
              className={styles.button}
            >
              Cancelar
            </button>
            <button
              type="button"
              data-testid="teacher-student-resubscribe-confirm"
              disabled={isSavingProfile}
              onClick={onConfirmResubscribe}
              className={styles.button}
              data-tone="primary"
            >
              {isSavingProfile ? "Reactivando…" : "Sí, confirmar reactivación"}
            </button>
          </div>
        </div>
      </AccessibleModal>
    </>
  );
}
