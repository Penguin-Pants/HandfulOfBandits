// A download link that says what went wrong. A plain `<a download>` leaves a failure to the browser, which
// shows only its own short message or saves the error as a file.
import { useState, type MouseEvent } from "react";
import { errorText, fetchFile } from "../api.ts";

/** Save the body of a response under the name that the server gives. */
export async function saveFile(response: Response): Promise<void> {
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? "";
  link.click();
  setTimeout(() => { URL.revokeObjectURL(url); }, 10_000);
}

export function Download({ href, children }: { readonly href: string; readonly children: string }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await saveFile(await fetchFile(href));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  // The address stays on the link, so "Save link as" and a new tab still work.
  const onClick = (e: MouseEvent): void => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    if (!busy) void save();
  };
  return (
    <>
      <a href={href} download onClick={onClick} aria-busy={busy}>{children}</a>
      {error !== null && <p className="bad" role="alert">The file &quot;{children}&quot; was not saved. {error}</p>}
    </>
  );
}
