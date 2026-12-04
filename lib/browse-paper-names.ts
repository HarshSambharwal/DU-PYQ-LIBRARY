import type { Paper } from "./supabase/queries";

export type BrowsePaperName = { value: string; label: string };

function paperName(paper: Paper) {
  let name = (paper.title ?? "").trim().replace(/\s+/g, " ");
  const yearSuffix = paper.year == null ? null : new RegExp(`(?: \\(${paper.year}\\)|\\s+[–—-]\\s+${paper.year}|\\s+PYQ\\s+${paper.year})$`, "i");
  if (yearSuffix) name = name.replace(yearSuffix, "");

  const copy = name.match(/\s+PYQ\s+(\d+)$/i);
  if (copy && Number(copy[1]) === paper.sequence_number) name = name.slice(0, copy.index).trim();
  return yearSuffix ? name.replace(yearSuffix, "").trim() : name;
}

export function filterBrowsePapersByName(papers: Paper[], requestedName: string | string[] | undefined) {
  const groups = new Map<string, { label: string; papers: Paper[] }>();
  for (const paper of papers) {
    const label = paperName(paper);
    if (!label) continue;
    const value = label.toLowerCase();
    const group = groups.get(value);
    if (group) {
      group.papers.push(paper);
      if (label.localeCompare(group.label, "en") < 0) group.label = label;
    } else {
      groups.set(value, { label, papers: [paper] });
    }
  }

  const requestedValue = typeof requestedName === "string" ? requestedName.trim().toLowerCase() : "";
  const selected = groups.get(requestedValue);
  const options = Array.from(groups, ([value, { label }]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label, "en", { sensitivity: "base" }));

  return { options, selectedValue: selected ? requestedValue : "", papers: selected?.papers ?? papers };
}
