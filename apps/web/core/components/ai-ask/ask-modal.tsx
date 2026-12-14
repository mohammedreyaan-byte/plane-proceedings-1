/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { Link } from "react-router";
import { AlertCircle, Sparkles, X } from "lucide-react";
// plane imports
import { Button } from "@plane/propel/button";
import { TOAST_TYPE, setToast } from "@plane/propel/toast";
import { EModalPosition, EModalWidth, ModalCore } from "@plane/ui";
// services
import { AIService } from "@/services/ai.service";
import type { TAskIssuesResponse } from "@/services/ai.service";

const aiService = new AIService();

type Props = {
  isOpen: boolean;
  onClose: () => void;
  workspaceSlug: string;
};

export function AskGmcJiraModal(props: Props) {
  const { isOpen, onClose, workspaceSlug } = props;
  const [question, setQuestion] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<TAskIssuesResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState("");

  const trimmedQuestion = question.trim();
  const canAsk = trimmedQuestion.length > 0 && trimmedQuestion.length <= 500 && !isLoading;

  const handleClose = () => {
    onClose();
    setQuestion("");
    setResult(null);
    setErrorMessage("");
    setIsLoading(false);
  };

  const handleAsk = async () => {
    if (!canAsk) return;
    setIsLoading(true);
    setErrorMessage("");
    try {
      const res = await aiService.askIssues(workspaceSlug, trimmedQuestion);
      setResult(res);
    } catch (err: any) {
      const message = err?.error || "Some error occurred. Please try again.";
      setErrorMessage(message);
      setToast({ type: TOAST_TYPE.ERROR, title: "Error!", message });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <ModalCore isOpen={isOpen} handleClose={handleClose} position={EModalPosition.TOP} width={EModalWidth.XXXXL}>
      <div className="space-y-4 p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-16 font-medium text-primary">
              <Sparkles className="size-5 text-accent-primary" />
              Ask GMC Jira
            </div>
            <p className="mt-1 text-13 text-tertiary">
              Ask in plain words. The answer comes from work items you can see. It changes nothing.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-md p-1 text-tertiary hover:bg-layer-1-hover hover:text-primary"
            aria-label="Close"
          >
            <X className="size-4" />
          </button>
        </div>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            handleAsk();
          }}
          className="space-y-2"
        >
          <label htmlFor="ai-ask-question" className="text-13 font-medium text-primary">
            Your question
          </label>
          <textarea
            id="ai-ask-question"
            name="question"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            rows={3}
            maxLength={500}
            placeholder="Example: What is the status of the login bug?"
            className="w-full rounded-md border border-subtle bg-layer-1 px-3 py-2 text-14 text-primary placeholder:text-tertiary focus:border-accent-primary focus:outline-none"
            autoFocus
          />
          <div className="flex items-center justify-between gap-2 text-12 text-tertiary">
            <span>{question.length}/500</span>
            <span>Only work items. No changes are made.</span>
          </div>
        </form>

        {errorMessage && (
          <div className="flex items-start gap-2 rounded-md bg-danger-subtle px-3 py-2 text-13 text-danger-secondary">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <p>{errorMessage}</p>
          </div>
        )}

        {result && (
          <div className="space-y-3 rounded-md border border-subtle bg-layer-1 p-3">
            <div className="whitespace-pre-wrap text-14 text-primary">{result.answer}</div>
            {result.sources.length > 0 && (
              <div className="space-y-1 border-t border-subtle pt-3">
                <div className="text-12 font-medium tracking-wide text-tertiary uppercase">Sources</div>
                {result.sources.map((source) => (
                  <Link
                    key={source.id}
                    to={source.url}
                    onClick={handleClose}
                    className="flex items-center gap-2 rounded-md px-1 py-1 text-13 text-secondary hover:bg-layer-1-hover hover:text-primary"
                  >
                    <span className="shrink-0 font-medium text-accent-primary">{source.identifier}</span>
                    <span className="min-w-0 truncate">{source.title}</span>
                    {source.state && <span className="shrink-0 text-tertiary">· {source.state}</span>}
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-end gap-2">
          <Button variant="secondary" onClick={handleClose}>
            Close
          </Button>
          <Button variant="primary" onClick={handleAsk} disabled={!canAsk} loading={isLoading}>
            {isLoading ? "Asking..." : "Ask"}
          </Button>
        </div>
      </div>
    </ModalCore>
  );
}
