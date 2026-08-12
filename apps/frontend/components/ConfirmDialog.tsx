"use client";

import { WarningIcon } from "./icons";

export function ConfirmDialog({
  open,
  title,
  onCancel,
  onConfirm,
  confirmLabel = "Yes, Delete",
  pending = false,
}: {
  open: boolean;
  title: string;
  onCancel: () => void;
  onConfirm: () => void;
  confirmLabel?: string;
  pending?: boolean;
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
      onClick={onCancel}
    >
      <div
        className="card flex w-full max-w-[422px] flex-col items-center gap-6 p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-col items-center gap-6 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-danger text-white">
            <WarningIcon size={28} />
          </span>
          <p className="text-xl font-bold">{title}</p>
        </div>
        <div className="flex w-full gap-4">
          <button
            type="button"
            className="btn btn--danger-outline flex-1"
            onClick={onCancel}
            disabled={pending}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn--danger flex-1"
            onClick={onConfirm}
            disabled={pending}
          >
            {pending ? "Deleting…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
