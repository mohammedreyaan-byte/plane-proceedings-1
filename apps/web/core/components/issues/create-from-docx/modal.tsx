/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useRef, useState } from "react";
import { FileText, Trash2, Upload } from "lucide-react";
import { ISSUE_PRIORITIES } from "@plane/constants";
import { Button } from "@plane/propel/button";
import { TOAST_TYPE, setToast } from "@plane/propel/toast";
import type { TIssue } from "@plane/types";
import { EModalPosition, EModalWidth, ModalCore } from "@plane/ui";
import type { TDocxIssueDraft, TDocxIssueDraftsResponse } from "@/services/ai.service";
import { AIService } from "@/services/ai.service";
import { IssueService } from "@/services/issue/issue.service";
import { createDraftsSequentially, getPendingDrafts, toDescriptionHtml, toDraftItem, validateDocxFile } from "./utils";

type Props = {
  isOpen: boolean;
  onClose: () => void;
  workspaceSlug: string;
  projectId: string;
  projectName: string;
};

type DraftItem = TDocxIssueDraft & {
  id: string;
  selected: boolean;
  created: boolean;
};

const aiService = new AIService();
const issueService = new IssueService();

export function CreateIssuesFromDocxModal(props: Props) {
  const { isOpen, onClose, workspaceSlug, projectId, projectName } = props;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [drafts, setDrafts] = useState<DraftItem[]>([]);
  const [typeOptions, setTypeOptions] = useState<TDocxIssueDraftsResponse["type_options"]>([]);
  const [labelOptions, setLabelOptions] = useState<TDocxIssueDraftsResponse["label_options"]>([]);
  const [instructions, setInstructions] = useState("");
  const [documentSummary, setDocumentSummary] = useState("");
  const [ideas, setIdeas] = useState<TDocxIssueDraftsResponse["ideas"]>([]);
  const [error, setError] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [createSummary, setCreateSummary] = useState("");

  const resetAndClose = () => {
    if (isGenerating || isCreating) return;
    setFile(null);
    setDrafts([]);
    setInstructions("");
    setDocumentSummary("");
    setIdeas([]);
    setTypeOptions([]);
    setLabelOptions([]);
    setError("");
    setCreateSummary("");
    if (fileInputRef.current) fileInputRef.current.value = "";
    onClose();
  };

  const handleFileChange = (selectedFile?: File) => {
    setError("");
    setCreateSummary("");
    setDrafts([]);
    setDocumentSummary("");
    setIdeas([]);
    if (!selectedFile) {
      setFile(null);
      return;
    }
    const validationError = validateDocxFile(selectedFile);
    if (validationError) {
      setFile(null);
      setError(validationError);
      return;
    }
    setFile(selectedFile);
  };

  const handleGenerateDrafts = async () => {
    if (!file || !workspaceSlug || !projectId) return;
    setIsGenerating(true);
    setError("");
    setCreateSummary("");
    try {
      const response = await aiService.createIssueDraftsFromDocx(workspaceSlug, projectId, file, instructions);
      setDrafts(response.drafts.map(toDraftItem));
      setTypeOptions(response.type_options);
      setLabelOptions(response.label_options);
      setDocumentSummary(response.summary);
      setIdeas(response.ideas);
      if (response.drafts.length === 0)
        setError("No issue drafts were generated. Try a document with clearer requirements.");
    } catch (requestError: any) {
      setError(requestError?.error || "Could not generate issue drafts. Please try again.");
    } finally {
      setIsGenerating(false);
    }
  };

  const updateDraft = (draftId: string, update: Partial<DraftItem>) => {
    setDrafts((current) => current.map((draft) => (draft.id === draftId ? { ...draft, ...update } : draft)));
  };

  const handleCreateIssues = async () => {
    if (isCreating || !workspaceSlug || !projectId) return;
    const pendingDrafts = getPendingDrafts(drafts);
    if (pendingDrafts.length === 0) return;

    setIsCreating(true);
    setError("");
    const { createdCount, failedCount } = await createDraftsSequentially(
      pendingDrafts,
      async (draft) => {
        const payload: Partial<TIssue> = {
          name: draft.title.trim(),
          project_id: projectId,
          description_html: toDescriptionHtml(draft),
          priority: draft.priority,
          type_id: draft.type_id || undefined,
          label_ids: draft.labels.map((label) => label.id),
        };
        return issueService.createIssue(workspaceSlug, projectId, payload);
      },
      (draftId) => updateDraft(draftId, { created: true })
    );

    setIsCreating(false);
    const summary = `${createdCount} issue${createdCount === 1 ? "" : "s"} created${failedCount ? `; ${failedCount} failed and can be retried` : ""}.`;
    setCreateSummary(summary);
    if (failedCount) {
      setError("Some issues could not be created. Review the remaining drafts and retry.");
    } else {
      setToast({ type: TOAST_TYPE.SUCCESS, title: "Issues created", message: summary });
    }
  };

  const selectedCount = getPendingDrafts(drafts).length;
  const canGenerate = Boolean(file && !isGenerating && !isCreating);

  return (
    <ModalCore
      isOpen={isOpen}
      handleClose={resetAndClose}
      position={EModalPosition.CENTER}
      width={EModalWidth.XXL}
      className="max-h-[90vh] overflow-hidden"
    >
      <div className="flex max-h-[90vh] flex-col">
        <div className="flex items-start gap-3 border-b border-subtle px-5 py-4">
          <div className="mt-0.5 grid size-9 flex-shrink-0 place-items-center rounded-md bg-accent-subtle text-accent-primary">
            <FileText className="size-4" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-18 font-semibold text-primary">Create issues from DOCX</h2>
            <p className="mt-1 text-13 text-secondary">
              Generate issue drafts for {projectName} and review them before creation.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close"
            disabled={isGenerating || isCreating}
            onClick={resetAndClose}
            className="rounded-sm px-2 py-1 text-18 text-tertiary hover:bg-layer-1 disabled:opacity-50"
          >
            ×
          </button>
        </div>

        <div className="vertical-scrollbar flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div className="rounded-md border border-accent-subtle bg-accent-subtle px-4 py-3 text-13 text-secondary">
            Choose a .docx file up to 5 MB. AI will summarize it, suggest ideas, and prepare editable issue drafts.
            Nothing is created until you review the drafts and click Create issues.
          </div>

          <div className="grid grid-cols-1 items-center gap-3 rounded-md border border-subtle p-4 md:grid-cols-[auto_minmax(0,1fr)] xl:grid-cols-[auto_minmax(0,1fr)_18rem_auto]">
            <input
              ref={fileInputRef}
              type="file"
              accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              className="sr-only"
              aria-label="Choose a Word document"
              onChange={(event) => handleFileChange(event.target.files?.[0])}
            />
            <Button
              variant="secondary"
              size="lg"
              onClick={() => fileInputRef.current?.click()}
              disabled={isGenerating || isCreating}
            >
              <span className="flex items-center gap-2">
                <Upload className="size-4" />
                Choose DOCX
              </span>
            </Button>
            <div className="min-w-0 text-13 text-secondary" title={file?.name}>
              <span className="block truncate">{file?.name ?? "No document selected"}</span>
            </div>
            <div className="min-w-0">
              <label className="sr-only" htmlFor="docx-ai-focus">
                What should AI focus on?
              </label>
              <input
                id="docx-ai-focus"
                value={instructions}
                maxLength={1000}
                disabled={isGenerating || isCreating}
                onChange={(event) => setInstructions(event.target.value)}
                placeholder="Optional focus: risks, improvements, quick wins…"
                className="focus:border-accent-primary w-full rounded-md border border-subtle bg-surface-1 px-3 py-2 text-13 text-primary outline-none disabled:opacity-60"
              />
            </div>
            <Button
              variant="primary"
              size="lg"
              onClick={handleGenerateDrafts}
              disabled={!canGenerate}
              loading={isGenerating}
            >
              {isGenerating ? "Generating ideas & drafts" : "Generate ideas & drafts"}
            </Button>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-md border border-danger-subtle bg-danger-subtle px-4 py-3 text-13 text-danger-primary"
            >
              {error}
            </div>
          )}
          {createSummary && (
            <div role="status" className="rounded-md border border-subtle bg-layer-1 px-4 py-3 text-13 text-secondary">
              {createSummary}
            </div>
          )}

          {(documentSummary || ideas.length > 0) && (
            <section
              aria-labelledby="docx-ai-insights-heading"
              className="space-y-3 rounded-md border border-accent-subtle bg-accent-subtle/30 p-4"
            >
              <div>
                <h3 id="docx-ai-insights-heading" className="text-15 font-medium text-primary">
                  AI ideas from this document
                </h3>
                {documentSummary && <p className="mt-1 text-13 text-secondary">{documentSummary}</p>}
              </div>
              {ideas.length > 0 && (
                <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
                  {ideas.map((idea) => (
                    <li
                      key={`${idea.title}-${idea.category}-${idea.source_reference}-${idea.detail}`}
                      className="rounded-md border border-subtle bg-surface-1 p-3"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-13 font-medium text-primary">{idea.title}</span>
                        <span className="rounded bg-layer-1 px-1.5 py-0.5 text-11 text-secondary capitalize">
                          {idea.category}
                        </span>
                        {idea.basis === "inferred" && (
                          <span className="text-11 text-tertiary">Inferred suggestion</span>
                        )}
                      </div>
                      <p className="mt-1 text-12 text-secondary">{idea.detail}</p>
                      {idea.source_reference && (
                        <p className="mt-2 text-11 text-tertiary">Source: {idea.source_reference}</p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {drafts.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-15 font-medium text-primary">Review issue drafts</h3>
                  <p className="text-12 text-secondary">
                    Edit suggestions, remove drafts you don’t need, then create the selected issues.
                  </p>
                </div>
                <span className="text-12 text-tertiary">
                  {drafts.filter((draft) => draft.created).length} created · {selectedCount} selected
                </span>
              </div>

              {drafts.map((draft, index) => (
                <article key={draft.id} className="space-y-3 rounded-md border border-subtle p-4">
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      aria-label={`Include issue draft ${index + 1}`}
                      checked={draft.selected || draft.created}
                      disabled={draft.created || isCreating}
                      onChange={(event) => updateDraft(draft.id, { selected: event.target.checked })}
                      className="mt-1 size-4 accent-[var(--accent-primary)]"
                    />
                    <div className="min-w-0 flex-1 space-y-3">
                      <label className="block text-12 font-medium text-secondary" htmlFor={`docx-title-${index}`}>
                        Title
                      </label>
                      <input
                        id={`docx-title-${index}`}
                        value={draft.title}
                        maxLength={180}
                        disabled={draft.created || isCreating}
                        onChange={(event) => updateDraft(draft.id, { title: event.target.value })}
                        className="focus:border-accent-primary w-full rounded-md border border-subtle bg-surface-1 px-3 py-2 text-13 text-primary outline-none disabled:opacity-60"
                      />
                      <label className="block text-12 font-medium text-secondary" htmlFor={`docx-description-${index}`}>
                        Description
                      </label>
                      <textarea
                        id={`docx-description-${index}`}
                        value={draft.description}
                        rows={4}
                        disabled={draft.created || isCreating}
                        onChange={(event) => updateDraft(draft.id, { description: event.target.value })}
                        className="focus:border-accent-primary w-full resize-y rounded-md border border-subtle bg-surface-1 px-3 py-2 text-13 text-primary outline-none disabled:opacity-60"
                      />
                      <label className="block text-12 font-medium text-secondary" htmlFor={`docx-criteria-${index}`}>
                        Acceptance criteria
                      </label>
                      <textarea
                        id={`docx-criteria-${index}`}
                        value={draft.acceptance_criteria.join("\n")}
                        rows={Math.max(2, Math.min(5, draft.acceptance_criteria.length + 1))}
                        disabled={draft.created || isCreating}
                        onChange={(event) =>
                          updateDraft(draft.id, {
                            acceptance_criteria: event.target.value
                              .split("\n")
                              .map((item) => item.trim())
                              .filter(Boolean),
                          })
                        }
                        placeholder="One completion check per line"
                        className="focus:border-accent-primary w-full resize-y rounded-md border border-subtle bg-surface-1 px-3 py-2 text-13 text-primary outline-none disabled:opacity-60"
                      />
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label
                            className="mb-1 block text-12 font-medium text-secondary"
                            htmlFor={`docx-type-${index}`}
                          >
                            Issue type
                          </label>
                          <select
                            id={`docx-type-${index}`}
                            value={draft.type_id ?? ""}
                            disabled={draft.created || isCreating}
                            onChange={(event) => {
                              const selectedType = typeOptions.find((option) => option.id === event.target.value);
                              updateDraft(draft.id, {
                                type_id: selectedType?.id ?? null,
                                type_name: selectedType?.name ?? "",
                              });
                            }}
                            className="focus:border-accent-primary w-full rounded-md border border-subtle bg-surface-1 px-3 py-2 text-13 text-primary outline-none disabled:opacity-60"
                          >
                            <option value="">Use project default</option>
                            {typeOptions.map((option) => (
                              <option key={option.id} value={option.id}>
                                {option.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label
                            className="mb-1 block text-12 font-medium text-secondary"
                            htmlFor={`docx-priority-${index}`}
                          >
                            Suggested priority
                          </label>
                          <select
                            id={`docx-priority-${index}`}
                            value={draft.priority}
                            disabled={draft.created || isCreating}
                            onChange={(event) =>
                              updateDraft(draft.id, { priority: event.target.value as DraftItem["priority"] })
                            }
                            className="focus:border-accent-primary w-full rounded-md border border-subtle bg-surface-1 px-3 py-2 text-13 text-primary outline-none disabled:opacity-60"
                          >
                            {ISSUE_PRIORITIES.map((priority) => (
                              <option key={priority.key} value={priority.key}>
                                {priority.title}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                      {labelOptions.length > 0 && (
                        <fieldset>
                          <legend className="mb-1 text-12 font-medium text-secondary">Project labels</legend>
                          <div className="flex flex-wrap gap-x-4 gap-y-2">
                            {labelOptions.map((label) => (
                              <label key={label.id} className="flex items-center gap-1.5 text-12 text-secondary">
                                <input
                                  type="checkbox"
                                  checked={draft.labels.some((item) => item.id === label.id)}
                                  disabled={draft.created || isCreating}
                                  onChange={(event) => {
                                    const labels = event.target.checked
                                      ? [...draft.labels, label]
                                      : draft.labels.filter((item) => item.id !== label.id);
                                    updateDraft(draft.id, { labels });
                                  }}
                                  className="size-3.5 accent-[var(--accent-primary)]"
                                />
                                {label.name}
                              </label>
                            ))}
                          </div>
                        </fieldset>
                      )}
                      {draft.source_reference && (
                        <p className="text-12 text-tertiary">Source: {draft.source_reference}</p>
                      )}
                      {draft.created && (
                        <p role="status" className="text-12 font-medium text-success-primary">
                          Created
                        </p>
                      )}
                    </div>
                    {!draft.created && (
                      <button
                        type="button"
                        aria-label={`Remove issue draft ${index + 1}`}
                        disabled={isCreating}
                        onClick={() => setDrafts((current) => current.filter((item) => item.id !== draft.id))}
                        className="rounded-sm p-1 text-tertiary hover:bg-layer-1 hover:text-danger-primary disabled:opacity-50"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-subtle px-5 py-4 sm:flex-row sm:justify-end">
          <Button variant="secondary" size="lg" onClick={resetAndClose} disabled={isGenerating || isCreating}>
            Close
          </Button>
          {drafts.length > 0 && (
            <Button
              variant="primary"
              size="lg"
              onClick={handleCreateIssues}
              disabled={selectedCount === 0 || isCreating || isGenerating}
              loading={isCreating}
            >
              {isCreating ? "Creating issues" : `Create ${selectedCount} issue${selectedCount === 1 ? "" : "s"}`}
            </Button>
          )}
        </div>
      </div>
    </ModalCore>
  );
}
