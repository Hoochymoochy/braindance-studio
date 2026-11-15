/** Pending media handed from Studio (or elsewhere) into the Editor. */

export type PendingEditorImport = {
  /** Same-origin or blob URL the editor can play */
  url: string;
  name: string;
  /** If true, editor should revokeObjectURL when clearing this asset */
  revokeOnClear?: boolean;
};

const queue: PendingEditorImport[] = [];

export function queueEditorImports(items: PendingEditorImport[]): void {
  queue.push(...items);
}

export function takeEditorImports(): PendingEditorImport[] {
  if (queue.length === 0) return [];
  return queue.splice(0, queue.length);
}

export function clipInlineUrl(clipId: string): string {
  return `/api/clips/${encodeURIComponent(clipId)}/download?inline=1`;
}
