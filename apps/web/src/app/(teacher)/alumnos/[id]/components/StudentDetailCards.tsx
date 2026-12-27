"use client";

import React from "react";
import { GroupView, Level, MembershipView, StudentView } from "@upward-english/shared";
import styles from "../student-detail.module.css";

const membershipDate = new Intl.DateTimeFormat("es-CO", {
  dateStyle: "short",
  timeZone: "America/Bogota",
});

function isLevel(val: string): val is Level {
  return (
    val === Level.A1 || val === Level.A2 || val === Level.B1 || val === Level.B2
  );
}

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

export interface StudentDetailCardsProps {
  student: StudentView;
  memberships: MembershipView[];
  activeGroups: GroupView[];
  currentGroupName: string | undefined;
  isMembershipsError: boolean;
  isGroupsError: boolean;
  isEditingProfile: boolean;
  isSavingProfile: boolean;
  isTransferringGroup: boolean;
  isResettingPassword: boolean;
  editName: string;
  editBirthDate: string;
  editLevel: Level;
  editGuardianName: string;
  editGuardianContact: string;
  editGuardianEmail: string;
  editGuardianSummaryEnabled: boolean;
  isGlobalSummariesEnabled: boolean;
  selectedDestinationGroup: string;
  onStartEditProfile: () => void;
  onCancelEditProfile: () => void;
  onSaveProfile: (e: React.FormEvent) => void;
  onEditNameChange: (value: string) => void;
  onEditBirthDateChange: (value: string) => void;
  onEditLevelChange: (level: Level) => void;
  onEditGuardianNameChange: (value: string) => void;
  onEditGuardianContactChange: (value: string) => void;
  onEditGuardianEmailChange: (value: string) => void;
  onEditGuardianSummaryEnabledChange: (enabled: boolean) => void;
  onDestinationGroupChange: (groupId: string) => void;
  onGroupTransfer: () => void;
  onSendPasswordReset: () => void;
  onOpenChangeEmail: () => void;
  onOpenDeleteModal: () => void;
}

