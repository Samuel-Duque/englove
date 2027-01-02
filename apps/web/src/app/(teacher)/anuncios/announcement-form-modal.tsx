'use client';

import React, { useEffect, useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import {
  ANNOUNCEMENT_BODY_MAX_LENGTH,
  ANNOUNCEMENT_MAX_ATTACHMENTS,
  ANNOUNCEMENT_MAX_LINKS,
  ANNOUNCEMENT_TITLE_MAX_LENGTH,
  AnnouncementAttachmentKind,
  AnnouncementTargetScope,
  CreateAnnouncementSchema,
  type GroupView,
  type StudentView,
  type TeacherAnnouncementView,
} from '@upward-english/shared';
import { FileText, Link2, Paperclip, Pin, Plus, Trash2, Upload } from 'lucide-react';
import { AccessibleModal } from '../../../components/ui/modal';
import { ApiError } from '../../../lib/api';
import {
  formatFileSize,
  mapAnnouncementErrorMessage,
  uploadAnnouncementAttachment,
} from '../../../lib/announcement-attachments';
import styles from './anuncios.module.css';

export interface UploadedAttachmentItem {
  id: string;
  kind: AnnouncementAttachmentKind;
  originalFilename: string;
  sizeBytes: number;
}

export interface AnnouncementFormValues {
  title: string;
  body: string;
  targetScope: AnnouncementTargetScope;
  groupIds: string[];
  studentIds: string[];
  links: Array<{ url: string; label: string }>;
  isPinned: boolean;
}

export interface AnnouncementFormSubmitPayload {
  title: string | null;
  body: string;
  targetScope: AnnouncementTargetScope;
  groupIds: string[];
  studentIds: string[];
  links: Array<{ url: string; label?: string }>;
  attachmentIds: string[];
  isPinned: boolean;
}

interface AnnouncementFormModalProps {
  isOpen: boolean;
  editingAnnouncement: TeacherAnnouncementView | null;
  preselectedGroupId?: string | null;
  groups: GroupView[];
  students: StudentView[];
  pinnedCount: number;
  maxPinned: number;
  isSubmitting: boolean;
  serverError: string | null;
  onClose: () => void;
  onSubmitPayload: (payload: AnnouncementFormSubmitPayload) => void;
}

export function AnnouncementFormModal({
  isOpen,
  editingAnnouncement,
  preselectedGroupId,
  groups,
  students,
  pinnedCount,
  maxPinned,
  isSubmitting,
  serverError,
  onClose,
  onSubmitPayload,
}: AnnouncementFormModalProps) {
  const [attachments, setAttachments] = useState<UploadedAttachmentItem[]>([]);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  const form = useForm<AnnouncementFormValues>({
    defaultValues: {
      title: '',
      body: '',
      targetScope: AnnouncementTargetScope.all,
      groupIds: [],
      studentIds: [],
      links: [],
      isPinned: false,
    },
  });

  const {
    fields: linkFields,
    append: appendLink,
    remove: removeLink,
  } = useFieldArray({
    control: form.control,
    name: 'links',
  });

  useEffect(() => {
    if (!isOpen) return;
    setUploadError(null);
    setValidationError(null);
    setUploadProgress(null);

    if (editingAnnouncement) {
      form.reset({
        title: editingAnnouncement.title ?? '',
        body: editingAnnouncement.body,
        targetScope: editingAnnouncement.targetScope,
        groupIds: editingAnnouncement.targetGroups.map((g) => g.id),
        studentIds: editingAnnouncement.targetStudents.map((s) => s.id),
        links: editingAnnouncement.links.map((l) => ({
          url: l.url,
          label: l.label ?? '',
        })),
        isPinned: editingAnnouncement.isPinned,
      });
      setAttachments(
        editingAnnouncement.attachments.map((att) => ({
          id: att.id,
          kind: att.kind,
          originalFilename: att.originalFilename,
          sizeBytes: att.sizeBytes,
        })),
      );
      return;
    }

    const hasPreselected = Boolean(preselectedGroupId);
    form.reset({
      title: '',
      body: '',
      targetScope: hasPreselected
        ? AnnouncementTargetScope.targeted
        : AnnouncementTargetScope.all,
      groupIds: hasPreselected && preselectedGroupId ? [preselectedGroupId] : [],
      studentIds: [],
      links: [],
      isPinned: false,
    });
    setAttachments([]);
  }, [isOpen, editingAnnouncement, preselectedGroupId, form]);

  const bodyValue = form.watch('body');
  const scopeValue = form.watch('targetScope');
  const selectedGroupIds = form.watch('groupIds');
  const selectedStudentIds = form.watch('studentIds');
  const isPinnedValue = form.watch('isPinned');

  const alreadyAtPinLimit =
    pinnedCount >= maxPinned && !editingAnnouncement?.isPinned;

  const toggleGroup = (groupId: string) => {
    const next = selectedGroupIds.includes(groupId)
      ? selectedGroupIds.filter((id) => id !== groupId)
      : [...selectedGroupIds, groupId];
    form.setValue('groupIds', next, { shouldDirty: true });
    setValidationError(null);
  };

  const toggleStudent = (studentId: string) => {
    const next = selectedStudentIds.includes(studentId)
      ? selectedStudentIds.filter((id) => id !== studentId)
      : [...selectedStudentIds, studentId];
    form.setValue('studentIds', next, { shouldDirty: true });
    setValidationError(null);
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = event.target.files;
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList);
    event.target.value = '';
    setUploadError(null);

    const remainingSlots = ANNOUNCEMENT_MAX_ATTACHMENTS - attachments.length;
    if (files.length > remainingSlots) {
      setUploadError(
        `Puedes adjuntar hasta ${ANNOUNCEMENT_MAX_ATTACHMENTS} archivos por aviso.`,
      );
      return;
    }

    setIsUploading(true);
    try {
      for (const file of files) {
        setUploadProgress(5);
        const confirmed = await uploadAnnouncementAttachment(file, (pct) => {
          setUploadProgress(pct);
        });
        setAttachments((prev) => [
          ...prev,
          {
            id: confirmed.id,
            kind: confirmed.kind,
            originalFilename: confirmed.originalFilename,
            sizeBytes: confirmed.sizeBytes,
          },
        ]);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setUploadError(mapAnnouncementErrorMessage(err.code, err.message));
      } else {
        setUploadError('No se pudo subir el archivo. Intenta nuevamente.');
      }
    } finally {
      setIsUploading(false);
      setUploadProgress(null);
    }
  };

  const onValidForm = (values: AnnouncementFormValues) => {
    setValidationError(null);
    const cleanedLinks = values.links
      .filter((l) => l.url.trim().length > 0)
      .map((l) => {
        const label = l.label.trim();
        return label ? { url: l.url.trim(), label } : { url: l.url.trim() };
      });

    const candidate = {
      title: values.title.trim() ? values.title.trim() : null,
      body: values.body.trim(),
      targetScope: values.targetScope,
      groupIds:
        values.targetScope === AnnouncementTargetScope.targeted
          ? values.groupIds
          : [],
      studentIds:
        values.targetScope === AnnouncementTargetScope.targeted
          ? values.studentIds
          : [],
      links: cleanedLinks,
      attachmentIds: attachments.map((a) => a.id),
      isPinned: values.isPinned,
    };

    const parsed = CreateAnnouncementSchema.safeParse(candidate);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      setValidationError(firstIssue?.message ?? 'Revisa los datos del aviso.');
      return;
    }

    onSubmitPayload({
      title: parsed.data.title ?? null,
      body: parsed.data.body,
      targetScope: parsed.data.targetScope,
      groupIds: parsed.data.groupIds,
      studentIds: parsed.data.studentIds,
      links: parsed.data.links,
      attachmentIds: parsed.data.attachmentIds,
      isPinned: parsed.data.isPinned,
    });
  };

  const combinedError = serverError ?? validationError;
  const approvedStudents = students.filter(
    (s) => s.approvalStatus === 'approved' || s.approvalStatus === undefined,
  );

  return (
    <AccessibleModal
      isOpen={isOpen}
      onClose={onClose}
      title={editingAnnouncement ? 'Editar aviso' : 'Nuevo aviso'}
      description="Comunica indicaciones, enlaces o material de apoyo. Los alumnos no pueden responder este aviso."
      maxWidthClass="max-w-2xl"
    >
      <form
        data-testid="teacher-announcement-form"
        className={styles.form}
        onSubmit={(event) => {
          void form.handleSubmit(onValidForm)(event);
        }}
        noValidate
      >
        {combinedError && (
          <p className={styles.errorBox} role="alert">
            {combinedError}
          </p>
        )}

        <div className={styles.field}>
          <div className={styles.labelRow}>
            <label htmlFor="announcement-title" className={styles.label}>
              Título (opcional)
            </label>
            <span className={styles.counter}>
              {form.watch('title').length} / {ANNOUNCEMENT_TITLE_MAX_LENGTH}
            </span>
          </div>
          <input
            id="announcement-title"
            data-initial-focus=""
            type="text"
            maxLength={ANNOUNCEMENT_TITLE_MAX_LENGTH}
            className={styles.input}
            placeholder="Ej. Recordatorio de clase del viernes"
            {...form.register('title')}
          />
        </div>

        <div className={styles.field}>
          <div className={styles.labelRow}>
            <label htmlFor="announcement-body" className={styles.label}>
              Mensaje
            </label>
            <span className={styles.counter}>
              {bodyValue.length} / {ANNOUNCEMENT_BODY_MAX_LENGTH}
            </span>
          </div>
          <textarea
            id="announcement-body"
            rows={5}
            required
            maxLength={ANNOUNCEMENT_BODY_MAX_LENGTH}
            className={styles.textarea}
            placeholder="Escribe el aviso en texto claro para tus estudiantes..."
            {...form.register('body')}
          />
        </div>

        <fieldset className={styles.field}>
          <legend className={styles.label}>Destinatarios</legend>
          <div className={styles.scopeRow}>
            <button
              type="button"
              className={styles.filterBtn}
              aria-pressed={scopeValue === AnnouncementTargetScope.all}
              onClick={() => {
                form.setValue('targetScope', AnnouncementTargetScope.all, {
                  shouldDirty: true,
                });
                setValidationError(null);
              }}
            >
              Todos los alumnos
            </button>
            <button
              type="button"
              className={styles.filterBtn}
              aria-pressed={scopeValue === AnnouncementTargetScope.targeted}
              onClick={() => {
                form.setValue('targetScope', AnnouncementTargetScope.targeted, {
                  shouldDirty: true,
                });
                setValidationError(null);
              }}
            >
              Destinatarios seleccionados
            </button>
          </div>

          {scopeValue === AnnouncementTargetScope.targeted && (
            <div className={styles.field}>
              <p className={styles.metaText}>
                Puedes combinar grupos y alumnos individuales (se deduplican automáticamente).
              </p>

              <p className={styles.label}>Grupos ({selectedGroupIds.length})</p>
              <div className={styles.pickerBox}>
                {groups.length === 0 ? (
                  <p className={styles.metaText}>No hay grupos activos.</p>
                ) : (
                  groups.map((group) => (
                    <label key={group.id} className={styles.checkboxRow}>
                      <input
                        type="checkbox"
                        checked={selectedGroupIds.includes(group.id)}
                        onChange={() => toggleGroup(group.id)}
                      />
                      <span>{group.name}</span>
                    </label>
                  ))
                )}
              </div>

              <p className={styles.label}>
                Alumnos aprobados ({selectedStudentIds.length})
              </p>
              <div className={styles.pickerBox}>
                {approvedStudents.length === 0 ? (
                  <p className={styles.metaText}>No hay alumnos aprobados.</p>
                ) : (
                  approvedStudents.map((student) => (
                    <label key={student.id} className={styles.checkboxRow}>
                      <input
                        type="checkbox"
                        checked={selectedStudentIds.includes(student.id)}
                        onChange={() => toggleStudent(student.id)}
                      />
                      <span>{student.name}</span>
                    </label>
                  ))
                )}
              </div>
            </div>
          )}
        </fieldset>

        <div className={styles.field}>
          <div className={styles.labelRow}>
            <span className={styles.label}>
              <Link2 size={16} aria-hidden="true" className="inline mr-1" />
              Enlaces ({linkFields.length} / {ANNOUNCEMENT_MAX_LINKS})
            </span>
            <button
              type="button"
              className={styles.secondaryBtn}
              disabled={linkFields.length >= ANNOUNCEMENT_MAX_LINKS}
              onClick={() => appendLink({ url: '', label: '' })}
            >
              <Plus size={16} aria-hidden="true" /> Agregar enlace
            </button>
          </div>
          {linkFields.map((field, index) => (
            <div key={field.id} className={styles.linkItem}>
              <input
                type="url"
                className={styles.input}
                aria-label={`URL del enlace ${index + 1}`}
                placeholder="https://..."
                {...form.register(`links.${index}.url`)}
              />
              <input
                type="text"
                maxLength={80}
                className={styles.input}
                aria-label={`Etiqueta del enlace ${index + 1}`}
                placeholder="Nombre opcional"
                {...form.register(`links.${index}.label`)}
              />
              <button
                type="button"
                className={styles.dangerBtn}
                aria-label={`Quitar enlace ${index + 1}`}
                onClick={() => removeLink(index)}
              >
                <Trash2 size={16} aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>

        <div className={styles.field}>
          <div className={styles.labelRow}>
            <span className={styles.label}>
              <Paperclip size={16} aria-hidden="true" className="inline mr-1" />
              Adjuntos ({attachments.length} / {ANNOUNCEMENT_MAX_ATTACHMENTS})
            </span>
            <label className={styles.secondaryBtn}>
              <Upload size={16} aria-hidden="true" />
              <span>{isUploading ? 'Subiendo…' : 'Subir imagen o PDF'}</span>
              <input
                type="file"
                className="sr-only"
                multiple
                accept="image/jpeg,image/png,image/webp,application/pdf"
                disabled={
                  isUploading ||
                  attachments.length >= ANNOUNCEMENT_MAX_ATTACHMENTS
                }
                onChange={(event) => {
                  void handleFileChange(event);
                }}
              />
            </label>
          </div>
          <p className={styles.metaText}>
            Imágenes JPG/PNG/WebP hasta 2 MB · Documentos PDF hasta 10 MB.
          </p>

          {uploadProgress !== null && (
            <div
              className={styles.progressTrack}
              role="progressbar"
              aria-valuenow={uploadProgress}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Progreso de subida del archivo"
            >
              <div
                className={styles.progressBar}
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          )}

          {uploadError && (
            <p className={styles.fieldError} role="alert">
              {uploadError}
            </p>
          )}

          {attachments.length > 0 && (
            <ul className={styles.readsList} aria-label="Archivos adjuntos">
              {attachments.map((att) => (
                <li key={att.id} className={styles.readsItem}>
                  <span>
                    <FileText size={16} aria-hidden="true" className="inline mr-1" />
                    <strong>{att.originalFilename}</strong>{' '}
                    <span className={styles.metaText}>
                      ({att.kind === AnnouncementAttachmentKind.pdf ? 'PDF' : 'Imagen'} ·{' '}
                      {formatFileSize(att.sizeBytes)})
                    </span>
                  </span>
                  <button
                    type="button"
                    className={styles.dangerBtn}
                    onClick={() =>
                      setAttachments((prev) => prev.filter((item) => item.id !== att.id))
                    }
                  >
                    Quitar
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <label className={styles.checkboxRow}>
          <input
            type="checkbox"
            checked={isPinnedValue}
            onChange={(event) =>
              form.setValue('isPinned', event.target.checked, {
                shouldDirty: true,
              })
            }
          />
          <Pin size={16} aria-hidden="true" />
          <span>
            Fijar arriba ({pinnedCount} / {maxPinned} fijados actualmente)
          </span>
        </label>
        {alreadyAtPinLimit && isPinnedValue && (
          <p className={styles.fieldError} role="alert">
            Ya tienes {maxPinned} avisos fijados. Quita el fijado de uno para fijar este.
          </p>
        )}

        <div className={styles.formActions}>
          <button
            type="button"
            className={styles.secondaryBtn}
            onClick={onClose}
            disabled={isSubmitting}
          >
            Cancelar
          </button>
          <button
            type="submit"
            className={styles.primaryBtn}
            disabled={isSubmitting || isUploading}
          >
            {isSubmitting
              ? 'Guardando…'
              : editingAnnouncement
                ? 'Guardar cambios'
                : 'Publicar aviso'}
          </button>
        </div>
      </form>
    </AccessibleModal>
  );
}
