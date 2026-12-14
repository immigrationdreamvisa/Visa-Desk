'use client';

import React from 'react';
import { FileText, Plus, Trash2 } from 'lucide-react';
import { isFieldVisible } from '@/lib/validation';
import type { CaseDocumentItem, ChecklistItem, SiteFormVersion } from '@/lib/types';

interface DynamicSiteFormProps {
  formVersion: SiteFormVersion;
  fieldValues: Record<string, string | boolean>;
  checklist: ChecklistItem[];
  documents?: CaseDocumentItem[];
  fieldErrors: Record<string, string>;
  onChangeField: (key: string, value: string | boolean) => void;
  onChangeChecklist: (next: ChecklistItem[]) => void;
  onChangeDocuments?: (next: CaseDocumentItem[]) => void;
  enableDocumentUpload?: boolean;
  readOnly?: boolean;
}

export function DynamicSiteForm({
  formVersion,
  fieldValues,
  checklist,
  documents,
  fieldErrors,
  onChangeField,
  onChangeChecklist,
  onChangeDocuments,
  enableDocumentUpload = false,
  readOnly = false,
}: DynamicSiteFormProps) {
  const [newItemText, setNewItemText] = React.useState('');
  const [internalDocs, setInternalDocs] = React.useState<CaseDocumentItem[]>([]);
  const [docNameInput, setDocNameInput] = React.useState('');
  const [docUrlInput, setDocUrlInput] = React.useState('');
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [uploadingDoc, setUploadingDoc] = React.useState(false);
  const [docUploadError, setDocUploadError] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const activeDocuments = documents !== undefined ? documents : internalDocs;
  const setDocumentsList = (next: CaseDocumentItem[]) => {
    if (onChangeDocuments) {
      onChangeDocuments(next);
    } else {
      setInternalDocs(next);
    }
  };

  const uploadFileAndBuildItem = async (file: File, customName?: string): Promise<CaseDocumentItem | null> => {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/admin/uploads', {
      method: 'POST',
      body: fd,
      credentials: 'same-origin',
    });
    const data = (await res.json().catch(() => ({}))) as {
      url?: string;
      fileName?: string;
      fileSize?: number;
      mimeType?: string;
      error?: string;
    };
    if (!res.ok || !data.url) {
      setDocUploadError(data.error || 'Could not upload document file.');
      return null;
    }
    return {
      id: `doc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      documentName: customName?.trim() || file.name.replace(/\.[^.]+$/, '') || file.name,
      fileName: data.fileName || file.name,
      url: data.url,
      fileSize: data.fileSize ?? file.size,
      mimeType: data.mimeType || file.type || undefined,
      uploadedAt: new Date().toISOString(),
    };
  };

  const handleFilePicked = async (f: File | null) => {
    setSelectedFile(f);
    if (!f) return;
    const defaultName = docNameInput.trim() || f.name.replace(/\.[^.]+$/, '') || f.name;
    if (!docNameInput.trim()) {
      setDocNameInput(defaultName);
    }
    if (enableDocumentUpload) {
      setDocUploadError(null);
      setUploadingDoc(true);
      try {
        const uploadedItem = await uploadFileAndBuildItem(f, defaultName);
        if (uploadedItem) {
          setDocumentsList([...activeDocuments, uploadedItem]);
          setDocNameInput('');
          setSelectedFile(null);
          if (fileInputRef.current) {
            fileInputRef.current.value = '';
          }
        }
      } catch {
        setDocUploadError('Network error while uploading document file.');
      } finally {
        setUploadingDoc(false);
      }
    }
  };

  const addDocumentItem = async () => {
    const cleanName = docNameInput.trim();
    const cleanManualUrl = docUrlInput.trim();
    if (!cleanName && !selectedFile && !cleanManualUrl) return;
    setDocUploadError(null);

    if (selectedFile && enableDocumentUpload) {
      setUploadingDoc(true);
      try {
        const uploadedItem = await uploadFileAndBuildItem(selectedFile, cleanName);
        if (!uploadedItem) return;
        setDocumentsList([...activeDocuments, uploadedItem]);
      } catch {
        setDocUploadError('Network error while uploading document file.');
        return;
      } finally {
        setUploadingDoc(false);
      }
    } else {
      const item: CaseDocumentItem = {
        id: `doc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        documentName: cleanName || selectedFile?.name || 'Document',
        fileName: selectedFile?.name || (cleanManualUrl ? 'External link' : 'Attached in office file'),
        url: cleanManualUrl || undefined,
        fileSize: selectedFile?.size,
        mimeType: selectedFile?.type || undefined,
        uploadedAt: new Date().toISOString(),
      };
      setDocumentsList([...activeDocuments, item]);
    }

    setDocNameInput('');
    setDocUrlInput('');
    setSelectedFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const addChecklistItem = () => {
    const trimmed = newItemText.trim();
    if (!trimmed) return;
    onChangeChecklist([
      ...checklist,
      { id: `chk_${Date.now()}`, label: trimmed, completed: false },
    ]);
    setNewItemText('');
  };

  return (
    <div className="space-y-8">
      {formVersion.steps.map((stepTitle, stepIdx) => {
        const stepFields = formVersion.fields
          .filter((f) => f.stepIndex === stepIdx)
          .sort((a, b) => a.order - b.order);

        const visibleFields = stepFields.filter((f) => isFieldVisible(f, fieldValues));
        if (visibleFields.length === 0) return null;

        return (
          <section key={stepIdx} className="space-y-4">
            {formVersion.steps.length > 1 ? (
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono text-[#5944DF] font-semibold tabular-nums">
                  Step {stepIdx + 1} of {formVersion.steps.length}
                </span>
                <span className="text-[#D4CFE3]" aria-hidden="true">
                  ·
                </span>
                <h3 className="text-sm font-bold text-[#191827]">{stepTitle}</h3>
              </div>
            ) : (
              <div className="bg-[#F7F6FB] border border-[#E7E4EE] rounded-[10px] px-4 py-2.5">
                <h3 className="text-sm font-bold text-[#191827]">{stepTitle}</h3>
              </div>
            )}

            <div
              className={
                formVersion.layout === 'two_column'
                  ? 'grid grid-cols-1 md:grid-cols-2 gap-5'
                  : formVersion.layout === 'single_column' || formVersion.steps.length === 1
                    ? 'grid grid-cols-1 gap-4'
                    : 'grid grid-cols-1 md:grid-cols-2 gap-5'
              }
            >
              {visibleFields.map((field) => {
                const err = fieldErrors[field.key];
                const rawVal = fieldValues[field.key];

                if (field.type === 'documents') {
                  return (
                    <div
                      key={field.key}
                      className={
                        formVersion.layout === 'single_column' ||
                        (formVersion.layout !== 'two_column' && formVersion.steps.length === 1)
                          ? ''
                          : 'md:col-span-2'
                      }
                    >
                      <div className="border border-dashed border-[#D4CFE3] rounded-[10px] p-4 bg-[#F7F6FB]/50 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-[#191827]">
                            {field.label}
                          </span>
                          {activeDocuments.length > 0 && (
                            <span className="text-xs font-mono text-[#625E73] tabular-nums">
                              {activeDocuments.length} document
                              {activeDocuments.length === 1 ? '' : 's'}
                            </span>
                          )}
                        </div>

                        {activeDocuments.length === 0 ? (
                          <p className="text-xs italic text-[#625E73]">No documents added yet.</p>
                        ) : (
                          <div className="divide-y divide-[#E7E4EE] border border-[#E7E4EE] rounded-[10px] bg-white">
                            {activeDocuments.map((doc) => (
                              <div
                                key={doc.id}
                                className="px-3 py-2 flex items-center justify-between gap-3 text-xs"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <FileText className="w-4 h-4 text-[#5944DF] shrink-0" />
                                  <div className="min-w-0">
                                    <div className="font-medium text-[#191827] truncate">
                                      {doc.documentName}
                                    </div>
                                    <div className="text-[#625E73] truncate">
                                      {doc.fileName}
                                      {typeof doc.fileSize === 'number'
                                        ? ` · ${Math.max(1, Math.round(doc.fileSize / 1024))} KB`
                                        : ''}
                                      {doc.url && (
                                        <>
                                          {' · '}
                                          <a
                                            href={doc.url}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="text-[#5944DF] font-medium underline"
                                          >
                                            View
                                          </a>
                                        </>
                                      )}
                                    </div>
                                  </div>
                                </div>
                                {!readOnly && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDocumentsList(
                                        activeDocuments.filter((d) => d.id !== doc.id)
                                      )
                                    }
                                    className="p-1 text-slate-400 hover:text-red-600 shrink-0"
                                    aria-label={`Remove ${doc.documentName}`}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        {!readOnly && (
                          <div className="space-y-2.5 pt-1">
                            {docUploadError && (
                              <p className="text-xs text-red-700">{docUploadError}</p>
                            )}
                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                              <div className="sm:col-span-5">
                                <label className="block text-xs font-medium text-slate-700 mb-1">
                                  Choose File:
                                </label>
                                <input
                                  ref={fileInputRef}
                                  type="file"
                                  accept=".pdf,image/png,image/jpeg,image/webp"
                                  disabled={uploadingDoc}
                                  onChange={(e) => {
                                    const f = e.target.files?.[0] || null;
                                    void handleFilePicked(f);
                                  }}
                                  className="block w-full text-xs text-slate-700 bg-white border border-slate-300 rounded-md file:mr-2.5 file:py-1.5 file:px-2.5 file:border-0 file:border-r file:border-slate-300 file:bg-slate-100 file:text-xs file:font-medium file:text-slate-800 hover:file:bg-slate-200 cursor-pointer"
                                />
                              </div>
                              <div className="sm:col-span-5">
                                <label className="block text-xs font-medium text-slate-700 mb-1">
                                  Document Name:
                                </label>
                                <input
                                  type="text"
                                  value={docNameInput}
                                  onChange={(e) => setDocNameInput(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      void addDocumentItem();
                                    }
                                  }}
                                  placeholder="e.g. Passport, Visa letter"
                                  className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]"
                                />
                              </div>
                              <div className="sm:col-span-2">
                                <button
                                  type="button"
                                  disabled={uploadingDoc}
                                  onClick={() => void addDocumentItem()}
                                  className="w-full inline-flex items-center justify-center gap-1 px-3 h-9 text-xs font-semibold text-slate-800 bg-slate-100 border border-slate-300 rounded-md hover:bg-slate-200 disabled:opacity-60 whitespace-nowrap"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  <span>{uploadingDoc ? 'Uploading…' : 'Add Document'}</span>
                                </button>
                              </div>
                            </div>
                            <div>
                              <input
                                type="url"
                                value={docUrlInput}
                                onChange={(e) => setDocUrlInput(e.target.value)}
                                placeholder="Optional external Document URL (e.g. https://... if not uploading a file)"
                                className="w-full h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                }

                if (field.type === 'checklist') {
                  const completed = checklist.filter((c) => c.completed).length;
                  return (
                    <div key={field.key} className="md:col-span-2 space-y-3">
                      <div className="flex items-center justify-between">
                        <label className="block text-sm font-medium text-slate-800">
                          {field.label}
                        </label>
                        <span className="text-xs font-mono text-slate-500 tabular-nums">
                          {completed} / {checklist.length} completed
                        </span>
                      </div>

                      <div className="border border-slate-200 rounded-md divide-y divide-slate-100 bg-white">
                        {checklist.length === 0 ? (
                          <p className="p-4 text-xs text-slate-500">No checklist items yet.</p>
                        ) : (
                          checklist.map((item) => (
                            <div
                              key={item.id}
                              className="px-4 py-2.5 flex items-center justify-between gap-3"
                            >
                              <label className="flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer flex-1">
                                <input
                                  type="checkbox"
                                  disabled={readOnly}
                                  checked={item.completed}
                                  onChange={(e) =>
                                    onChangeChecklist(
                                      checklist.map((c) =>
                                        c.id === item.id
                                          ? { ...c, completed: e.target.checked }
                                          : c
                                      )
                                    )
                                  }
                                  className="rounded border-slate-300 text-[#1E3A5F] focus:ring-[#1E3A5F]"
                                />
                                <span
                                  className={
                                    item.completed ? 'line-through text-slate-500' : 'text-slate-800'
                                  }
                                >
                                  {item.label}
                                </span>
                              </label>
                              {!readOnly && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onChangeChecklist(checklist.filter((c) => c.id !== item.id))
                                  }
                                  className="p-1 text-slate-400 hover:text-red-600"
                                  aria-label={`Remove ${item.label}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          ))
                        )}
                      </div>

                      {!readOnly && (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={newItemText}
                            onChange={(e) => setNewItemText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                addChecklistItem();
                              }
                            }}
                            placeholder="Add custom office checklist item…"
                            className="flex-1 h-9 px-3 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]"
                          />
                          <button
                            type="button"
                            onClick={addChecklistItem}
                            className="inline-flex items-center gap-1 px-3 h-9 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Add Item</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                }

                const isFullWidth =
                  formVersion.layout !== 'single_column' &&
                  (field.type === 'textarea' || field.colSpan === 2);
                return (
                  <div key={field.key} className={isFullWidth ? 'md:col-span-2' : ''}>
                    <label
                      htmlFor={`field-${field.key}`}
                      className="block text-sm font-medium text-[#191827] mb-1.5"
                    >
                      {field.label}
                      {field.required && <span className="text-red-600 ml-0.5">*</span>}
                    </label>

                    {field.type === 'select' ? (
                      <select
                        id={`field-${field.key}`}
                        disabled={readOnly}
                        value={typeof rawVal === 'string' ? rawVal : ''}
                        onChange={(e) => onChangeField(field.key, e.target.value)}
                        className={`w-full h-10 px-3 text-sm bg-white border rounded-[10px] text-[#191827] ${
                          err ? 'border-red-400' : 'border-[#E7E4EE]'
                        }`}
                      >
                        <option value="">Select an option…</option>
                        {(field.options || []).map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    ) : field.type === 'textarea' ? (
                      <textarea
                        id={`field-${field.key}`}
                        disabled={readOnly}
                        rows={3}
                        value={typeof rawVal === 'string' ? rawVal : ''}
                        onChange={(e) => onChangeField(field.key, e.target.value)}
                        placeholder={field.placeholder || ''}
                        className={`w-full p-3 text-sm bg-white border rounded-[10px] text-[#191827] ${
                          err ? 'border-red-400' : 'border-[#E7E4EE]'
                        }`}
                      />
                    ) : field.type === 'checkbox' ? (
                      <label className="inline-flex items-center gap-2 text-sm text-[#191827] pt-1 cursor-pointer">
                        <input
                          id={`field-${field.key}`}
                          type="checkbox"
                          disabled={readOnly}
                          checked={Boolean(rawVal)}
                          onChange={(e) => onChangeField(field.key, e.target.checked)}
                          className="rounded border-[#E7E4EE] text-[#5944DF]"
                        />
                        <span>Confirmed</span>
                      </label>
                    ) : (
                      <input
                        id={`field-${field.key}`}
                        type={field.type === 'date' ? 'date' : 'text'}
                        disabled={readOnly}
                        value={typeof rawVal === 'string' ? rawVal : ''}
                        onChange={(e) => onChangeField(field.key, e.target.value)}
                        placeholder={field.placeholder || ''}
                        className={`w-full h-10 px-3 text-sm bg-white border rounded-[10px] text-[#191827] ${
                          err ? 'border-red-400' : 'border-[#E7E4EE]'
                        }`}
                      />
                    )}

                    {field.helpText && !err && (
                      <p className="mt-1 text-xs text-slate-500">{field.helpText}</p>
                    )}
                    {err && <p className="mt-1 text-xs text-red-700">{err}</p>}
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
