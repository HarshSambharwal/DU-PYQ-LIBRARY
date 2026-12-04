import { isGlobalBrowseCategory } from "./browse-categories";
import type { Paper } from "./supabase/queries";

type PaperFilenameMetadata = Pick<Paper, "title" | "category" | "sequence_number" | "year" | "source_subject_label">;

function safeFilenamePart(value: unknown): string {
  return String(value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
}

function shortCourseName(courseName: string | undefined): string {
  if (!courseName) return "DU";
  if (/life\s*sciences?/i.test(courseName)) return "LS";
  return courseName;
}

export function getGlobalPaperFilename(paper: PaperFilenameMetadata): string | null {
  const category = paper.category;
  if (!isGlobalBrowseCategory(category)) return null;

  const title = paper.title.trim();
  const sequenceSuffix = title.match(/\s+PYQ\s+([0-9]+)$/i);
  const paperName = sequenceSuffix ? title.slice(0, sequenceSuffix.index) : title;
  const safeName = paperName
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9+]+/g, "_")
    .slice(0, 180)
    .replace(/^_+|_+$/g, "");
  const sequence = paper.sequence_number;
  const paperNumber = sequence != null && Number.isSafeInteger(sequence) && sequence > 0
    ? String(sequence)
    : sequenceSuffix?.[1];

  return [category, safeName || "Paper", paperNumber, "DUPYQHUB"].filter(Boolean).join("_") + ".pdf";
}

export function getPaperDownloadFilename(
  { paper, course, semester, subject }: {
    paper: PaperFilenameMetadata;
    course?: { name: string } | null;
    semester?: { number: number } | null;
    subject?: { name: string } | null;
  },
): string {
  return getGlobalPaperFilename(paper) ?? (
    [
      shortCourseName(course?.name),
      semester?.number != null ? `Sem${semester.number}` : null,
      paper.source_subject_label || subject?.name || paper.title,
      paper.category,
      paper.year,
      paper.sequence_number != null ? `P${paper.sequence_number}` : null,
      "DUPYQHUB",
    ]
      .map(safeFilenamePart)
      .filter(Boolean)
      .join("_") + ".pdf"
  );
}
