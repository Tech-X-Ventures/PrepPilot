// Uploaded-notes helper: sends a file the user picked to the
// `extractFileText` action, which pulls the plain text out of a PDF
// (unpdf), a Word .docx (mammoth), or a .txt/.md file. The file bytes are
// used only for that one extraction and are never stored — the returned
// text drops into the same text boxes paste uses, so topics, questions,
// formulas, sources and study guides all work from an uploaded file
// exactly like from pasted text.
//
// Extraction runs in the action, not the page, because the stock pdf.js
// worker and mammoth's browser bundle contain Function()-built code the
// artifact renderer refuses, and real Web Workers don't run there either.

import { fileToBase64 } from "@hatch/space-sdk/client";
import { api } from "./api";

export const NOTES_FILE_ACCEPT = ".pdf,.docx,.txt,.md,.markdown";

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export async function extractTextFromNotesFile(
  file: File,
): Promise<{ text: string; truncated: boolean }> {
  if (file.size > MAX_FILE_BYTES) {
    throw new Error("That file is too big — pick one under 10 MB.");
  }
  if (!/\.(pdf|docx|txt|md|markdown)$/i.test(file.name)) {
    throw new Error(
      "That file type isn't supported — upload a PDF, a Word .docx, a .txt or a .md file.",
    );
  }
  const { dataBase64 } = await fileToBase64(file);
  return api.extractFileText({ fileName: file.name, dataBase64 });
}
