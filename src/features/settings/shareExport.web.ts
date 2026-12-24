/** Development preview only: an ordinary download. */
export function removeSharedFiles() {}

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export const shareExport = async (data: unknown): Promise<void> =>
  download('the-note-export.json', JSON.stringify(data, null, 2), 'application/json');

export const shareRecoveryCode = async (text: string): Promise<void> => download('the-note-recovery-code.txt', text, 'text/plain');
