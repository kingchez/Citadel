"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, CheckSquare, X } from "lucide-react";
import type { BulkStatusTable } from "@/app/api/pipeline/bulk-status/route";

export interface BulkStatusOption {
  value: string;
  label: string;
}

interface BulkStatusBarProps<TId extends string | number> {
  table: BulkStatusTable;
  visibleIds: TId[];
  selectedIds: Set<TId>;
  onToggleAll: () => void;
  onClear: () => void;
  statusOptions: BulkStatusOption[];
  onUpdated: () => void | Promise<void>;
  itemLabel?: string;
}

export function BulkStatusBar<TId extends string | number>({
  table,
  visibleIds,
  selectedIds,
  onToggleAll,
  onClear,
  statusOptions,
  onUpdated,
  itemLabel = "row",
}: BulkStatusBarProps<TId>) {
  const [targetStatus, setTargetStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selectAllRef = useRef<HTMLInputElement>(null);

  const selectedVisibleCount = visibleIds.filter((id) => selectedIds.has(id)).length;
  const allVisibleSelected = visibleIds.length > 0 && selectedVisibleCount === visibleIds.length;
  const someVisibleSelected = selectedVisibleCount > 0 && selectedVisibleCount < visibleIds.length;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  const handleApply = async () => {
    if (!targetStatus || selectedIds.size === 0 || saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/pipeline/bulk-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          table,
          ids: Array.from(selectedIds),
          status: targetStatus,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Failed to update status.");
        return;
      }
      setTargetStatus("");
      onClear();
      await onUpdated();
    } catch {
      setError("Network error while updating status.");
    } finally {
      setSaving(false);
    }
  };

  if (visibleIds.length === 0 && selectedIds.size === 0) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
      <div className="flex items-center gap-3">
        <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text-muted)] cursor-pointer select-none">
          <input
            ref={selectAllRef}
            type="checkbox"
            checked={allVisibleSelected}
            onChange={onToggleAll}
            disabled={visibleIds.length === 0 || saving}
            className="h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--color-purple)] cursor-pointer"
          />
          <span>Select all ({visibleIds.length})</span>
        </label>

        {selectedIds.size > 0 && (
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--color-purple)]/15 text-[var(--color-purple)]">
              <CheckSquare className="w-3 h-3" />
              {selectedIds.size} {itemLabel}
              {selectedIds.size === 1 ? "" : "s"} selected
            </span>
            <button
              type="button"
              onClick={onClear}
              disabled={saving}
              className="inline-flex items-center gap-1 text-xs text-[var(--text-faint)] hover:text-[var(--text)] disabled:opacity-50"
            >
              <X className="w-3.5 h-3.5" />
              Clear
            </button>
          </div>
        )}
      </div>

      {selectedIds.size > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={targetStatus}
            onChange={(e) => setTargetStatus(e.target.value)}
            disabled={saving}
            aria-label="Target status"
            className="bg-[var(--surface-raised)] border border-[var(--border)] rounded-lg text-xs text-[var(--text)] py-1.5 px-2.5 focus:outline-none focus:border-[var(--color-purple)]"
          >
            <option value="">Update status to…</option>
            {statusOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleApply}
            disabled={!targetStatus || saving}
            className="btn-primary text-xs py-1.5 px-3 inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Update ({selectedIds.size})
          </button>

          {error && <span className="text-xs text-[var(--color-red)]">{error}</span>}
        </div>
      )}
    </div>
  );
}
