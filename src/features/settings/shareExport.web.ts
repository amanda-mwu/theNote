/** Development preview only: an ordinary download. */
export function removeExportFile() {}

export async function shareExport(data: unknown): Promise<void> {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'the-note-export.json';
  link.click();
  URL.revokeObjectURL(url);
}
