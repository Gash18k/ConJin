import React, { useState } from 'react';
import { Ban, ShieldAlert, X } from 'lucide-react';

const REPORT_REASONS = [
  'Harassment or disrespectful conduct',
  'Unsolicited commercial promotion',
  'Misleading identity or age concern',
  'Inappropriate or unsafe content',
  'Spam or automated messaging',
];

interface ReportModalProps {
  targetName: string;
  onClose: () => void;
  onSubmit: (reason: string, details: string) => Promise<void>;
}

export const ReportModal: React.FC<ReportModalProps> = ({ targetName, onClose, onSubmit }) => {
  const [reason, setReason] = useState(REPORT_REASONS[0]);
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await onSubmit(reason, details);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-3xl border border-[var(--c-border-strong)] bg-[var(--c-surface)] p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="h-5 w-5 text-amber-500" aria-hidden="true" />
            <h3 id="report-modal-title" className="font-display text-lg font-semibold text-[var(--c-text)]">
              Report {targetName}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report dialog"
            className="rounded-lg p-1.5 text-[var(--c-text-muted)] hover:bg-[var(--c-surface-hover)] hover:text-[var(--c-text)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-2 text-sm text-[var(--c-text-2)]">
          Reports are reviewed by moderation staff. Your identity stays confidential.
        </p>

        <div className="mt-5 space-y-4">
          <div>
            <label htmlFor="report-reason" className="block text-xs font-medium text-[var(--c-text-2)]">
              Reason
            </label>
            <select
              id="report-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[var(--c-border-strong)] bg-[var(--c-input)] px-3.5 py-2.5 text-sm text-[var(--c-text)] focus:border-violet-500 focus:outline-none"
            >
              {REPORT_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="report-details" className="block text-xs font-medium text-[var(--c-text-2)]">
              Additional context (optional)
            </label>
            <textarea
              id="report-details"
              rows={3}
              maxLength={800}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Describe what happened..."
              className="mt-1.5 w-full rounded-xl border border-[var(--c-border-strong)] bg-[var(--c-input)] px-3.5 py-2.5 text-sm text-[var(--c-text)] placeholder:text-[var(--c-text-muted)] focus:border-violet-500 focus:outline-none"
            />
          </div>

          {error && <p className="text-xs text-rose-500">{error}</p>}
        </div>

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[var(--c-border-strong)] px-4 py-2 text-sm font-medium text-[var(--c-text-2)] hover:bg-[var(--c-surface-hover)] transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-xl bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-500 disabled:opacity-50 transition-colors cursor-pointer"
          >
            {submitting ? 'Submitting...' : 'Submit Report'}
          </button>
        </div>
      </form>
    </div>
  );
};

interface BlockModalProps {
  targetName: string;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

export const BlockConfirmModal: React.FC<BlockModalProps> = ({ targetName, onClose, onConfirm }) => {
  const [submitting, setSubmitting] = useState(false);

  const handleConfirm = async () => {
    setSubmitting(true);
    try {
      await onConfirm();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="block-modal-title"
    >
      <div className="w-full max-w-md rounded-3xl border border-[var(--c-border-strong)] bg-[var(--c-surface)] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Ban className="h-5 w-5 text-rose-500" aria-hidden="true" />
            <h3 id="block-modal-title" className="font-display text-lg font-semibold text-[var(--c-text)]">
              Block {targetName}?
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close block confirmation"
            className="rounded-lg p-1.5 text-[var(--c-text-muted)] hover:bg-[var(--c-surface-hover)] hover:text-[var(--c-text)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-[var(--c-text-2)]">
          Blocking {targetName} removes any active connection, cancels pending requests, and hides both profiles from each other.
        </p>

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[var(--c-border-strong)] px-4 py-2 text-sm font-medium text-[var(--c-text-2)] hover:bg-[var(--c-surface-hover)] transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={submitting}
            className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-500 disabled:opacity-50 transition-colors cursor-pointer"
          >
            {submitting ? 'Blocking...' : 'Confirm Block'}
          </button>
        </div>
      </div>
    </div>
  );
};
