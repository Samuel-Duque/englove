"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  StudentView,
  StudentViewSchema,
  GroupListResponse,
  GroupListResponseSchema,
  MembershipListResponse,
  MembershipListResponseSchema,
  FeatureFlagsResponse,
  FeatureFlagsResponseSchema,
  Level,
  MessageResponse,
  MessageResponseSchema,
  z,
} from "@upward-english/shared";
import { apiFetch, ApiError } from "../../../../lib/api";
import styles from "./student-detail.module.css";
import { StudentDetailCards } from "./components/StudentDetailCards";
import {
  AffectedRetryActivity,
  StudentDetailModals,
} from "./components/StudentDetailModals";

export function StudentDetailSkeleton() {
  return (
    <div className={styles.page} role="status">
      <span className="sr-only">Cargando ficha del alumno…</span>
      <div className={styles.cards} aria-hidden="true">
        {[1, 2, 3, 4].map((card) => (
          <div key={card} className={`${styles.card} ${styles.skeleton}`} />
        ))}
      </div>
    </div>
  );
}

function wrapDialogFocus(event: React.KeyboardEvent<HTMLDivElement>) {
  if (event.key !== "Tab" || !(event.target instanceof HTMLElement)) return;
  const dialog = event.target.closest('[role="dialog"]');
  if (!dialog) return;
  // Native disabled controls are skipped by Tab, including gated confirmations.
  const focusable = dialog.querySelectorAll<HTMLElement>(
    "button:not(:disabled), input:not(:disabled)",
  );
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.target === (event.shiftKey ? first : last)) {
    event.preventDefault();
    event.stopPropagation();
    (event.shiftKey ? last : first)?.focus();
  }
}

const retryWarningSchema = z.object({
  affectedActivities: z
    .array(
      z.union([
        z.string(),
        z.object({
          assignmentId: z.string(),
          activityId: z.string(),
          activityTitle: z.string(),
          effectiveDueAt: z.string(),
          attemptNumber: z.number(),
        }),
      ]),
    )
    .optional(),
});

