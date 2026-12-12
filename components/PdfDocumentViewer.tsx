'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from 'lucide-react';

type PdfViewport = { width: number; height: number };
type PdfRenderTask = { promise: Promise<void>; cancel: () => void };
type PdfPageProxy = {
  getViewport: (options: { scale: number }) => PdfViewport;
  render: (options: {
    canvasContext: CanvasRenderingContext2D;
    viewport: PdfViewport;
    transform?: [number, number, number, number, number, number];
  }) => PdfRenderTask;
};
type PdfDocumentProxy = {
  numPages: number;
  getPage: (pageNumber: number) => Promise<PdfPageProxy>;
  destroy: () => Promise<void>;
};
type PdfLoadingTask = {
  promise: Promise<PdfDocumentProxy>;
  destroy: () => Promise<void>;
};
type PdfJsModule = {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument: (options: { url: string }) => PdfLoadingTask;
};

export default function PdfDocumentViewer({ url, title }: { url: string; title: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [pdfDocument, setPdfDocument] = useState<PdfDocumentProxy | null>(null);
  const [loadError, setLoadError] = useState('');
  const [renderError, setRenderError] = useState('');
  const [pageNumber, setPageNumber] = useState(1);
  const [scale, setScale] = useState(1);
  const [rendering, setRendering] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let loadingTask: PdfLoadingTask | null = null;
    setPdfDocument(null);
    setLoadError('');
    setRenderError('');
    setPageNumber(1);

    const loadPdf = async () => {
      try {
        const pdfjs = await import('pdfjs-dist/build/pdf.mjs') as unknown as PdfJsModule;
        if (cancelled) return;
        // Keep the API and worker on the exact same pinned pdfjs-dist version.
        pdfjs.GlobalWorkerOptions.workerSrc = new URL(
          'pdfjs-dist/build/pdf.worker.mjs',
          import.meta.url,
        ).toString();
        loadingTask = pdfjs.getDocument({ url });
        const loaded = await loadingTask.promise;
        if (cancelled) return;
        setPdfDocument(loaded);
      } catch {
        if (!cancelled) setLoadError('PDF.jsで読み込めなかったため、ブラウザー標準のPDF表示に切り替えました。');
      }
    };

    void loadPdf();
    return () => {
      cancelled = true;
      if (loadingTask) void loadingTask.destroy().catch(() => undefined);
    };
  }, [url]);

  useEffect(() => {
    if (!pdfDocument) return;
    let cancelled = false;
    let renderTask: PdfRenderTask | null = null;

    const renderPage = async () => {
      setRendering(true);
      setRenderError('');
      try {
        const page = await pdfDocument.getPage(pageNumber);
        if (cancelled) return;
        const canvas = canvasRef.current;
        const context = canvas?.getContext('2d', { alpha: false });
        if (!canvas || !context) throw new Error('PDF表示用のCanvasを作成できませんでした。');

        const viewport = page.getViewport({ scale });
        const outputScale = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.ceil(viewport.width * outputScale);
        canvas.height = Math.ceil(viewport.height * outputScale);
        canvas.style.width = Math.ceil(viewport.width) + 'px';
        canvas.style.height = Math.ceil(viewport.height) + 'px';

        renderTask = page.render({
          canvasContext: context,
          viewport,
          transform: outputScale === 1 ? undefined : [outputScale, 0, 0, outputScale, 0, 0],
        });
        await renderTask.promise;
      } catch {
        if (!cancelled) setRenderError('このページをPDF.jsで描画できなかったため、標準表示に切り替えました。');
      } finally {
        if (!cancelled) setRendering(false);
      }
    };

    void renderPage();
    return () => {
      cancelled = true;
      try {
        renderTask?.cancel();
      } catch {
        // A completed PDF.js render task does not need cancellation.
      }
    };
  }, [pdfDocument, pageNumber, scale]);

  const fallbackMessage = loadError || renderError;

  if (fallbackMessage) {
    return (
      <div className="flex h-full min-h-0 flex-col">
        <p role="status" className="shrink-0 px-2 py-1 text-center text-[11px] text-amber-300">{fallbackMessage}</p>
        <iframe title={title} src={url} className="min-h-0 flex-1 rounded-lg bg-white" />
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-800 px-2 py-2 text-white">
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => setPageNumber(current => Math.max(1, current - 1))}
            disabled={!pdfDocument || pageNumber <= 1} aria-label="前のページ"
            className="rounded-lg p-2 hover:bg-slate-700 disabled:opacity-30">
            <ChevronLeft size={17} />
          </button>
          <span className="min-w-[76px] text-center text-xs tabular-nums">
            {pdfDocument ? pageNumber + ' / ' + pdfDocument.numPages : '読み込み中'}
          </span>
          <button type="button" onClick={() => setPageNumber(current => Math.min(pdfDocument?.numPages || 1, current + 1))}
            disabled={!pdfDocument || pageNumber >= pdfDocument.numPages} aria-label="次のページ"
            className="rounded-lg p-2 hover:bg-slate-700 disabled:opacity-30">
            <ChevronRight size={17} />
          </button>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => setScale(current => Math.max(0.65, Number((current - 0.15).toFixed(2))))}
            disabled={scale <= 0.65} aria-label="縮小" className="rounded-lg p-2 hover:bg-slate-700 disabled:opacity-30">
            <ZoomOut size={16} />
          </button>
          <span className="min-w-[44px] text-center text-[11px] tabular-nums">{Math.round(scale * 100)}%</span>
          <button type="button" onClick={() => setScale(current => Math.min(2, Number((current + 0.15).toFixed(2))))}
            disabled={scale >= 2} aria-label="拡大" className="rounded-lg p-2 hover:bg-slate-700 disabled:opacity-30">
            <ZoomIn size={16} />
          </button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto bg-slate-900 p-2">
        {!pdfDocument ? (
          <p role="status" className="py-8 text-center text-xs text-slate-300">PDFを読み込んでいます…</p>
        ) : (
          <div className="mx-auto w-fit">
            {rendering && <p role="status" className="py-2 text-center text-[10px] text-slate-400">ページを描画しています…</p>}
            <canvas ref={canvasRef} className="mx-auto block max-w-full rounded bg-white shadow-xl" />
          </div>
        )}
      </div>
    </div>
  );
}
