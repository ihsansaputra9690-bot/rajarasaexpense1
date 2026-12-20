import { useCallback, useEffect, useMemo, useState } from 'react';
import type React from 'react';

export interface ResizableColumnDef {
  id: string;
  defaultWidth: number;
  minWidth?: number;
  maxWidth?: number;
}

const TABLE_WIDTHS_STORAGE_KEY = 'raja_rasa_table_col_widths_v1';

function readAllStoredTableWidths(): Record<string, Record<string, number>> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(TABLE_WIDTHS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, Record<string, number>>) : {};
  } catch {
    return {};
  }
}

function writeStoredTableWidths(tableId: string, widths: Record<string, number>): void {
  if (typeof window === 'undefined') return;
  try {
    const all = readAllStoredTableWidths();
    all[tableId] = widths;
    window.localStorage.setItem(TABLE_WIDTHS_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Ignore quota/storage errors
  }
}

function clampWidth(val: number, col?: ResizableColumnDef): number {
  const minW = col?.minWidth ?? 64;
  const maxW = col?.maxWidth ?? 640;
  return Math.round(Math.min(maxW, Math.max(minW, val)));
}

export function useResizableTableColumns(tableId: string, columns: ResizableColumnDef[]) {
  const defMap = useMemo(() => {
    const m = new Map<string, ResizableColumnDef>();
    columns.forEach((c) => m.set(c.id, c));
    return m;
  }, [columns]);

  const buildDefaults = useCallback((): Record<string, number> => {
    const next: Record<string, number> = {};
    columns.forEach((c) => {
      next[c.id] = c.defaultWidth;
    });
    return next;
  }, [columns]);

  const [widths, setWidths] = useState<Record<string, number>>(() => {
    const stored = readAllStoredTableWidths()[tableId] || {};
    const init: Record<string, number> = {};
    columns.forEach((c) => {
      const saved = Number(stored[c.id]);
      init[c.id] = Number.isFinite(saved) && saved > 0 ? clampWidth(saved, c) : c.defaultWidth;
    });
    return init;
  });

  // Sync if columns list changes (e.g. conditional checkbox column appears)
  useEffect(() => {
    setWidths((prev) => {
      const stored = readAllStoredTableWidths()[tableId] || {};
      const next: Record<string, number> = {};
      let changed = false;
      columns.forEach((c) => {
        if (typeof prev[c.id] === 'number' && Number.isFinite(prev[c.id])) {
          next[c.id] = clampWidth(prev[c.id], c);
        } else {
          const saved = Number(stored[c.id]);
          next[c.id] = Number.isFinite(saved) && saved > 0 ? clampWidth(saved, c) : c.defaultWidth;
          changed = true;
        }
      });
      if (!changed && Object.keys(prev).length === columns.length) return prev;
      return next;
    });
  }, [tableId, columns]);

  const resetColumnWidth = useCallback(
    (colId: string) => {
      const def = defMap.get(colId);
      if (!def) return;
      setWidths((prev) => {
        const next = { ...prev, [colId]: def.defaultWidth };
        writeStoredTableWidths(tableId, next);
        return next;
      });
    },
    [defMap, tableId]
  );

  const resetAllColumnWidths = useCallback(() => {
    const next = buildDefaults();
    setWidths(next);
    writeStoredTableWidths(tableId, next);
  }, [buildDefaults, tableId]);

  const startResize = useCallback(
    (colId: string, edge: 'left' | 'right', event: React.MouseEvent<HTMLElement>) => {
      event.preventDefault();
      event.stopPropagation();

      const colIndex = columns.findIndex((c) => c.id === colId);
      if (colIndex === -1) return;

      // Left divider of col[i > 0] adjusts col[i - 1] cleanly like spreadsheet dividers;
      // Left divider of col[0] adjusts col[0] inversely so both left & right borders always work.
      const targetCol = edge === 'left' && colIndex > 0 ? columns[colIndex - 1] : columns[colIndex];
      const invertDelta = edge === 'left' && colIndex === 0;
      const startX = event.clientX;
      const startWidth = widths[targetCol.id] ?? targetCol.defaultWidth;
      let latestWidth = startWidth;

      const prevUserSelect = document.body.style.userSelect;
      const prevCursor = document.body.style.cursor;
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'col-resize';

      const onMouseMove = (moveEvt: MouseEvent) => {
        const rawDelta = moveEvt.clientX - startX;
        const delta = invertDelta ? -rawDelta : rawDelta;
        latestWidth = clampWidth(startWidth + delta, targetCol);
        setWidths((prev) => {
          if (prev[targetCol.id] === latestWidth) return prev;
          return { ...prev, [targetCol.id]: latestWidth };
        });
      };

      const onMouseUp = () => {
        document.body.style.userSelect = prevUserSelect;
        document.body.style.cursor = prevCursor;
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
        setWidths((prev) => {
          const next = { ...prev, [targetCol.id]: latestWidth };
          writeStoredTableWidths(tableId, next);
          return next;
        });
      };

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    },
    [columns, tableId, widths]
  );

  const handleEdgeDoubleClick = useCallback(
    (colId: string, edge: 'left' | 'right', event: React.MouseEvent<HTMLElement>) => {
      event.preventDefault();
      event.stopPropagation();
      const colIndex = columns.findIndex((c) => c.id === colId);
      if (colIndex === -1) return;
      const targetCol = edge === 'left' && colIndex > 0 ? columns[colIndex - 1] : columns[colIndex];
      resetColumnWidth(targetCol.id);
    },
    [columns, resetColumnWidth]
  );

  const totalWidth = useMemo(
    () => columns.reduce((sum, c) => sum + (widths[c.id] ?? c.defaultWidth), 0),
    [columns, widths]
  );

  return {
    widths,
    totalWidth,
    startResize,
    handleEdgeDoubleClick,
    resetColumnWidth,
    resetAllColumnWidths
  };
}