export function AlumnoDetailClient({ id }: { id: string }) {
  const queryClient = useQueryClient();

  const studentQuery = useQuery({
    queryKey: ["teacher", "student", id],
    queryFn: () =>
      apiFetch<StudentView>(`/api/v1/students/${id}`, {
        schema: StudentViewSchema,
      }),
  });

  const membershipsQuery = useQuery({
    queryKey: ["teacher", "student", id, "memberships"],
    queryFn: () =>
      apiFetch<MembershipListResponse>(
        `/api/v1/students/${id}/memberships?limit=100`,
        {
          schema: MembershipListResponseSchema,
        },
      ),
  });

  const groupsQuery = useQuery({
    queryKey: ["teacher", "groups", "active"],
    queryFn: () =>
      apiFetch<GroupListResponse>("/api/v1/groups?archived=false&limit=100", {
        schema: GroupListResponseSchema,
      }),
  });

  const featureFlagsQuery = useQuery({
    queryKey: ["teacher", "feature-flags"],
    queryFn: () =>
      apiFetch<FeatureFlagsResponse>("/api/v1/feature-flags", {
        schema: FeatureFlagsResponseSchema,
      }),
  });

  const student = studentQuery.data ?? null;
  const memberships = membershipsQuery.data?.items ?? [];
  const activeGroups = groupsQuery.data?.items ?? [];
  const isGlobalSummariesEnabled = Boolean(
    featureFlagsQuery.data?.flags?.guardian_summaries,
  );

  const isLoading =
    studentQuery.isLoading ||
    membershipsQuery.isLoading ||
    groupsQuery.isLoading;

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [selectedDestinationGroup, setSelectedDestinationGroup] =
    useState<string>("");
  const syncedGroupIdRef = useRef<string | null>(null);

  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [editName, setEditName] = useState("");
  const [editBirthDate, setEditBirthDate] = useState("");
  const [editLevel, setEditLevel] = useState<Level>(Level.A1);
  const [editGuardianName, setEditGuardianName] = useState("");
  const [editGuardianContact, setEditGuardianContact] = useState("");
  const [editGuardianEmail, setEditGuardianEmail] = useState("");
  const [editGuardianSummaryEnabled, setEditGuardianSummaryEnabled] =
    useState(false);
  const [isResubscribeModalOpen, setIsResubscribeModalOpen] = useState(false);
  const [pendingProfilePayload, setPendingProfilePayload] = useState<Record<
    string,
    unknown
  > | null>(null);

  const [isChangeEmailOpen, setIsChangeEmailOpen] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [identityConfirmed, setIdentityConfirmed] = useState(false);
  const [changeEmailError, setChangeEmailError] = useState<string | null>(null);

  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [retryWarningModalOpen, setRetryWarningModalOpen] = useState(false);
  const [affectedActivities, setAffectedActivities] = useState<
    AffectedRetryActivity[]
  >([]);

  useEffect(() => {
    const data = studentQuery.data;
    if (!data) return;

    if (!isEditingProfile) {
      setEditName(data.name);
      setEditBirthDate(data.birthDate ?? "");
      setEditLevel(data.level ?? Level.A1);
      setEditGuardianName(data.guardianName ?? "");
      setEditGuardianContact(data.guardianContact ?? "");
      setEditGuardianEmail(data.guardianEmail ?? "");
      setEditGuardianSummaryEnabled(Boolean(data.guardianSummaryEnabled));
    }

    if (data.groupId && syncedGroupIdRef.current !== data.groupId) {
      syncedGroupIdRef.current = data.groupId;
      setSelectedDestinationGroup(data.groupId);
    }
  }, [studentQuery.data, isEditingProfile]);

  const deleteStudentMutation = useMutation({
    mutationFn: () =>
      apiFetch<void>(`/api/v1/students/${id}`, {
        method: "DELETE",
        headers: {
          Origin: window.location.origin,
        },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["teacher", "students"] });
      window.location.href = "/alumnos";
    },
    onError: (err: unknown) => {
      setDeleteError(
        err instanceof ApiError
          ? err.message
          : "No se pudo dar de baja al estudiante",
      );
    },
  });
  const isDeletingStudent = deleteStudentMutation.isPending;

  const handleDeleteStudent = () => {
    setDeleteError(null);
    deleteStudentMutation.mutate();
  };

  const transferGroupMutation = useMutation({
    mutationFn: ({
      groupId,
      confirmLostRetries,
    }: {
      groupId: string;
      confirmLostRetries: boolean;
    }) =>
      apiFetch<StudentView>(`/api/v1/students/${id}/group`, {
        method: "PUT",
        body: JSON.stringify({
          groupId,
          confirmLostRetries,
        }),
        schema: StudentViewSchema,
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(["teacher", "student", id], updated);
      void queryClient.invalidateQueries({
        queryKey: ["teacher", "student", id, "memberships"],
      });
      void queryClient.invalidateQueries({ queryKey: ["teacher", "students"] });
      void queryClient.invalidateQueries({ queryKey: ["teacher", "groups"] });
      void queryClient.invalidateQueries({ queryKey: ["teacher", "group"] });
      setSuccess("Grupo actualizado exitosamente.");
      setRetryWarningModalOpen(false);
      setAffectedActivities([]);
    },
    onError: (err: unknown) => {
      if (err instanceof ApiError) {
        if (err.code === "UNCONSUMED_RETRY_WARNING") {
          const parsed = retryWarningSchema.safeParse(err.details);
          const acts =
            parsed.success && parsed.data.affectedActivities
              ? parsed.data.affectedActivities
              : [];
          setAffectedActivities(acts);
          setRetryWarningModalOpen(true);
        } else if (err.code === "GROUP_ARCHIVED") {
          setError("El grupo de destino está archivado y no acepta alumnos.");
        } else if (err.code === "STUDENT_NOT_APPROVED") {
          setError("El alumno debe estar aprobado para ser trasladado.");
        } else {
          setError(err.message);
        }
      } else {
        setError("No se pudo trasladar de grupo al alumno");
      }
    },
  });
  const isTransferringGroup = transferGroupMutation.isPending;

  const closeRetryWarning = () => {
    setRetryWarningModalOpen(false);
    setAffectedActivities([]);
  };

  const handleGroupTransfer = (confirmLostRetries = false) => {
    if (
      !selectedDestinationGroup ||
      selectedDestinationGroup === student?.groupId
    )
      return;

    setError(null);
    setSuccess(null);
    transferGroupMutation.mutate({
      groupId: selectedDestinationGroup,
      confirmLostRetries,
    });
  };

  const saveProfileMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch<StudentView>(`/api/v1/students/${id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
        schema: StudentViewSchema,
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(["teacher", "student", id], updated);
      void queryClient.invalidateQueries({ queryKey: ["teacher", "students"] });
      setIsEditingProfile(false);
      setIsResubscribeModalOpen(false);
      setPendingProfilePayload(null);
      setSuccess("Ficha del alumno actualizada.");
    },
    onError: (err: unknown, variables) => {
      if (err instanceof ApiError) {
        if (err.code === "GUARDIAN_SUMMARY_UNSUBSCRIBED") {
          setPendingProfilePayload(variables);
          setIsResubscribeModalOpen(true);
          return;
        }
        if (err.code === "GUARDIAN_EMAIL_REQUIRED") {
          setError(
            "Ingresa un correo electrónico válido del acudiente antes de activar el resumen semanal.",
          );
          return;
        }
        setError(err.message);
        return;
      }
      setError("No se pudo guardar la información del alumno");
    },
  });
  const isSavingProfile = saveProfileMutation.isPending;

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const normalizedAddress = editGuardianEmail.trim().toLowerCase();
    const existingAddress = (student?.guardianEmail ?? "").trim().toLowerCase();
    const isSameAddress =
      normalizedAddress.length > 0 && normalizedAddress === existingAddress;
    const payload: Record<string, unknown> = {
      name: editName.trim(),
      birthDate: editBirthDate || undefined,
      guardianName: editGuardianName.trim() || undefined,
      guardianContact: editGuardianContact.trim() || undefined,
      guardianEmail: normalizedAddress.length > 0 ? normalizedAddress : null,
      guardianSummaryEnabled:
        normalizedAddress.length > 0 ? editGuardianSummaryEnabled : false,
    };
    if (student?.approvalStatus === "approved") {
      payload.level = editLevel;
    }

    if (
      editGuardianSummaryEnabled &&
      student?.guardianSummaryUnsubscribedAt &&
      isSameAddress
    ) {
      setPendingProfilePayload(payload);
      setIsResubscribeModalOpen(true);
      return;
    }

    saveProfileMutation.mutate(payload);
  };

  const handleConfirmResubscribe = () => {
    if (!pendingProfilePayload) return;
    setError(null);
    saveProfileMutation.mutate({
      ...pendingProfilePayload,
      confirmResubscribe: true,
    });
  };

  const resetPasswordMutation = useMutation({
    mutationFn: () =>
      apiFetch<MessageResponse>(`/api/v1/students/${id}/reset-password`, {
        method: "POST",
        schema: MessageResponseSchema,
      }),
    onSuccess: (res) => {
      setSuccess(
        res.message || "Enlace de recuperación enviado al correo del alumno.",
      );
    },
    onError: (err: unknown) => {
      setError(
        err instanceof ApiError
          ? err.message
          : "No se pudo solicitar la recuperación de contraseña",
      );
    },
  });

  const handleConfirmSendPasswordReset = () => {
    setShowResetConfirm(false);
    setError(null);
    setSuccess(null);
    resetPasswordMutation.mutate();
  };

  const changeEmailMutation = useMutation({
    mutationFn: (email: string) =>
      apiFetch<MessageResponse>(`/api/v1/students/${id}/change-email`, {
        method: "POST",
        body: JSON.stringify({ newEmail: email }),
        schema: MessageResponseSchema,
      }),
    onSuccess: (res) => {
      setSuccess(res.message);
      setIsChangeEmailOpen(false);
      setNewEmail("");
      setIdentityConfirmed(false);
      void queryClient.invalidateQueries({
        queryKey: ["teacher", "student", id],
      });
      void queryClient.invalidateQueries({ queryKey: ["teacher", "students"] });
    },
    onError: (err: unknown) => {
      if (err instanceof ApiError) {
        if (err.code === "EMAIL_TAKEN") {
          setChangeEmailError("Ese correo no está disponible");
        } else {
          setChangeEmailError(err.message);
        }
      } else {
        setChangeEmailError("Error al cambiar el correo");
      }
    },
  });
  const isSubmittingEmail = changeEmailMutation.isPending;

  const handleChangeEmail = (e: React.FormEvent) => {
    e.preventDefault();
    if (!identityConfirmed) {
      setChangeEmailError(
        "Debes confirmar que verificaste la identidad del alumno.",
      );
      return;
    }

    setChangeEmailError(null);
    setError(null);
    setSuccess(null);
    changeEmailMutation.mutate(newEmail.trim());
  };

  if (isLoading) return <StudentDetailSkeleton />;

  if (!student) {
    return (
      <div className={styles.page}>
        <h1 className="sr-only">Ficha del estudiante</h1>
        <div role="alert" className={styles.error}>
          <p>
            {studentQuery.error instanceof ApiError &&
            studentQuery.error.statusCode === 404
              ? "Alumno no encontrado."
              : "No se pudo cargar la ficha del alumno."}
          </p>
          <Link href="/alumnos">Volver a alumnos</Link>
        </div>
      </div>
    );
  }

  const activeMembership = memberships.find(
    (membership) => membership.leftAt === null,
  );
  const currentGroupName =
    activeMembership?.groupName ??
    activeGroups.find((group) => group.id === student.groupId)?.name;
  const segment = student.ageSegment === "kids" ? "Kids" : "Teens";

  return (
    <div className={styles.page} onKeyDown={wrapDialogFocus}>
      <nav aria-label="Ruta de la ficha" className={styles.breadcrumb}>
        <ol>
          <li>
            <Link href="/alumnos">Alumnos</Link>
          </li>
          <li aria-hidden="true">/</li>
          <li aria-current="page">{student.name}</li>
        </ol>
      </nav>

      <header className={styles.header}>
        <div>
          <h1>{student.name}</h1>
          <ul className={styles.badges}>
            <li className={styles.badge} data-tone="level">
              {student.level
                ? `Nivel MCER ${student.level}`
                : "Nivel MCER sin asignar"}
            </li>
            {student.ageSegment && (
              <li className={styles.badge}>Segmento {segment}</li>
            )}
          </ul>
        </div>
        <Link
          href={`/estadisticas/estudiantes/${id}`}
          className={styles.button}
        >
          Ver estadísticas <span aria-hidden="true">&nbsp;→</span>
        </Link>
      </header>

      {error && !retryWarningModalOpen && (
        <div role="alert" className={styles.error}>
          <div className={styles.alertBody}>
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              className={styles.button}
              aria-label="Cerrar aviso de error"
            >
              ✕
            </button>
          </div>
        </div>
      )}
      {success && (
        <div role="status" className={styles.success}>
          <div className={styles.alertBody}>
            <span>{success}</span>
            <button
              type="button"
              onClick={() => setSuccess(null)}
              className={styles.button}
              aria-label="Cerrar confirmación"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      <StudentDetailCards
        student={student}
        memberships={memberships}
        activeGroups={activeGroups}
        currentGroupName={currentGroupName}
        isMembershipsError={membershipsQuery.isError}
        isGroupsError={groupsQuery.isError}
        isEditingProfile={isEditingProfile}
        isSavingProfile={isSavingProfile}
        isTransferringGroup={isTransferringGroup}
        isResettingPassword={resetPasswordMutation.isPending}
        editName={editName}
        editBirthDate={editBirthDate}
        editLevel={editLevel}
        editGuardianName={editGuardianName}
        editGuardianContact={editGuardianContact}
        editGuardianEmail={editGuardianEmail}
        editGuardianSummaryEnabled={editGuardianSummaryEnabled}
        isGlobalSummariesEnabled={isGlobalSummariesEnabled}
        selectedDestinationGroup={selectedDestinationGroup}
        onStartEditProfile={() => setIsEditingProfile(true)}
        onCancelEditProfile={() => setIsEditingProfile(false)}
        onSaveProfile={handleSaveProfile}
        onEditNameChange={setEditName}
        onEditBirthDateChange={setEditBirthDate}
        onEditLevelChange={setEditLevel}
        onEditGuardianNameChange={setEditGuardianName}
        onEditGuardianContactChange={setEditGuardianContact}
        onEditGuardianEmailChange={(val) => {
          setEditGuardianEmail(val);
          if (val.trim().length === 0) {
            setEditGuardianSummaryEnabled(false);
          }
        }}
        onEditGuardianSummaryEnabledChange={setEditGuardianSummaryEnabled}
        onDestinationGroupChange={setSelectedDestinationGroup}
        onGroupTransfer={() => handleGroupTransfer(false)}
        onSendPasswordReset={() => setShowResetConfirm(true)}
        onOpenChangeEmail={() => {
          setChangeEmailError(null);
          setIdentityConfirmed(false);
          setNewEmail("");
          setIsChangeEmailOpen(true);
        }}
        onOpenDeleteModal={() => {
          setDeleteConfirmText("");
          setDeleteError(null);
          setIsDeleteModalOpen(true);
        }}
      />

      <StudentDetailModals
        student={student}
        isChangeEmailOpen={isChangeEmailOpen}
        isSubmittingEmail={isSubmittingEmail}
        newEmail={newEmail}
        identityConfirmed={identityConfirmed}
        changeEmailError={changeEmailError}
        isDeleteModalOpen={isDeleteModalOpen}
        isDeletingStudent={isDeletingStudent}
        deleteConfirmText={deleteConfirmText}
        deleteError={deleteError}
        retryWarningModalOpen={retryWarningModalOpen}
        isTransferringGroup={isTransferringGroup}
        affectedActivities={affectedActivities}
        error={error}
        showResetConfirm={showResetConfirm}
        isResubscribeModalOpen={isResubscribeModalOpen}
        isSavingProfile={isSavingProfile}
        onCloseChangeEmail={() => setIsChangeEmailOpen(false)}
        onSubmitChangeEmail={handleChangeEmail}
        onNewEmailChange={setNewEmail}
        onIdentityConfirmedChange={setIdentityConfirmed}
        onCloseDeleteModal={() => setIsDeleteModalOpen(false)}
        onDeleteConfirmTextChange={setDeleteConfirmText}
        onDeleteStudent={handleDeleteStudent}
        onCloseRetryWarning={closeRetryWarning}
        onConfirmTransferWithRetryLoss={() => handleGroupTransfer(true)}
        onConfirmSendPasswordReset={handleConfirmSendPasswordReset}
        onCancelResetConfirm={() => setShowResetConfirm(false)}
        onCloseResubscribeModal={() => {
          setIsResubscribeModalOpen(false);
          setPendingProfilePayload(null);
        }}
        onConfirmResubscribe={handleConfirmResubscribe}
      />
    </div>
  );
}
