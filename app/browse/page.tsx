import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { AnimatedSection } from "@/components/ui/animated-section";
import { BrowseFilters } from "@/components/papers/browse-filters";
import { PaperCard } from "@/components/papers/paper-card";
import { isGlobalBrowseCategory } from "@/lib/browse-categories";
import { filterBrowsePapersByName } from "@/lib/browse-paper-names";
import { BROWSE_FILTERS, getBrowseFilters, getPapers } from "@/lib/supabase/queries";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Browse DU Previous Year Question Papers | DU PYQ Hub",
  description:
    "Browse Delhi University previous year question papers by course, semester and subject. Find available BSc Life Sciences, Botany, Zoology, Chemistry and other DU PYQs.",
  alternates: {
    canonical: "https://du-pyq-library.vercel.app/browse",
  },
  openGraph: {
    title: "Browse DU Previous Year Question Papers | DU PYQ Hub",
    description:
      "Explore Delhi University previous year papers by course, semester and subject on DU PYQ Hub.",
    url: "https://du-pyq-library.vercel.app/browse",
    siteName: "DU PYQ Hub",
    type: "website",
    locale: "en_IN",
  },
};

type BrowseSearchParams = {
  course?: string;
  semester?: string;
  filter?: string;
  paper?: string | string[];
};

export default async function BrowsePage({
  searchParams,
}: {
  searchParams: Promise<BrowseSearchParams>;
}) {
  const resolvedSearchParams = await searchParams;
  const selectedFilter = BROWSE_FILTERS.find(
    (filter) => filter.value === resolvedSearchParams.filter
  );

  // These independent data requests run concurrently instead of sequentially.
  const [browseFilters, browseResult] = await Promise.all([
    getBrowseFilters(),
    getPapers({
      courseId: resolvedSearchParams.course
        ? Number(resolvedSearchParams.course)
        : undefined,
      semesterId: resolvedSearchParams.semester
        ? Number(resolvedSearchParams.semester)
        : undefined,
      browseFilter: selectedFilter?.value,
    }),
  ]);

  const { courses, semesters, filters } = browseFilters;
  const paperNames = isGlobalBrowseCategory(selectedFilter?.category)
    ? filterBrowsePapersByName(browseResult.papers, resolvedSearchParams.paper)
    : null;
  const papers = paperNames?.papers ?? browseResult.papers;
  const paperCount = paperNames ? paperNames.papers.length : browseResult.paperCount;
  const { semesterMap } = browseResult;
  const hasActiveSearch = Boolean(
    resolvedSearchParams.course ||
      resolvedSearchParams.semester ||
      selectedFilter
  );

  return (
    <div className="space-y-8 py-8 sm:py-10">
      <AnimatedSection className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div>
          <p className="mb-2 inline-flex items-center gap-2 rounded-full bg-palette-gold/20 px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-palette-earth dark:text-palette-gold">
            <ArrowUpRight className="h-3.5 w-3.5" />
            Find it in the archive
          </p>

          <h1 className="font-serif text-3xl font-semibold tracking-tight sm:text-4xl">
            Browse previous year papers
          </h1>

          <p className="mt-2 max-w-2xl text-sm leading-6 text-palette-earth/80 dark:text-palette-cream/70">
            Select your course, semester, and subject to explore available
            previous-year question papers.
          </p>
        </div>

        <Link
          href="/"
          className="hidden text-sm font-semibold text-palette-earth transition hover:text-palette-rust dark:text-palette-gold dark:hover:text-palette-cream sm:inline-flex"
        >
          Back home
        </Link>
      </AnimatedSection>

      <AnimatedSection delay={0.08}>
        <BrowseFilters
          courses={courses}
          semesters={semesters}
          filters={filters}
          paperNames={paperNames?.options}
          selectedPaperName={paperNames?.selectedValue}
        />
      </AnimatedSection>

      {hasActiveSearch ? (
        <p
          aria-live="polite"
          className="text-sm text-palette-earth/80 dark:text-palette-cream/70"
        >
          {paperCount} matching {paperCount === 1 ? "paper" : "papers"}
        </p>
      ) : null}

      {hasActiveSearch && papers.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {papers.map((paper) => (
            <PaperCard
              key={paper.id}
              paper={paper}
              semester={
                paper.semester_id == null
                  ? undefined
                  : semesterMap.get(paper.semester_id)
              }
            />
          ))}
        </div>
      ) : hasActiveSearch ? (
        <p className="rounded-2xl border border-dashed border-palette-green/25 bg-white/60 p-6 text-center text-sm text-palette-earth/80 dark:border-palette-gold/20 dark:bg-palette-green/25 dark:text-palette-cream/70">
          No papers currently match the selected filters.
        </p>
      ) : null}
    </div>
  );
}
