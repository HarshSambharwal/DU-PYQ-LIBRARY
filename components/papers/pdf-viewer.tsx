"use client";

import { ChevronLeft, ChevronRight, Download, Share2, ZoomIn, ZoomOut } from "lucide-react";
import posthog from "posthog-js";
import { useEffect, useRef, useState } from "react";

const PDFJS_BASE = "/vendor/pdfjs-legacy";

type PdfViewport = { width: number; height: number; scale: number };
type PdfRenderTask = { promise: Promise<void>; cancel: () => void };
type PdfTextLayer = { render: () => Promise<void>; cancel: () => void };
type PdfTextContent = { items?: Array<{ str?: unknown }> };
type PdfPage = {
  getViewport: (options: { scale: number }) => PdfViewport;
  getTextContent: () => Promise<unknown>;
  render: (options: {
    canvas: HTMLCanvasElement;
    canvasContext: CanvasRenderingContext2D;
    viewport: PdfViewport;
    transform?: number[];
  }) => PdfRenderTask;
};
type PdfDocument = {
  numPages: number;
  getPage: (pageNumber: number) => Promise<PdfPage>;
  getData: () => Promise<Uint8Array<ArrayBuffer>>;
};
type PdfLoadingTask = {
  promise: Promise<PdfDocument>;
  destroy: () => Promise<void>;
};
type PdfJsModule = {
  GlobalWorkerOptions: { workerSrc: string };
  TextLayer: new (options: {
    textContentSource: unknown;
    container: HTMLDivElement;
    viewport: PdfViewport;
  }) => PdfTextLayer;
  getDocument: (options: {
    url: string;
    disableRange?: boolean;
    disableStream?: boolean;
  }) => PdfLoadingTask;
};
type WindowWithPdfJs = Window & { pdfjsLib?: PdfJsModule };

let pdfJsPromise: Promise<PdfJsModule> | null = null;

function loadPdfJs(): Promise<PdfJsModule> {
  const browserWindow = window as WindowWithPdfJs;
  if (browserWindow.pdfjsLib) return Promise.resolve(browserWindow.pdfjsLib);
  if (pdfJsPromise) return pdfJsPromise;

  const script = document.createElement("script");
  script.type = "module";
  script.src = `${PDFJS_BASE}/pdfjs-loader.mjs`;
  script.async = true;

  const pending = new Promise<PdfJsModule>((resolve, reject) => {
    const fail = (error: Error) => {
      pdfJsPromise = null;
      if (script.parentNode) script.parentNode.removeChild(script);
      reject(error);
    };

    script.onload = () => {
      if (browserWindow.pdfjsLib) {
        resolve(browserWindow.pdfjsLib);
      } else {
        fail(new Error("PDF.js did not initialize"));
      }
    };
    script.onerror = () => fail(new Error("PDF.js could not be loaded"));
    document.head.appendChild(script);
  });

  pdfJsPromise = pending;
  return pending;
}

