// Makes the printable rulebook from the current rules and cards, in its LaTeX layout, and saves it (DEC-116).
import { useState } from "react";
import { errorText, fetchFile } from "../api.ts";
import { saveFile } from "./Download.tsx";

export function RulebookPdf() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ readonly bad: boolean; readonly text: string } | null>(null);
  const make = async (): Promise<void> => {
    setBusy(true);
    setMessage({ bad: false, text: "Making the PDF. This can take a minute." });
    try {
      await saveFile(await fetchFile("/api/rulebook.pdf", "POST"));
      setMessage({ bad: false, text: "The PDF is ready. Look in your downloads." });
    } catch (e) {
      setMessage({ bad: true, text: errorText(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button type="button" disabled={busy} onClick={() => void make()}>{busy ? "Making the PDF…" : "Rulebook PDF to print"}</button>
      {message !== null && <p className={message.bad ? "bad" : undefined} role={message.bad ? "alert" : "status"}>{message.text}</p>}
    </>
  );
}