export function StudentDetailCards({
  student,
  memberships,
  activeGroups,
  currentGroupName,
  isMembershipsError,
  isGroupsError,
  isEditingProfile,
  isSavingProfile,
  isTransferringGroup,
  isResettingPassword,
  editName,
  editBirthDate,
  editLevel,
  editGuardianName,
  editGuardianContact,
  editGuardianEmail,
  editGuardianSummaryEnabled,
  isGlobalSummariesEnabled,
  selectedDestinationGroup,
  onStartEditProfile,
  onCancelEditProfile,
  onSaveProfile,
  onEditNameChange,
  onEditBirthDateChange,
  onEditLevelChange,
  onEditGuardianNameChange,
  onEditGuardianContactChange,
  onEditGuardianEmailChange,
  onEditGuardianSummaryEnabledChange,
  onDestinationGroupChange,
  onGroupTransfer,
  onSendPasswordReset,
  onOpenChangeEmail,
  onOpenDeleteModal,
}: StudentDetailCardsProps) {
  return (
    <div className={styles.cards}>
      <section className={styles.card} aria-labelledby="student-profile">
        <div className={styles.cardHeader}>
          <h2 id="student-profile">Datos personales y acudiente</h2>
          {!isEditingProfile && (
            <button
              type="button"
              onClick={onStartEditProfile}
              className={styles.button}
              data-tone="primary"
            >
              Editar datos
            </button>
          )}
        </div>

        {isEditingProfile ? (
          <form onSubmit={onSaveProfile} className={styles.form}>
            <div className={styles.fields}>
              <div className={styles.field}>
                <label htmlFor="edit-name">Nombre completo *</label>
                <input
                  id="edit-name"
                  type="text"
                  required
                  maxLength={100}
                  className={styles.control}
                  value={editName}
                  onChange={(event) => onEditNameChange(event.target.value)}
                />
              </div>
              <div className={styles.field}>
                <label htmlFor="edit-bdate">Fecha de nacimiento</label>
                <input
                  id="edit-bdate"
                  type="date"
                  className={styles.control}
                  value={editBirthDate}
                  onChange={(event) => onEditBirthDateChange(event.target.value)}
                />
              </div>
              <div className={styles.field}>
                {student.approvalStatus === "approved" ? (
                  <>
                    <label htmlFor="edit-lvl">Nivel MCER *</label>
                    <select
                      id="edit-lvl"
                      value={editLevel}
                      className={styles.control}
                      onChange={(event) => {
                        if (isLevel(event.target.value))
                          onEditLevelChange(event.target.value);
                      }}
                    >
                      <option value={Level.A1}>A1</option>
                      <option value={Level.A2}>A2</option>
                      <option value={Level.B1}>B1</option>
                      <option value={Level.B2}>B2</option>
                    </select>
                  </>
                ) : (
                  <p className={styles.muted}>
                    El nivel MCER se asigna al aprobar la solicitud.
                  </p>
                )}
              </div>
              <div className={styles.field}>
                <label htmlFor="edit-gname">Nombre del acudiente</label>
                <input
                  id="edit-gname"
                  type="text"
                  maxLength={200}
                  className={styles.control}
                  value={editGuardianName}
                  onChange={(event) => onEditGuardianNameChange(event.target.value)}
                />
              </div>
              <div className={`${styles.field} ${styles.wide}`}>
                <label htmlFor="edit-gcontact">
                  Contacto del acudiente (teléfono o WhatsApp)
                </label>
                <input
                  id="edit-gcontact"
                  type="text"
                  maxLength={200}
                  className={styles.control}
                  value={editGuardianContact}
                  onChange={(event) => onEditGuardianContactChange(event.target.value)}
                />
              </div>
              <div className={`${styles.field} ${styles.wide}`}>
                <label htmlFor="edit-gemail">
                  Correo del acudiente para resumen semanal
                </label>
                <input
                  id="edit-gemail"
                  type="email"
                  maxLength={255}
                  data-testid="teacher-student-guardian-email-input"
                  className={styles.control}
                  value={editGuardianEmail}
                  onChange={(event) => onEditGuardianEmailChange(event.target.value)}
                />
              </div>
              <div className={`${styles.field} ${styles.wide}`}>
                <label className={styles.checkbox}>
                  <input
                    type="checkbox"
                    data-testid="teacher-student-guardian-summary-toggle"
                    checked={editGuardianSummaryEnabled}
                    disabled={
                      editGuardianEmail.trim().length === 0 ||
                      student.approvalStatus !== "approved"
                    }
                    onChange={(event) =>
                      onEditGuardianSummaryEnabledChange(event.target.checked)
                    }
                  />
                  <span>Enviar resumen semanal por correo</span>
                </label>
                {student.approvalStatus !== "approved" ? (
                  <p className={styles.muted}>
                    Aprueba primero la solicitud del estudiante para habilitar el resumen semanal.
                  </p>
                ) : editGuardianEmail.trim().length === 0 ? (
                  <p className={styles.muted}>
                    Ingresa un correo electrónico válido del acudiente para activar esta opción.
                  </p>
                ) : !isGlobalSummariesEnabled ? (
                  <p className={styles.callout}>
                    El interruptor global de resúmenes semanales está desactivado en Inicio. No se enviarán correos hasta activarlo.
                  </p>
                ) : null}
                {student.guardianSummaryUnsubscribedAt && (
                  <p className={styles.callout}>
                    Dado de baja por acudiente el{" "}
                    {formatUnsubscribedDate(student.guardianSummaryUnsubscribedAt)}.
                  </p>
                )}
              </div>
            </div>
            <div className={styles.actions}>
              <button
                type="button"
                disabled={isSavingProfile}
                onClick={onCancelEditProfile}
                className={styles.button}
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSavingProfile}
                className={styles.button}
                data-tone="primary"
              >
                {isSavingProfile ? "Guardando…" : "Guardar"}
              </button>
            </div>
          </form>
        ) : (
          <>
          <dl className={styles.details}>
            <div>
              <dt>Nombre completo</dt>
              <dd>{student.name}</dd>
            </div>
            <div>
              <dt>Fecha de nacimiento</dt>
              <dd className={styles.date}>
                {student.birthDate ? (
                  <time dateTime={student.birthDate}>{student.birthDate}</time>
                ) : (
                  "Sin registrar"
                )}
              </dd>
            </div>
            <div>
              <dt>Nombre del acudiente</dt>
              <dd>{student.guardianName || "Sin registrar"}</dd>
            </div>
            <div>
              <dt>Contacto del acudiente (teléfono o WhatsApp)</dt>
              <dd>{student.guardianContact || "Sin registrar"}</dd>
            </div>
            <div>
              <dt>Correo para resumen semanal</dt>
              <dd>{student.guardianEmail || "Sin registrar"}</dd>
            </div>
            <div>
              <dt>Resumen semanal</dt>
              <dd data-testid="teacher-student-guardian-summary-status">
                {student.guardianSummaryUnsubscribedAt ? (
                  <span className={styles.badge}>
                    Dado de baja por acudiente el{" "}
                    {formatUnsubscribedDate(student.guardianSummaryUnsubscribedAt)}
                  </span>
                ) : student.guardianSummaryEnabled ? (
                  <span className={styles.badge} data-tone="active">
                    Activado
                  </span>
                ) : (
                  <span className={styles.badge}>Desactivado</span>
                )}
              </dd>
            </div>
          </dl>
          {!isGlobalSummariesEnabled && (
            <p className={styles.callout}>
              Los resúmenes semanales están desactivados globalmente en Inicio. Puedes dejar listo el correo del acudiente desde ahora.
            </p>
          )}
          </>
        )}
      </section>

      <section className={styles.card} aria-labelledby="student-group">
        <div className={styles.cardHeader}>
          <h2 id="student-group">Grupo asignado</h2>
        </div>
        <dl className={styles.details}>
          <div>
            <dt>Grupo actual</dt>
            <dd>
              {currentGroupName ??
                (isMembershipsError ? "No disponible" : "Sin grupo activo")}
            </dd>
          </div>
        </dl>
        {isGroupsError ? (
          <p role="alert" className={styles.error}>
            No se pudieron cargar los grupos disponibles.
          </p>
        ) : (
          <div className={styles.transfer}>
            <div className={styles.field}>
              <label htmlFor="destination-group-select">
                Seleccionar grupo de destino
              </label>
              <select
                id="destination-group-select"
                name="destinationGroupId"
                value={
                  activeGroups.some(
                    (group) => group.id === selectedDestinationGroup,
                  )
                    ? selectedDestinationGroup
                    : ""
                }
                onChange={(event) => onDestinationGroupChange(event.target.value)}
                disabled={isTransferringGroup || activeGroups.length === 0}
                className={styles.control}
              >
                <option value="" disabled>
                  {activeGroups.length
                    ? "Elige un grupo"
                    : "No hay grupos activos"}
                </option>
                {activeGroups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={onGroupTransfer}
              disabled={
                isTransferringGroup ||
                selectedDestinationGroup === student.groupId ||
                !activeGroups.some(
                  (group) => group.id === selectedDestinationGroup,
                )
              }
              className={styles.button}
              data-tone="primary"
            >
              {isTransferringGroup ? "Trasladando…" : "Cambiar de grupo"}
            </button>
          </div>
        )}

        <div className={styles.history}>
          <h3 id="membership-history">Historial de membresías</h3>
          {isMembershipsError ? (
            <p role="alert" className={styles.error}>
              No se pudo cargar el historial de membresías.
            </p>
          ) : memberships.length === 0 ? (
            <p className={styles.muted}>No registra historial de grupos.</p>
          ) : (
            <table className={styles.table} aria-labelledby="membership-history">
              <thead>
                <tr>
                  <th scope="col">Grupo</th>
                  <th scope="col">Fecha de ingreso</th>
                  <th scope="col">Fecha de salida</th>
                  <th scope="col">Estado</th>
                </tr>
              </thead>
              <tbody>
                {memberships.map((membership) => (
                  <tr key={membership.id}>
                    <th scope="row">{membership.groupName}</th>
                    <td className={styles.date}>
                      <time dateTime={membership.joinedAt}>
                        {membershipDate.format(new Date(membership.joinedAt))}
                      </time>
                    </td>
                    <td className={styles.date}>
                      {membership.leftAt ? (
                        <time dateTime={membership.leftAt}>
                          {membershipDate.format(new Date(membership.leftAt))}
                        </time>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>
                      <span
                        className={styles.badge}
                        data-tone={
                          membership.leftAt === null ? "active" : undefined
                        }
                      >
                        {membership.leftAt === null ? "Vigente" : "Finalizada"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <section className={styles.card} aria-labelledby="student-access">
        <div className={styles.cardHeader}>
          <h2 id="student-access">Seguridad y soporte de acceso</h2>
        </div>
        <dl className={styles.details}>
          <div className={styles.wide}>
            <dt>Correo de acceso</dt>
            <dd>{student.email ?? "Sin registrar"}</dd>
          </div>
        </dl>
        <div className={`${styles.actions} ${styles.accessActions}`}>
          <button
            type="button"
            onClick={onSendPasswordReset}
            disabled={isResettingPassword}
            className={styles.button}
          >
            {isResettingPassword
              ? "Enviando enlace…"
              : "Enviar enlace de recuperación de contraseña"}
          </button>
          <button
            type="button"
            onClick={onOpenChangeEmail}
            className={styles.button}
          >
            Cambiar correo de acceso
          </button>
        </div>
      </section>

      <section
        className={`${styles.card} ${styles.danger}`}
        aria-labelledby="student-danger"
      >
        <h2 id="student-danger">Zona de peligro</h2>
        <p>
          La baja elimina de forma definitiva la cuenta, las respuestas y los
          audios del estudiante.
        </p>
        <div className={`${styles.actions} ${styles.accessActions}`}>
          <button
            type="button"
            onClick={onOpenDeleteModal}
            className={styles.button}
            data-tone="danger"
          >
            Dar de baja al estudiante
          </button>
        </div>
      </section>
    </div>
  );
}
