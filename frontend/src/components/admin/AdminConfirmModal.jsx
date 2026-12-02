import { useState, useEffect } from 'react';
import { X, AlertTriangle, RotateCw } from 'lucide-react';

function ConfirmDialogBody({
  title,
  description,
  confirmLabel,
  tone,
  reasonLabel,
  reasonPlaceholder,
  defaultReason,
  loading,
  error,
  onClose,
  onConfirm,
}) {
  const [reason, setReason] = useState(defaultReason);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !loading) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [loading, onClose]);

  const confirmBtnClass =
    {
      danger: 'bg-[#D94E5A] hover:bg-[#C53B47] text-white',
      emerald: 'bg-[#1E8E5A] hover:bg-[#177449] text-white',
      gold: 'bg-[#E87935] hover:bg-[#D86A27] text-white',
    }[tone] || 'bg-[#E87935] hover:bg-[#D86A27] text-white';

  const handleSubmit = (e) => {
    e.preventDefault();
    onConfirm(reason.trim());
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-confirm-title"
    >
      <div
        className="fixed inset-0 bg-[#263238]/30 backdrop-blur-sm"
        onClick={() => !loading && onClose()}
      />
      <div className="relative z-10 w-full max-w-md glass-elevated rounded-2xl p-6 animate-scale-in space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#FFF4EA] border border-[#F2A65A]/40 flex items-center justify-center text-[#E87935] shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <h3 id="admin-confirm-title" className="text-sm font-bold text-[#263238]">
              {title}
            </h3>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#7B8490] hover:text-[#263238] hover:bg-[#F7F5F1] transition cursor-pointer"
            aria-label="Close confirmation dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-[#5C6672] leading-relaxed">{description}</p>

        {error && (
          <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#D94E5A] text-xs font-medium">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="admin-confirm-reason"
              className="block text-[11px] font-semibold text-[#5C6672] mb-1.5"
            >
              {reasonLabel}
            </label>
            <input
              id="admin-confirm-reason"
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={reasonPlaceholder}
              disabled={loading}
              maxLength={200}
              className="w-full px-3.5 py-2.5 rounded-xl glass-input text-xs text-[#263238] placeholder-[#7B8490]"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              disabled={loading}
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-[#5C6672] bg-[#F7F5F1] hover:text-[#263238] border border-[#263238]/10 transition cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer disabled:opacity-50 ${confirmBtnClass}`}
            >
              {loading && <RotateCw className="w-3.5 h-3.5 animate-spin" />}
              <span>{confirmLabel}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function AdminConfirmModal({
  isOpen,
  title,
  description,
  confirmLabel = 'Confirm',
  tone = 'gold',
  reasonLabel = 'Administrative Reason (optional)',
  reasonPlaceholder = 'Enter reason for audit trail…',
  defaultReason = '',
  loading = false,
  error = '',
  onClose,
  onConfirm,
}) {
  if (!isOpen) return null;

  return (
    <ConfirmDialogBody
      key={`${title}-${defaultReason}`}
      title={title}
      description={description}
      confirmLabel={confirmLabel}
      tone={tone}
      reasonLabel={reasonLabel}
      reasonPlaceholder={reasonPlaceholder}
      defaultReason={defaultReason}
      loading={loading}
      error={error}
      onClose={onClose}
      onConfirm={onConfirm}
    />
  );
}