export function PdfViewer({ src, title, shareFilename }: { src: string; title: string; shareFilename: string | null }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);
  const documentRef = useRef<PdfDocument | null>(null);
  const [containerWidth, setContainerWidth] = useState(0);
  const [pageSize, setPageSize] = useState<{ width: number; height: number } | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [pageNumber, setPageNumber] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [textLayerStatus, setTextLayerStatus] = useState<"loading" | "ready" | "empty" | "error">("loading");
  const [shareFeedback, setShareFeedback] = useState<"copied" | "error" | null>(null);
  const [shareFile, setShareFile] = useState<File | null | undefined>(undefined);
  const preparingShareFile = Boolean(shareFilename) && shareFile === undefined;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const updateWidth = () => setContainerWidth(container.clientWidth);
    updateWidth();

    const observer = new ResizeObserver(updateWidth);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;
    let loadingTask: PdfLoadingTask | null = null;

    documentRef.current = null;
    setStatus("loading");
    setPageCount(0);
    setPageNumber(1);
    setZoom(1);
    setPageSize(null);

    const supportsFileSharing = shareFilename && typeof navigator.share === "function" &&
      navigator.canShare?.({ files: [new File([], shareFilename, { type: "application/pdf" })] });
    setShareFile(supportsFileSharing ? undefined : null);

    async function prepareShareFile(pdf: PdfDocument, filename: string) {
      try {
        // Use the viewer's bytes so the Share click can open the native sheet immediately.
        const file = new File([await pdf.getData()], filename, { type: "application/pdf" });
        if (!cancelled) setShareFile(navigator.canShare({ files: [file] }) ? file : null);
      } catch {
        if (!cancelled) setShareFile(null);
      }
    }

    const loadPdf = async () => {
      try {
        const pdfjs = await loadPdfJs();
        if (cancelled) return;

        pdfjs.GlobalWorkerOptions.workerSrc = `${PDFJS_BASE}/pdf.worker.min.mjs`;
        loadingTask = pdfjs.getDocument({
          url: src,
          disableRange: false,
          disableStream: false,
        });
        let pdf: PdfDocument;
        try {
          pdf = await loadingTask.promise;
        } catch (rangeError) {
          if (cancelled) return;

          // A single full-download retry keeps PDFs usable in clients where
          // byte-range loading fails despite the proxy advertising support.
          await loadingTask.destroy().catch(() => undefined);
          loadingTask = pdfjs.getDocument({
            url: src,
            disableRange: true,
            disableStream: true,
          });
          try {
            pdf = await loadingTask.promise;
          } catch {
            throw rangeError;
          }
        }
        if (cancelled) {
          await loadingTask.destroy();
          return;
        }

        documentRef.current = pdf;
        setPageCount(pdf.numPages);
        setStatus("ready");
        if (supportsFileSharing) void prepareShareFile(pdf, shareFilename);
      } catch {
        if (!cancelled) setStatus("error");
      }
    };

    void loadPdf();
    return () => {
      cancelled = true;
      documentRef.current = null;
      if (loadingTask) void loadingTask.destroy();
    };
  }, [src, shareFilename]);

  useEffect(() => {
    const pdf = documentRef.current;
    const canvas = canvasRef.current;
    const textLayerContainer = textLayerRef.current;
    if (status !== "ready" || !pdf || !canvas || !textLayerContainer || !containerWidth) return;

    let cancelled = false;
    let renderTask: PdfRenderTask | null = null;
    let textLayer: PdfTextLayer | null = null;
    setTextLayerStatus("loading");
    textLayerContainer.replaceChildren();

    const renderPage = async () => {
      try {
        const page = await pdf.getPage(pageNumber);
        if (cancelled) return;

        const initialViewport = page.getViewport({ scale: 1 });
        const fitScale = Math.min(1, (containerWidth - 24) / initialViewport.width);
        const viewport = page.getViewport({ scale: fitScale * zoom });
        const pageWidth = Math.floor(viewport.width);
        const pageHeight = Math.floor(viewport.height);
        const outputScale = Math.min(window.devicePixelRatio || 1, 2);
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Canvas is unavailable");

        canvas.width = Math.floor(viewport.width * outputScale);
        canvas.height = Math.floor(viewport.height * outputScale);
        canvas.style.width = `${pageWidth}px`;
        canvas.style.height = `${pageHeight}px`;
        setPageSize({ width: pageWidth, height: pageHeight });

        renderTask = page.render({
          canvas,
          canvasContext: context,
          viewport,
          transform: outputScale === 1 ? undefined : [outputScale, 0, 0, outputScale, 0, 0],
        });

        const textLayerPromise = page.getTextContent().then(async (textContentValue) => {
          if (cancelled) return;
          const textContent = textContentValue as PdfTextContent;
          const hasUsableText = textContent.items?.some(
            (item) => typeof item.str === "string" && item.str.trim().length > 0,
          );
          if (!hasUsableText) {
            setTextLayerStatus("empty");
            return;
          }
          textLayerContainer.style.setProperty("--total-scale-factor", String(viewport.scale));
          textLayer = new (await loadPdfJs()).TextLayer({
            textContentSource: textContent,
            container: textLayerContainer,
            viewport,
          });
          textLayerContainer.style.width = `${pageWidth}px`;
          textLayerContainer.style.height = `${pageHeight}px`;
          await textLayer.render();
          if (!cancelled) setTextLayerStatus("ready");
        }).catch(() => {
          if (!cancelled) {
            textLayerContainer.replaceChildren();
            setTextLayerStatus("error");
          }
        });

        await Promise.all([renderTask.promise, textLayerPromise]);
      } catch (error) {
        if (!cancelled && (error as { name?: string }).name !== "RenderingCancelledException") {
          setStatus("error");
        }
      }
    };

    void renderPage();
    return () => {
      cancelled = true;
      renderTask?.cancel();
      textLayer?.cancel();
    };
  }, [containerWidth, pageNumber, status, zoom]);

  function navigatePage(direction: "previous" | "next") {
    const nextPage = direction === "previous" ? pageNumber - 1 : pageNumber + 1;
    posthog.capture("pdf_page_navigated", {
      direction,
      page_number: nextPage,
    });
    setPageNumber(nextPage);
  }

  async function handleShare() {
    const url = `${window.location.origin}${window.location.pathname}`;
    setShareFeedback(null);

    if (navigator.share) {
      try {
        await navigator.share(shareFile
          ? { title: shareFile.name, files: [shareFile] }
          : { title, text: `View this question paper on DU PYQ Hub: ${title}`, url });
        posthog.capture("paper_shared", { method: "native" });
        return;
      } catch (error) {
        // Closing the native share sheet is not a failure and should not copy a link.
        if ((error as { name?: string }).name === "AbortError") return;
        // Fall back to copying the paper link if native sharing is unavailable.
      }
    }

    try {
      await navigator.clipboard.writeText(url);
      setShareFeedback("copied");
      posthog.capture("paper_shared", { method: "copy_link" });
    } catch {
      setShareFeedback("error");
    }
  }

  if (status === "error") {
    return (
      <div className="rounded-2xl bg-palette-cream p-6 text-center text-sm text-palette-earth dark:bg-palette-deep dark:text-palette-cream/80" role="alert">
        This PDF could not be displayed here. Please try again later or return to browse.
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl bg-palette-cream dark:bg-palette-deep">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-palette-green/20 px-3 py-3 dark:border-palette-gold/15 sm:px-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigatePage("previous")}
            disabled={status !== "ready" || pageNumber <= 1}
            aria-label="Previous page"
            className="rounded-lg border border-palette-green/20 bg-white p-2 text-palette-deep disabled:opacity-40 dark:border-palette-gold/20 dark:bg-palette-green dark:text-palette-cream"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-20 text-center text-sm text-palette-earth dark:text-palette-cream/85" aria-live="polite">
            {status === "ready" ? `Page ${pageNumber} of ${pageCount}` : "Loading PDF…"}
          </span>
          <button
            type="button"
            onClick={() => navigatePage("next")}
            disabled={status !== "ready" || pageNumber >= pageCount}
            aria-label="Next page"
            className="rounded-lg border border-palette-green/20 bg-white p-2 text-palette-deep disabled:opacity-40 dark:border-palette-gold/20 dark:bg-palette-green dark:text-palette-cream"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setZoom((current) => Math.max(0.75, current - 0.25))}
            disabled={status !== "ready" || zoom <= 0.75}
            aria-label="Zoom out"
            className="rounded-lg border border-palette-green/20 bg-white p-2 text-palette-deep disabled:opacity-40 dark:border-palette-gold/20 dark:bg-palette-green dark:text-palette-cream"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <span className="w-12 text-center text-sm text-palette-earth dark:text-palette-cream/85">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((current) => Math.min(2.5, current + 0.25))}
            disabled={status !== "ready" || zoom >= 2.5}
            aria-label="Zoom in"
            className="rounded-lg border border-palette-green/20 bg-white p-2 text-palette-deep disabled:opacity-40 dark:border-palette-gold/20 dark:bg-palette-green dark:text-palette-cream"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <a
            href={`${src}?download=1`}
            download
            aria-label={`Download ${title} as PDF`}
            className="inline-flex min-h-9 items-center justify-center gap-2 rounded-lg bg-palette-gold px-3 py-2 text-sm font-semibold text-palette-deep transition hover:bg-[#E8C65F]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Download PDF</span>
          </a>
          <button
            type="button"
            onClick={() => void handleShare()}
            aria-label={`Share ${title}`}
            disabled={preparingShareFile}
            className="inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-palette-green/20 bg-white px-3 py-2 text-sm font-semibold text-palette-deep transition hover:bg-palette-gold/20 disabled:opacity-50 dark:border-palette-gold/30 dark:bg-palette-green dark:text-palette-cream"
          >
            <Share2 className="h-4 w-4" aria-hidden="true" />
            <span>{shareFeedback === "copied" ? "Link copied!" : preparingShareFile ? "Preparing PDF…" : "Share Paper"}</span>
          </button>
        </div>
      </div>

      {shareFeedback === "error" && (
        
<p role="status" className="px-4 py-2 text-sm text-palette-earth dark:text-palette-cream">
  Could not copy the link automatically. Please copy the page URL from your browser address bar.
</p>
      )}

      <div ref={containerRef} className="max-h-[78vh] overflow-auto p-3 sm:p-4">
        {status === "loading" && (
          <div className="flex min-h-72 items-center justify-center text-sm text-palette-earth/85 dark:text-palette-cream/75">
            Loading {title}…
          </div>
        )}
        {status === "ready" ? (
          <>
            <div
              className="relative mx-auto shadow-lg"
              style={pageSize ? { width: pageSize.width, height: pageSize.height } : undefined}
            >
              <canvas
                ref={canvasRef}
                aria-label={`${title}, page ${pageNumber}`}
                className="block"
              />
              <div ref={textLayerRef} className="pdf-text-layer" aria-label={`${title}, selectable text`} />
            </div>
            {textLayerStatus === "empty" ? (
              <p className="mx-auto mt-3 max-w-2xl text-center text-xs text-palette-earth/75 dark:text-palette-cream/65" role="status">
                This page has no selectable text layer. OCR is needed to make its text searchable.
              </p>
            ) : textLayerStatus === "error" ? (
              <p className="mx-auto mt-3 max-w-2xl text-center text-xs text-palette-earth/75 dark:text-palette-cream/65" role="status">
                Selectable text could not be prepared for this page.
              </p>
            ) : null}
          </>
        ) : (
          <canvas ref={canvasRef} className="hidden" aria-hidden="true" />
        )}
      </div>
    </div>
  );
}
