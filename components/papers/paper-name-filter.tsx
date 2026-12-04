"use client";

import { useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { BrowsePaperName } from "@/lib/browse-paper-names";

export function PaperNameFilter({ category, options, value, onSelect }: {
  category: string;
  options: BrowsePaperName[];
  value: string;
  onSelect: (value: string) => void;
}) {
  const [search, setSearch] = useState("");
  const disclosure = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);
  const allPapers = `All ${category} Papers`;
  const selectedLabel = options.find((option) => option.value === value)?.label ?? allPapers;
  const needle = search.trim().toLowerCase();
  const matches = options.filter((option) => option.value.includes(needle));

  function close() {
    if (disclosure.current) disclosure.current.open = false;
    setSearch("");
    summary.current?.focus();
  }

  function choose(nextValue: string) {
    close();
    if (nextValue !== value) onSelect(nextValue);
  }

  const optionClass = "min-h-10 w-full break-words rounded-lg px-3 py-2 text-left text-sm hover:bg-palette-green/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-palette-gold dark:hover:bg-palette-cream/10 aria-pressed:font-semibold";

  return (
    <details
      ref={disclosure}
      data-browse-paper-names
      className="mt-4 rounded-2xl border border-palette-green/20 bg-white/70 p-3 text-palette-deep dark:border-palette-gold/25 dark:bg-palette-green/25 dark:text-palette-cream sm:p-4"
      onKeyDown={(event) => { if (event.key === "Escape" && disclosure.current?.open) close(); }}
    >
      <summary ref={summary} className="cursor-pointer list-none rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-palette-gold [&::-webkit-details-marker]:hidden">
        <span className="block text-sm font-semibold">Select Paper Name</span>
        <span className="mt-1 flex min-h-11 items-center justify-between gap-2 rounded-lg border border-palette-green/20 bg-palette-cream px-3 py-2 text-sm text-palette-deep">
          <span className="min-w-0 break-words">{selectedLabel}</span>
          <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0" />
        </span>
      </summary>
      <label className="mt-3 block text-sm font-medium">
        Search paper names
        <input type="search" value={search} onChange={(event) => setSearch(event.target.value)}
          className="mt-1 min-h-11 w-full rounded-lg border border-palette-green/20 bg-palette-cream px-3 text-sm text-palette-deep focus-visible:outline focus-visible:outline-2 focus-visible:outline-palette-gold" />
      </label>
      <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto">
        <li><button type="button" aria-pressed={!value} className={optionClass} onClick={() => choose("")}>{allPapers}</button></li>
        {matches.map((option) => (
          <li key={option.value}>
            <button type="button" aria-pressed={value === option.value} className={optionClass} onClick={() => choose(option.value)}>{option.label}</button>
          </li>
        ))}
      </ul>
      {matches.length === 0 && <p role="status" className="mt-2 px-3 text-sm">No paper names match your search.</p>}
    </details>
  );
}
