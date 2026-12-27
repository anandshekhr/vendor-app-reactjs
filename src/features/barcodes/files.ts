/** Save a file the server made (labels, CSV) under its own name. */
export function saveFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Sends a label PDF to the browser's print dialog through a hidden frame, so the printer gets the same file as the
 * preview and the download (no browser scaling: "Actual size" is the default for PDFs). Falls back to opening the
 * PDF in a new tab where frames can't print (some phone browsers).
 */
export function printPdf(blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const frame = document.createElement('iframe');
  frame.style.position = 'fixed';
  frame.style.right = '0';
  frame.style.bottom = '0';
  frame.style.width = '0';
  frame.style.height = '0';
  frame.style.border = '0';
  frame.src = url;
  const cleanup = () => {
    frame.remove();
    URL.revokeObjectURL(url);
  };
  frame.onload = () => {
    try {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
      setTimeout(cleanup, 60_000);
    } catch {
      cleanup();
      window.open(URL.createObjectURL(blob), '_blank', 'noopener');
    }
  };
  document.body.appendChild(frame);
}
