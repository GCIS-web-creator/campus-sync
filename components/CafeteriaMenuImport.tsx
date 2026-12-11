'use client';

import { dominantMenuMonth, menuMonthValue } from '@/lib/cafeteria-month';
import React, { useRef, useState } from 'react';
import { ScanText, CheckCircle2, AlertCircle, Loader2, X, Plus } from 'lucide-react';

export type CafeteriaMenuImportRow = {
  service_date: string;
  soka_lunch: string;
  healthy_lunch: string;
  snack_lunch: string;
  curry: string;
  noodles: string;
  is_closed: boolean;
};

type Props = { selectedMonth: string; monthLoading: boolean; onMonthDetected: (month: string) => void; onApply: (rows: CafeteriaMenuImportRow[]) => void };
type Box = { x0: number; y0: number; x1: number; y1: number };
type OcrWord = { text: string; confidence?: number; bbox: Box };
type OcrWorker = {
  setParameters: (parameters: Record<string, string>) => Promise<void>;
  recognize: (image: HTMLCanvasElement) => Promise<{ data: { words?: OcrWord[]; text?: string; confidence?: number } }>;
  terminate: () => Promise<void>;
};
type PdfViewport = {
  width: number;
  height: number;
  scale: number;
  convertToViewportPoint: (x: number, y: number) => [number, number];
};
type PdfTextContentItem = {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
};
type PdfPage = {
  getViewport: (options: { scale: number }) => PdfViewport;
  getTextContent: () => Promise<{ items: unknown[] }>;
  render: (options: { canvasContext: CanvasRenderingContext2D; viewport: unknown }) => { promise: Promise<void> };
};
type PdfDocument = { numPages: number; getPage: (pageNumber: number) => Promise<PdfPage> };
type PdfJsApi = {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument: (options: { data: Uint8Array; cMapUrl?: string; cMapPacked?: boolean }) => { promise: Promise<PdfDocument> };
};
type TesseractApi = {
  createWorker: (
    languages: string,
    oem: number,
    options: {
      workerPath: string;
      corePath: string;
      langPath: string;
      logger?: (message: { status?: string; progress?: number }) => void;
    },
  ) => Promise<OcrWorker>;
};
declare global {
  interface Window { pdfjsLib?: PdfJsApi; Tesseract?: TesseractApi; }
}

const PDFJS_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
const PDFJS_WORKER_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
const TESSERACT_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
const TESSERACT_WORKER_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js';
const TESSERACT_CORE_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1';
const JAPANESE_DATA_URL = 'https://tessdata.projectnaptha.com/4.0.0_best';
// Japanese PDFs that use predefined CID encodings give no readable text without these maps.
const PDFJS_CMAP_URL = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/cmaps/';

function loadScript(id: string, source: string, ready: () => boolean): Promise<void> {
  if (ready()) return Promise.resolve();
  const existing = document.getElementById(id) as HTMLScriptElement | null;
  if (existing) {
    return new Promise((resolve, reject) => {
      existing.addEventListener('load', () => ready() ? resolve() : reject(new Error('OCRライブラリを初期化できませんでした。')), { once: true });
      existing.addEventListener('error', () => reject(new Error('OCRライブラリを読み込めませんでした。')), { once: true });
    });
  }
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.id = id;
    script.src = source;
    script.async = true;
    script.onload = () => ready() ? resolve() : reject(new Error('OCRライブラリを初期化できませんでした。'));
    script.onerror = () => reject(new Error('OCRライブラリを読み込めませんでした。インターネット接続を確認してください。'));
    document.head.appendChild(script);
  });
}

async function loadPdfLibrary() {
  await loadScript('campussync-pdfjs', PDFJS_URL, () => Boolean(window.pdfjsLib));
  if (!window.pdfjsLib) throw new Error('PDF読み取り機能を利用できません。');
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;
}

async function loadOcrLibraries() {
  await Promise.all([
    loadPdfLibrary(),
    loadScript('campussync-tesseract', TESSERACT_URL, () => Boolean(window.Tesseract)),
  ]);
  if (!window.Tesseract) throw new Error('日本語OCRライブラリを利用できません。');
}

function imageToCanvas(source: HTMLImageElement | ImageBitmap): HTMLCanvasElement {
  const scale = Math.min(3.8, 3000 / Math.max(source.width, source.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('画像を読み取れませんでした。');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

async function createImageCanvas(file: File): Promise<HTMLCanvasElement> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    try { return imageToCanvas(bitmap); } finally { bitmap.close(); }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('画像ファイルを開けませんでした。'));
    });
    return imageToCanvas(image);
  } finally { URL.revokeObjectURL(url); }
}

async function createPdfCanvases(file: File): Promise<HTMLCanvasElement[]> {
  if (!window.pdfjsLib) throw new Error('PDF読み取り機能を初期化できません。');
  const pdf = await window.pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), cMapUrl: PDFJS_CMAP_URL, cMapPacked: true }).promise;
  if (pdf.numPages > 5) throw new Error('PDFは5ページ以内のファイルを選択してください。');
  const canvases: HTMLCanvasElement[] = [];
  for (let number = 1; number <= pdf.numPages; number += 1) {
    const page = await pdf.getPage(number);
    const original = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(4.0, 3000 / Math.max(original.width, original.height)) });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('PDFページを画像に変換できませんでした。');
    await page.render({ canvasContext: context, viewport }).promise;
    canvases.push(canvas);
  }
  return canvases;
}

function cluster(values: number[], distance = 3): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  const groups: number[][] = [];
  for (const value of sorted) {
    const current = groups[groups.length - 1];
    if (current && value - current[current.length - 1] <= distance) current.push(value);
    else groups.push([value]);
  }
  return groups.map(group => Math.round(group.reduce((sum, value) => sum + value, 0) / group.length));
}

function detectLines(canvas: HTMLCanvasElement, axis: 'horizontal' | 'vertical'): number[] {
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return [];
  const { width, height } = canvas;
  const pixels = context.getImageData(0, 0, width, height).data;
  const isDark = (x: number, y: number) => {
    const index = (y * width + x) * 4;
    const brightness = pixels[index] * 0.299 + pixels[index + 1] * 0.587 + pixels[index + 2] * 0.114;
    return brightness < 150;
  };
  const found: number[] = [];
  if (axis === 'horizontal') {
    const x0 = Math.round(width * 0.015), x1 = Math.round(width * 0.985);
    const y0 = Math.round(height * 0.065), y1 = Math.round(height * 0.985);
    for (let y = y0; y < y1; y += 1) {
      let count = 0;
      for (let x = x0; x < x1; x += 1) if (isDark(x, y)) count += 1;
      // 写真の傾きや薄い罫線を考慮し、全幅の一部が検出できれば候補にする。
      if (count >= (x1 - x0) * 0.38) found.push(y);
    }
    return cluster(found, 4);
  }
  const y0 = Math.round(height * 0.075), y1 = Math.round(height * 0.985);
  const x0 = Math.round(width * 0.025), x1 = Math.round(width * 0.975);
  for (let x = x0; x < x1; x += 1) {
    let count = 0;
    for (let y = y0; y < y1; y += 1) if (isDark(x, y)) count += 1;
    if (count >= (y1 - y0) * 0.16) found.push(x);
  }
  return cluster(found, 4);
}

// 献立表は画像の幅いっぱいに配置される場合と、左右に余白がある場合がある。
// 画像上の縦罫線を検出し、日付列・曜日列・5つのメニュー列の比率に合わせて
// 表の左右端と6本の区切り線を推定する。
function getColumnBounds(canvas: HTMLCanvasElement): number[] {
  const width = canvas.width;
  const height = canvas.height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return [0.062, 0.162, 0.201, 0.348, 0.495, 0.643, 0.790, 0.938].map(value => Math.round(value * width));

  const pixels = context.getImageData(0, 0, width, height).data;
  const y0 = Math.round(height * 0.075);
  const y1 = Math.round(height * 0.985);
  const sampleHeight = Math.max(1, y1 - y0);
  const scores = new Float32Array(width);

  for (let x = 0; x < width; x += 1) {
    let dark = 0;
    for (let y = y0; y < y1; y += 1) {
      const index = (y * width + x) * 4;
      const brightness = pixels[index] * 0.299 + pixels[index + 1] * 0.587 + pixels[index + 2] * 0.114;
      if (brightness < 155) dark += 1;
    }
    scores[x] = dark / sampleHeight;
  }

  const candidates: Array<{ position: number; strength: number }> = [];
  const minX = Math.round(width * 0.025);
  const maxX = Math.round(width * 0.975);
  let run: number[] = [];
  const flushRun = () => {
    if (!run.length) return;
    let peak = run[0];
    for (const x of run) if (scores[x] > scores[peak]) peak = x;
    if (scores[peak] >= 0.16) candidates.push({ position: peak, strength: scores[peak] });
    run = [];
  };

  for (let x = minX; x <= maxX; x += 1) {
    if (scores[x] >= 0.14) {
      if (run.length && x - run[run.length - 1] > 4) flushRun();
      run.push(x);
    } else {
      flushRun();
    }
  }
  flushRun();

  // 表の列比率（表の左端から）：日付、曜日、創価、ヘルシー、スナック、カレー、麺類
  const internalRatios = [0.115, 0.159, 0.325, 0.492, 0.659, 0.827];
  const edges = [
    { position: 0, strength: 0 },
    ...candidates,
    { position: width, strength: 0 },
  ];
  let best: { bounds: number[]; error: number } | null = null;

  for (const left of edges) {
    for (const right of edges) {
      const span = right.position - left.position;
      if (span < width * 0.70 || span > width * 1.005) continue;
      const used = new Set<number>();
      const matched: number[] = [];
      let totalError = 0;
      let valid = true;

      for (const ratio of internalRatios) {
        const expected = left.position + span * ratio;
        const options = candidates
          .map((candidate, index) => ({ ...candidate, index, distance: Math.abs(candidate.position - expected) }))
          .filter(candidate => candidate.position > left.position + span * 0.025
            && candidate.position < right.position - span * 0.025
            && !used.has(candidate.index)
            && candidate.distance <= span * 0.045)
          .sort((a, b) => (a.distance / span - a.strength * 0.012) - (b.distance / span - b.strength * 0.012));

        const choice = options[0];
        if (!choice) { valid = false; break; }
        used.add(choice.index);
        matched.push(choice.position);
        totalError += choice.distance / span;
      }

      if (!valid) continue;
      const averageError = totalError / internalRatios.length;
      if (!best || averageError < best.error) {
        best = { bounds: [left.position, ...matched, right.position].map(Math.round), error: averageError };
      }
    }
  }

  // 縦罫線を十分に検出できない画像では、従来の余白付き配置を保険として使う。
  if (best && best.error <= 0.025 && best.bounds.every((value, index, all) => index === 0 || value > all[index - 1])) {
    return best.bounds;
  }
  return [0.062, 0.162, 0.201, 0.348, 0.495, 0.643, 0.790, 0.938].map(value => Math.round(value * width));
}

function normalizeDigits(value: string): string {
  return value.replace(/[０-９]/g, character => String.fromCharCode(character.charCodeAt(0) - 0xFEE0)).replace(/\s/g, '');
}

function wordsInRegion(words: OcrWord[], x0: number, x1: number, y0: number, y1: number): OcrWord[] {
  return words.filter(word => {
    const x = (word.bbox.x0 + word.bbox.x1) / 2;
    const y = (word.bbox.y0 + word.bbox.y1) / 2;
    return x >= x0 + 1 && x <= x1 - 1 && y >= y0 + 1 && y <= y1 - 1;
  });
}

function readRegion(words: OcrWord[], x0: number, x1: number, y0: number, y1: number) {
  const selected = wordsInRegion(words, x0, x1, y0, y1);
  if (!selected.length) return { text: '', confidence: 100 };
  const heights = selected.map(word => Math.max(1, word.bbox.y1 - word.bbox.y0)).sort((a, b) => a - b);
  const tolerance = Math.max(4, (heights[Math.floor(heights.length / 2)] || 8) * 0.55);
  const lines: Array<{ y: number; words: OcrWord[] }> = [];
  for (const word of selected.sort((a, b) => (a.bbox.y0 + a.bbox.y1) / 2 - (b.bbox.y0 + b.bbox.y1) / 2 || a.bbox.x0 - b.bbox.x0)) {
    const y = (word.bbox.y0 + word.bbox.y1) / 2;
    let line = lines.find(candidate => Math.abs(candidate.y - y) <= tolerance);
    if (!line) { line = { y, words: [] }; lines.push(line); }
    line.words.push(word);
    line.y = line.words.reduce((sum, item) => sum + (item.bbox.y0 + item.bbox.y1) / 2, 0) / line.words.length;
  }
  const text = lines.sort((a, b) => a.y - b.y)
    .map(line => line.words.sort((a, b) => a.bbox.x0 - b.bbox.x0).map(word => word.text).join(''))
    .join('');
  const confidence = selected.reduce((sum, word) => sum + (Number.isFinite(word.confidence) ? Number(word.confidence) : 100), 0) / selected.length;
  return { text, confidence };
}

type DateRowBand = {
  top: number;
  bottom: number;
  month?: number;
  day?: number;
  confidence: number;
  center: number;
};

function parseMenuDate(value: string): { month: number; day: number } | null {
  const normalized = normalizeDigits(value)
    .replace(/[晶曰目]/g, '日')
    .replace(/[\s　]/g, '')
    .replace(/[^0-9月日]/g, '');
  const match = normalized.match(/(\d{1,2})月(\d{1,2})日/);
  if (!match) return null;
  const month = Number(match[1]);
  const day = Number(match[2]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { month, day };
}

// 日付文字列が一部読めなくても、日付欄に文字がある行はすべて行位置として残す。
// 先にすべての行の中心を確保することで、1日分の日付OCR失敗が前後のセル範囲を
// 2～3日分まとめてしまう事故を防ぐ。
function detectDateRowBands(words: OcrWord[], x0: number, x1: number, height: number): DateRowBand[] {
  const selected = wordsInRegion(words, x0, x1, height * 0.055, height * 0.99);
  if (!selected.length) return [];

  const heights = selected.map(word => Math.max(1, word.bbox.y1 - word.bbox.y0)).sort((a, b) => a - b);
  const medianHeight = heights[Math.floor(heights.length / 2)] || 8;
  const tolerance = Math.max(6, medianHeight * 0.75);
  const lines: Array<{ y: number; words: OcrWord[] }> = [];

  for (const word of [...selected].sort((a, b) =>
    (a.bbox.y0 + a.bbox.y1) / 2 - (b.bbox.y0 + b.bbox.y1) / 2 || a.bbox.x0 - b.bbox.x0
  )) {
    const y = (word.bbox.y0 + word.bbox.y1) / 2;
    let line = lines.find(candidate => Math.abs(candidate.y - y) <= tolerance);
    if (!line) {
      line = { y, words: [] };
      lines.push(line);
    }
    line.words.push(word);
    line.y = line.words.reduce((sum, item) => sum + (item.bbox.y0 + item.bbox.y1) / 2, 0) / line.words.length;
  }

  const anchors = lines.map(line => {
    const text = line.words.sort((a, b) => a.bbox.x0 - b.bbox.x0).map(word => word.text).join('');
    const parsed = parseMenuDate(text);
    const confidence = line.words.reduce((sum, word) =>
      sum + (Number.isFinite(word.confidence) ? Number(word.confidence) : 100), 0) / line.words.length;
    return { center: line.y, month: parsed?.month, day: parsed?.day, confidence };
  }).sort((a, b) => a.center - b.center);

  if (!anchors.length) return [];

  // 日付欄の文字そのものが丸ごと欠けた行も、通常の行間隔から補間する。
  const gaps = anchors.slice(1).map((anchor, index) => anchor.center - anchors[index].center)
    .filter(gap => gap >= height * 0.012 && gap <= height * 0.15)
    .sort((a, b) => a - b);
  const typicalGap = gaps.length ? gaps[Math.floor(gaps.length / 2)] : medianHeight * 2.5;
  const expanded: typeof anchors = [];

  anchors.forEach((anchor, index) => {
    if (index > 0 && typicalGap > 0) {
      const previous = anchors[index - 1];
      const gap = anchor.center - previous.center;
      const steps = Math.round(gap / typicalGap);
      if (steps >= 2 && steps <= 5 && gap > typicalGap * 1.45) {
        for (let step = 1; step < steps; step += 1) {
          expanded.push({
            center: previous.center + (gap * step) / steps,
            month: undefined,
            day: undefined,
            confidence: 0,
          });
        }
      }
    }
    expanded.push(anchor);
  });

  return expanded.map((anchor, index) => {
    const previous = expanded[index - 1];
    const next = expanded[index + 1];
    const top = previous ? (previous.center + anchor.center) / 2 : anchor.center - typicalGap / 2;
    const bottom = next ? (anchor.center + next.center) / 2 : anchor.center + typicalGap / 2;
    return {
      top: Math.max(height * 0.055, top),
      bottom: Math.min(height * 0.99, bottom),
      month: anchor.month,
      day: anchor.day,
      confidence: anchor.confidence,
      center: anchor.center,
    };
  });
}

function cleanMenuName(value: string): string {
  return value.replace(/おすすめ|大人気|新登場|期間限定|今月のおすすめ/g, '')
    .replace(/[|｜•·]+/g, '').replace(/\s/g, '').trim().slice(0, 100);
}

// 給食・学食メニューで頻出する語に限り、文脈が明確なOCR誤認識を補正する。
// 曖昧な文字列全般を推測で置き換えず、読み取れないものは従来どおり確認対象に残す。
function normalizeMenuOcrText(value: string): string {
  let text = cleanMenuName(value)
    .replace(/南奏/g, '南蛮')
    .replace(/南蠻/g, '南蛮')
    .replace(/ね[きぎ]{1,4}(?=味噌)/g, 'ねぎ');

  // 「チキンかつ」と「タルタルソース」の間にOCR特有の崩れが入った場合だけ補正。
  text = text.replace(/チキンかつ(.{1,4})タルタルソース/g, (match, middle: string) => {
    if (middle === '南蛮') return match;
    return /[調意訟褒論]/.test(middle)
      ? 'チキンかつ南蛮タルタルソース'
      : match;
  });

  return text;
}

function menuTextSimilarity(a: string, b: string): number {
  const left = cleanMenuName(a).replace(/[、。,.・･]/g, '');
  const right = cleanMenuName(b).replace(/[、。,.・･]/g, '');
  if (!left || !right) return 0;

  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= right.length; j += 1) {
      current[j] = Math.min(
        current[j - 1] + 1,
        previous[j] + 1,
        previous[j - 1] + (left[i - 1] === right[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return 1 - previous[right.length] / Math.max(left.length, right.length);
}

function createCellOcrCanvas(
  source: HTMLCanvasElement,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  enhance = true,
): HTMLCanvasElement {
  // 罫線・セルの外側を少し除き、メニュー文字だけを十分な大きさでOCRへ渡す。
  const padX = Math.max(5, Math.round((x1 - x0) * 0.015));
  const padY = Math.max(4, Math.round((y1 - y0) * 0.045));
  const left = Math.max(0, Math.round(x0 + padX));
  const top = Math.max(0, Math.round(y0 + padY));
  const right = Math.min(source.width, Math.round(x1 - padX));
  const bottom = Math.min(source.height, Math.round(y1 - padY));
  const cropWidth = Math.max(1, right - left);
  const cropHeight = Math.max(1, bottom - top);
  const scale = Math.min(2.6, Math.max(2, 1100 / cropWidth));

  const output = document.createElement('canvas');
  output.width = Math.max(1, Math.round(cropWidth * scale));
  output.height = Math.max(1, Math.round(cropHeight * scale));
  const context = output.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('献立セルを画像に変換できませんでした。');

  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, output.width, output.height);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, left, top, cropWidth, cropHeight, 0, 0, output.width, output.height);

  // 2回目は元画像の色と濃淡を維持し、異なる条件で認識結果を照合する。
  if (!enhance) return output;

  // 色付き背景・影の影響を抑え、文字のコントラストを上げる。
  const image = context.getImageData(0, 0, output.width, output.height);
  const pixels = image.data;
  for (let index = 0; index < pixels.length; index += 4) {
    const gray = pixels[index] * 0.299 + pixels[index + 1] * 0.587 + pixels[index + 2] * 0.114;
    const contrast = Math.max(0, Math.min(255, (gray - 118) * 1.38 + 128));
    const value = Math.round(contrast);
    pixels[index] = value;
    pixels[index + 1] = value;
    pixels[index + 2] = value;
  }
  context.putImageData(image, 0, 0);
  return output;
}

async function extractRows(
  canvas: HTMLCanvasElement,
  words: OcrWord[],
  selectedMonth: string,
  worker: OcrWorker,
  onProgress: (completed: number, total: number) => void,
) {
  const columns = getColumnBounds(canvas);
  const dateBands = detectDateRowBands(words, columns[0], columns[1], canvas.height);
  const horizontal = detectLines(canvas, 'horizontal');
  const fallbackBands: Array<[number, number]> = [];
  for (let index = 0; index < horizontal.length - 1; index += 1) {
    const top = horizontal[index], bottom = horizontal[index + 1];
    if (bottom - top >= 15 && bottom - top <= canvas.height * 0.16) fallbackBands.push([top, bottom]);
  }
  const bands: Array<{ top: number; bottom: number; month?: number; day?: number; confidence?: number }> =
    dateBands.length
      ? dateBands
      : fallbackBands.map(([top, bottom]) => ({ top, bottom }));

  const year = Number(selectedMonth.slice(0, 4));
  const targetMonth = Number(selectedMonth.slice(5, 7));
  const rows: CafeteriaMenuImportRow[] = [];
  const detectedMonths: number[] = [];
  let lowConfidence = 0;

  // 日付の読めた行だけに絞らず、日付欄の文字位置から検出した全行を処理する。
  for (let rowIndex = 0; rowIndex < bands.length; rowIndex += 1) {
    const band = bands[rowIndex];
    const { top, bottom } = band;
    const dateRegion = readRegion(words, columns[0], columns[1], top, bottom);
    let parsedDate = band.month && band.day
      ? { month: band.month, day: band.day }
      : parseMenuDate(dateRegion.text);
    let dateConfidence = band.confidence ?? dateRegion.confidence;

    // 全ページOCRで日付の数字が欠けたときは、その日付セルだけを切り出して再認識する。
    if (!parsedDate) {
      await worker.setParameters({
        tessedit_pageseg_mode: '7',
        tessedit_char_whitelist: '0123456789０１２３４５６７８９月日',
        preserve_interword_spaces: '0',
      });
      const dateCanvas = createCellOcrCanvas(canvas, columns[0], columns[1], top, bottom, false);
      const dateResult = await worker.recognize(dateCanvas);
      parsedDate = parseMenuDate(typeof dateResult.data.text === 'string' ? dateResult.data.text : '');
      dateConfidence = Number.isFinite(dateResult.data.confidence) ? Number(dateResult.data.confidence) : 0;
    }

    if (!parsedDate) {
      lowConfidence += 1;
      onProgress(rowIndex + 1, bands.length);
      continue;
    }

    const { month, day } = parsedDate;
    if (month >= 1 && month <= 12) detectedMonths.push(month);
    if (month !== targetMonth || day < 1 || day > 31) {
      onProgress(rowIndex + 1, bands.length);
      continue;
    }

    const allMenus = readRegion(words, columns[2], columns[7], top, bottom);
    const normalizedMenus = normalizeDigits(allMenus.text).replace(/[\s　]/g, '');
    const isClosed = /営業はありません|営業しておりません|本日休業|休業/.test(normalizedMenus);
    const isSpecialMenu = /特別メニュー/.test(normalizedMenus);
    const values: string[] = [];

    if (!isClosed && !isSpecialMenu) {
      for (let columnIndex = 0; columnIndex < 5; columnIndex += 1) {
        const x0 = columns[columnIndex + 2];
        const x1 = columns[columnIndex + 3];
        const enhancedCanvas = createCellOcrCanvas(canvas, x0, x1, top, bottom, true);
        const originalCanvas = createCellOcrCanvas(canvas, x0, x1, top, bottom, false);

        // 前処理画像と元画像を異なる文字領域モードで読み、文字列そのものも照合する。
        await worker.setParameters({
          tessedit_pageseg_mode: '6',
          tessedit_char_whitelist: '',
          preserve_interword_spaces: '0',
        });
        const primary = await worker.recognize(enhancedCanvas);
        const primaryText = normalizeMenuOcrText(typeof primary.data.text === 'string' ? primary.data.text : '');
        const primaryConfidence = Number.isFinite(primary.data.confidence) ? Number(primary.data.confidence) : 0;

        // セル内の複数行テキストには自動レイアウト解析（PSM 3）を使い、
        // PSM 6の結果と照合する。
        await worker.setParameters({
          tessedit_pageseg_mode: '3',
          tessedit_char_whitelist: '',
          preserve_interword_spaces: '0',
        });
        const secondary = await worker.recognize(originalCanvas);
        const secondaryText = normalizeMenuOcrText(typeof secondary.data.text === 'string' ? secondary.data.text : '');
        const secondaryConfidence = Number.isFinite(secondary.data.confidence) ? Number(secondary.data.confidence) : 0;

        const usePrimary = primaryConfidence >= secondaryConfidence;
        const bestText = usePrimary ? primaryText : secondaryText;
        const bestConfidence = Math.max(primaryConfidence, secondaryConfidence);
        const bothRecognized = Boolean(primaryText && secondaryText);
        const agreement = bothRecognized ? menuTextSimilarity(primaryText, secondaryText) : 0;
        const agreed = bothRecognized && agreement >= 0.66;
        const singleStrong = !bothRecognized && bestConfidence >= 88;

        // OCRの信頼度だけでは誤字を防げないため、2方式が一致した箇所を優先する。
        if (bestText && bestConfidence >= 62 && (agreed || singleStrong)) {
          values.push(bestText);
        } else {
          values.push('');
          if (primaryText || secondaryText) lowConfidence += 1;
        }
      }
      if (values.every(value => !value)) lowConfidence += 1;
    } else {
      values.push('', '', '', '', '');
      if (isSpecialMenu) lowConfidence += 1;
    }

    if (dateConfidence < 45) lowConfidence += 1;

    rows.push({
      service_date: String(year) + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0'),
      soka_lunch: isClosed || isSpecialMenu ? (isSpecialMenu ? '特別メニュー' : '') : values[0],
      healthy_lunch: isClosed || isSpecialMenu ? '' : values[1],
      snack_lunch: isClosed || isSpecialMenu ? '' : values[2],
      curry: isClosed || isSpecialMenu ? '' : values[3],
      noodles: isClosed || isSpecialMenu ? '' : values[4],
      is_closed: isClosed,
    });

    onProgress(rowIndex + 1, bands.length);
  }

  const unique = new Map<string, CafeteriaMenuImportRow>();
  for (const row of rows) unique.set(row.service_date, row);
  return {
    rows: [...unique.values()].sort((a, b) => a.service_date.localeCompare(b.service_date)),
    detectedMonths,
    lowConfidence,
  };
}


type PdfTextBox = {
  text: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
  centerX: number;
  centerY: number;
  height: number;
};
type PdfTextLine = {
  text: string;
  left: number;
  right: number;
  centerY: number;
  boxes: PdfTextBox[];
};

function pdfTextBoxes(items: unknown[], viewport: PdfViewport): PdfTextBox[] {
  const result: PdfTextBox[] = [];
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as PdfTextContentItem;
    if (typeof item.str !== 'string' || !item.str.trim() || !Array.isArray(item.transform) || item.transform.length < 6) continue;
    const x = Number(item.transform[4]);
    const y = Number(item.transform[5]);
    const width = Number(item.width || 0);
    const transformHeight = Math.hypot(Number(item.transform[2] || 0), Number(item.transform[3] || 0));
    const height = Math.max(Number(item.height || 0), transformHeight, 1);
    if (![x, y, width, height].every(Number.isFinite)) continue;

    const point = viewport.convertToViewportPoint(x, y);
    const scale = viewport.scale || 1;
    const xEnd = point[0] + width * scale;
    const top = point[1] - height * scale;
    const bottom = point[1];
    result.push({
      text: item.str,
      left: Math.min(point[0], xEnd),
      right: Math.max(point[0], xEnd),
      top,
      bottom,
      centerX: (point[0] + xEnd) / 2,
      centerY: (top + bottom) / 2,
      height: height * scale,
    });
  }
  return result;
}

function groupPdfTextLines(boxes: PdfTextBox[]): PdfTextLine[] {
  const sorted = [...boxes].sort((a, b) => a.centerY - b.centerY || a.left - b.left);
  const heights = sorted.map(box => box.height).sort((a, b) => a - b);
  const medianHeight = heights[Math.floor(heights.length / 2)] || 8;
  const tolerance = Math.max(2.4, Math.min(3.2, medianHeight * 0.36));
  const lines: PdfTextLine[] = [];

  for (const box of sorted) {
    let line = lines.find(candidate => Math.abs(candidate.centerY - box.centerY) <= tolerance);
    if (!line) {
      line = { text: '', left: box.left, right: box.right, centerY: box.centerY, boxes: [] };
      lines.push(line);
    }
    line.boxes.push(box);
    line.left = Math.min(line.left, box.left);
    line.right = Math.max(line.right, box.right);
    line.centerY = line.boxes.reduce((sum, item) => sum + item.centerY, 0) / line.boxes.length;
  }

  return lines
    .map(line => {
      const ordered = [...line.boxes].sort((a, b) => a.left - b.left);
      return { ...line, text: ordered.map(box => box.text).join('') };
    })
    .sort((a, b) => a.centerY - b.centerY);
}

function findPdfTextMatchCenter(line: PdfTextLine, pattern: RegExp): number | null {
  const ordered = [...line.boxes].sort((a, b) => a.left - b.left);
  const text = ordered.map(box => box.text).join('');
  const match = pattern.exec(text);
  if (!match) return null;

  // 見出しは5列とも同じ高さにあるため、行全体の中央ではなく、
  // 見出し文字に該当するPDFテキスト片だけの中央位置を使う。
  const start = match.index;
  const end = start + match[0].length;
  let offset = 0;
  const selected: PdfTextBox[] = [];
  for (const box of ordered) {
    const boxStart = offset;
    const boxEnd = offset + box.text.length;
    if (boxEnd > start && boxStart < end) selected.push(box);
    offset = boxEnd;
  }
  if (!selected.length) return null;
  return (Math.min(...selected.map(box => box.left)) + Math.max(...selected.map(box => box.right))) / 2;
}

function findPdfMenuColumnBounds(lines: PdfTextLine[], pageHeight: number): number[] | null {
  // Excelで作成された学食表の列見出しから、各メニュー列の中心を取得する。
  // 固定ピクセル比率ではなくPDF内の実際の文字座標を使うため、余白や倍率に左右されない。
  const headerAliases = [
    /レギュラー|創価ランチ/,
    /バランス|ヘルシーランチ/,
    /ボウル|スナックランチ/,
    /カレー/,
    /ヌードル|麺類/,
  ];
  const headerLines = lines.filter(line => line.centerY < 0.30 * pageHeight);
  const centers = headerAliases.map(alias => {
    const line = headerLines.find(candidate => alias.test(candidate.text));
    return line ? findPdfTextMatchCenter(line, alias) : null;
  });
  if (centers.some(center => center === null)) return null;

  const numeric = centers as number[];
  const gaps = numeric.slice(1).map((center, index) => center - numeric[index]);
  if (gaps.some(gap => !Number.isFinite(gap) || gap < 35 || gap > 180)) return null;
  const averageGap = gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length;
  if (gaps.some(gap => Math.abs(gap - averageGap) > averageGap * 0.16)) return null;

  const bounds = [
    numeric[0] - gaps[0] / 2,
    (numeric[0] + numeric[1]) / 2,
    (numeric[1] + numeric[2]) / 2,
    (numeric[2] + numeric[3]) / 2,
    (numeric[3] + numeric[4]) / 2,
    numeric[4] + gaps[3] / 2,
  ];
  return bounds.every((value, index) => Number.isFinite(value) && (index === 0 || value > bounds[index - 1]))
    ? bounds
    : null;
}

function cleanPdfMenuText(value: string): string {
  return value.normalize('NFKC')
    .replace(/おすすめ|大人気|新登場|期間限定|今月のおすすめ/g, '')
    .replace(/[|｜•·]+/g, '')
    .replace(/[\s\u3000]+/g, '')
    .trim()
    .slice(0, 100);
}

async function readPdfText(file: File): Promise<string> {
  if (!window.pdfjsLib) throw new Error('PDF読み取り機能を初期化できません。');
  const pdf = await window.pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), cMapUrl: PDFJS_CMAP_URL, cMapPacked: true }).promise;
  let text = '';
  for (let number = 1; number <= Math.min(5, pdf.numPages); number += 1) {
    const page = await pdf.getPage(number);
    const content = await page.getTextContent();
    text += groupPdfTextLines(pdfTextBoxes(content.items, page.getViewport({ scale: 1 }))).map(line => line.text).join('\n');
  }
  return text;
}

async function extractPdfTextRows(
  file: File,
  selectedMonth: string,
  onProgress: (message: string) => void,
): Promise<{ rows: CafeteriaMenuImportRow[]; detectedMonths: number[]; hasTableText: boolean }> {
  if (!window.pdfjsLib) throw new Error('PDF読み取り機能を初期化できません。');
  const pdf = await window.pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), cMapUrl: PDFJS_CMAP_URL, cMapPacked: true }).promise;
  if (pdf.numPages > 5) throw new Error('PDFは5ページ以内のファイルを選択してください。');

  const targetYear = Number(selectedMonth.slice(0, 4));
  const targetMonth = Number(selectedMonth.slice(5, 7));
  const extracted: CafeteriaMenuImportRow[] = [];
  const detectedMonths: number[] = [];
  let hasTableText = false;

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    onProgress('PDF内の文字・座標を解析中... ' + pageNumber + '/' + pdf.numPages + 'ページ');
    const page = await pdf.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const boxes = pdfTextBoxes(content.items, viewport);
    if (!boxes.length) continue;

    const lines = groupPdfTextLines(boxes);
    const columns = findPdfMenuColumnBounds(lines, viewport.height);
    if (!columns) continue;
    hasTableText = true;

    // 見出しは表の上部にあるため、本文の「カレー」等を列見出しと誤認しない。
    const headerLines = lines.filter(line => line.centerY < viewport.height * 0.15);
    const headerBottom = Math.max(...headerLines
      .filter(line => /レギュラー|創価ランチ|バランス|ヘルシーランチ|ボウル|スナックランチ|カレー|ヌードル|麺類/.test(line.text))
      .map(line => line.centerY));
    const anchors = lines
      .filter(line => line.centerY > headerBottom + 5)
      .map(line => ({ line, date: parseMenuDate(line.text) }))
      .filter((item): item is { line: PdfTextLine; date: { month: number; day: number } } => Boolean(item.date))
      .sort((a, b) => a.line.centerY - b.line.centerY);

    const uniqueAnchors: typeof anchors = [];
    for (const anchor of anchors) {
      const previous = uniqueAnchors[uniqueAnchors.length - 1];
      if (previous && Math.abs(previous.line.centerY - anchor.line.centerY) < 7) continue;
      uniqueAnchors.push(anchor);
    }
    if (!uniqueAnchors.length) continue;

    const gaps = uniqueAnchors.slice(1)
      .map((anchor, index) => anchor.line.centerY - uniqueAnchors[index].line.centerY)
      .filter(gap => gap >= 10 && gap <= viewport.height * 0.15)
      .sort((a, b) => a - b);
    const typicalGap = gaps.length ? gaps[Math.floor(gaps.length / 2)] : viewport.height * 0.032;

    for (let rowIndex = 0; rowIndex < uniqueAnchors.length; rowIndex += 1) {
      const anchor = uniqueAnchors[rowIndex];
      const previous = uniqueAnchors[rowIndex - 1];
      const next = uniqueAnchors[rowIndex + 1];
      const top = previous
        ? (previous.line.centerY + anchor.line.centerY) / 2
        : anchor.line.centerY - typicalGap / 2;
      const bottom = next
        ? (anchor.line.centerY + next.line.centerY) / 2
        : anchor.line.centerY + typicalGap / 2;

      detectedMonths.push(anchor.date.month);
      if (anchor.date.month !== targetMonth || anchor.date.day < 1 || anchor.date.day > 31) continue;

      const rowBoxes = boxes.filter(box =>
        box.centerY >= top - 1
        && box.centerY <= bottom + 1
        && box.centerX >= columns[0]
        && box.centerX <= columns[5]
      );
      const combinedRowText = rowBoxes.map(box => box.text).join('');
      const isClosed = /営業はありません|営業しておりません|本日休業|休業/.test(combinedRowText);
      const isSpecialMenu = /特別メニュー/.test(combinedRowText);

      const values = columns.slice(0, 5).map((left, columnIndex) => {
        if (isClosed || isSpecialMenu) return '';
        const right = columns[columnIndex + 1];
        const cellText = rowBoxes
          .filter(box => box.centerX >= left && box.centerX < right)
          .sort((a, b) => a.centerY - b.centerY || a.left - b.left)
          .map(box => box.text)
          .join('');
        return cleanPdfMenuText(cellText);
      });

      extracted.push({
        service_date: String(targetYear) + '-' + String(anchor.date.month).padStart(2, '0') + '-' + String(anchor.date.day).padStart(2, '0'),
        soka_lunch: isSpecialMenu ? '特別メニュー' : values[0],
        healthy_lunch: values[1],
        snack_lunch: values[2],
        curry: values[3],
        noodles: values[4],
        is_closed: isClosed,
      });
    }
  }

  const unique = new Map<string, CafeteriaMenuImportRow>();
  for (const row of extracted) unique.set(row.service_date, row);
  return {
    rows: [...unique.values()].sort((a, b) => a.service_date.localeCompare(b.service_date)),
    detectedMonths,
    hasTableText,
  };
}

const MENU_FIELDS = [
  { key: 'soka_lunch', label: '創価ランチ' },
  { key: 'healthy_lunch', label: 'ヘルシーランチ' },
  { key: 'snack_lunch', label: 'スナックランチ' },
  { key: 'curry', label: 'カレー' },
  { key: 'noodles', label: '麺類' },
] as const;

export default function CafeteriaMenuImport({ selectedMonth, monthLoading, onMonthDetected, onApply }: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [rows, setRows] = useState<CafeteriaMenuImportRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [applied, setApplied] = useState(false);
  const [switched, setSwitched] = useState('');

  const updateRow = (index: number, patch: Partial<CafeteriaMenuImportRow>) => {
    setRows(current => current.map((row, rowIndex) => rowIndex === index ? { ...row, ...patch } : row));
    setApplied(false);
  };

  const handleAnalyze = async () => {
    if (!file) { setError('PDFまたは写真を選択してください。'); return; }
    if (!/^\d{4}-\d{2}$/.test(selectedMonth)) { setError('先に対象年月を選択してください。'); return; }
    if (file.size > 15 * 1024 * 1024) { setError('ファイルは15MB以内にしてください。'); return; }
    const isPdfFile = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    if (!isPdfFile && !file.type.startsWith('image/')) { setError('PDF・画像ファイルを選択してください。'); return; }

    setLoading(true); setRows([]); setError(''); setWarning(''); setApplied(false); setSwitched('');
    let worker: OcrWorker | null = null;
    try {
      let extracted: CafeteriaMenuImportRow[] = [];
      let detectedMonths: number[] = [];
      let lowConfidence = 0;
      let directPdfTextUsed = false;
      let month = selectedMonth;
      // Follow the dates printed on the sheet, so nobody has to switch the month by hand.
      const followSheetMonth = (text: string) => {
        const found = dominantMenuMonth(text);
        if (!found || found === Number(month.slice(5, 7))) return;
        month = menuMonthValue(found, new Date());
        onMonthDetected(month);
        setSwitched('PDF・写真の日付に合わせて、対象月を' + Number(month.slice(0, 4)) + '年' + found + '月に切り替えました。');
      };

      if (isPdfFile) {
        // Excel等から出力された通常のPDFは、文字と座標を直接読む。
        // 文字レイヤーがないスキャンPDFだけ、従来の日本語OCRへフォールバックする。
        setProgress('PDF内の文字・列位置を直接解析しています...');
        await loadPdfLibrary();
        followSheetMonth(await readPdfText(file));
        const direct = await extractPdfTextRows(file, month, message => setProgress(message));
        extracted.push(...direct.rows);
        detectedMonths.push(...direct.detectedMonths);
        directPdfTextUsed = direct.rows.length > 0;

        if (!directPdfTextUsed && direct.detectedMonths.length > 0) {
          const months = [...new Set(direct.detectedMonths)].map(month => month + '月').join('・');
          throw new Error('PDF内の日付は' + months + 'でした。対象年月を合わせてから再度読み取ってください。');
        }

        if (!directPdfTextUsed) {
          setProgress('文字データがないPDFです。日本語OCRに切り替えています...');
          await loadOcrLibraries();
        }
      } else {
        await loadOcrLibraries();
      }

      if (!directPdfTextUsed) {
        const canvases = isPdfFile
          ? await createPdfCanvases(file)
          : [await createImageCanvas(file)];
        if (!canvases.length) throw new Error('画像ページがありません。');

        setProgress('日本語OCRを準備しています（初回は辞書の取得が必要です）...');
        worker = await window.Tesseract!.createWorker('jpn', 1, {
          workerPath: TESSERACT_WORKER_URL,
          corePath: TESSERACT_CORE_URL,
          langPath: JAPANESE_DATA_URL,
          logger: message => {
            if (message.status === 'recognizing text') setProgress('日本語を読み取り中... ' + Math.round((message.progress || 0) * 100) + '%');
          },
        });

        for (let index = 0; index < canvases.length; index += 1) {
          setProgress('日付と表の位置を検出中... ' + (index + 1) + '/' + canvases.length + 'ページ');
          await worker.setParameters({ tessedit_pageseg_mode: '11', preserve_interword_spaces: '1' });
          const result = await worker.recognize(canvases[index]);
          if (index === 0) followSheetMonth((result.data.words || []).map(word => word.text).join(''));
          const page = await extractRows(
            canvases[index],
            result.data.words || [],
            month,
            worker,
            (completed, total) => setProgress('献立名を2方式で照合中... ' + completed + '/' + total + '日分'),
          );
          extracted.push(...page.rows);
          detectedMonths.push(...page.detectedMonths);
          lowConfidence += page.lowConfidence;
        }
      }

      const unique = new Map<string, CafeteriaMenuImportRow>();
      for (const row of extracted) unique.set(row.service_date, row);
      const finalRows = [...unique.values()].sort((a, b) => a.service_date.localeCompare(b.service_date));
      if (!finalRows.length) {
        const months = [...new Set(detectedMonths)].map(month => month + '月').join('・');
        if (months) {
          throw new Error('PDF・写真から' + months + 'の日付を検出しました。対象年月を合わせてから再度読み取ってください。');
        }
        throw new Error('日付欄を読み取れませんでした。PDFに文字情報がない場合は、表全体が入ったPDFまたは画像を選び直してください。');
      }
      setRows(finalRows);
      setWarning(lowConfidence > 0
        ? 'OCRの読み取り結果が一致しない箇所が' + lowConfidence + '件あります。空欄や文字を確認・修正してください。'
        : directPdfTextUsed
          ? 'PDF内の文字データと列の座標から直接抽出しました。OCRは使用していません。空欄は元のPDFでもメニュー記載がないセルです。'
          : '読み取り結果を確認してください。表に載っていない日付は変更されません。');
      setProgress(directPdfTextUsed
        ? finalRows.length + '日分をPDFの文字データから直接読み取りました。'
        : finalRows.length + '日分を読み取りました。');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '読み取りに失敗しました。');
      setProgress('');
    } finally {
      if (worker) await worker.terminate().catch(() => undefined);
      setLoading(false);
    }
  };

  return (
    <section className="rounded-2xl border border-cyan-500/25 bg-slate-950/70 p-4 sm:p-5 space-y-4">
      <div className="flex items-start gap-3">
        <div className="rounded-xl bg-cyan-500/10 p-2.5 text-cyan-300"><ScanText size={21} /></div>
        <div className="min-w-0 flex-1">
          <h3 className="font-black text-white">PDF・写真から献立を自動入力</h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">文字情報を含むPDFは、OCRを使わずPDF内の文字と座標から5列を直接抽出します。スキャンPDFや写真だけ日本語OCRを使用します。空欄を勝手に補完せず、元の表の配置を保って確認・修正してから反映できます。</p>
        </div>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="min-w-0 flex-1 text-xs font-bold text-slate-300">
          献立表ファイル（PDF・写真／15MB以内）
          <input
            type="file"
            accept="application/pdf,image/*"
            onChange={event => { setFile(event.target.files?.[0] || null); setRows([]); setError(''); setWarning(''); setApplied(false); }}
            className="mt-2 block w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-3 text-xs text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-700 file:px-3 file:py-2 file:text-xs file:font-bold file:text-white"
          />
          {file && <span className="mt-1 block truncate text-[11px] font-normal text-slate-500">{file.name}</span>}
        </label>
        <button type="button" onClick={handleAnalyze} disabled={!file || loading} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-cyan-600 px-5 py-3 text-xs font-black text-white hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-50">
          {loading ? <Loader2 size={15} className="animate-spin" /> : <ScanText size={15} />}
          {loading ? '読み取り中...' : '自動読み取り'}
        </button>
      </div>
      <p className="text-[11px] leading-relaxed text-slate-500">ファイルはこのブラウザ内で処理され、CampusSyncやSupabaseにはアップロード・保存されません。初回のみ日本語OCR用データを外部配信元から取得します。</p>
      {progress && <div className="flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-xs text-cyan-200">{loading && <Loader2 size={14} className="animate-spin" />}{progress}</div>}
      {switched && <div role="status" className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3 py-2.5 text-xs text-cyan-200">{switched}</div>}
      {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-xs leading-relaxed text-red-300"><AlertCircle size={15} className="mt-0.5 shrink-0" />{error}</div>}
      {warning && rows.length > 0 && <div className="flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2.5 text-xs leading-relaxed text-amber-200"><AlertCircle size={15} className="mt-0.5 shrink-0" />{warning}</div>}
      {rows.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-black text-white">読み取り結果の確認</p>
              <p className="mt-1 text-[11px] text-slate-400">{rows.length}日分・{rows.filter(row => row.is_closed).length}日休業。必要な箇所はその場で修正できます。</p>
            </div>
            <button type="button" onClick={() => { setRows([]); setWarning(''); setApplied(false); }} className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-2 text-[11px] font-bold text-slate-400 hover:text-white"><X size={13} />閉じる</button>
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-800">
            <table className="min-w-[1120px] w-full border-collapse text-left">
              <thead className="sticky top-0 bg-slate-900">
                <tr className="text-[11px] text-slate-300">
                  <th className="w-32 border-b border-slate-800 px-3 py-3">日付</th>
                  {MENU_FIELDS.map(field => <th key={field.key} className="min-w-48 border-b border-slate-800 px-3 py-3">{field.label}</th>)}
                  <th className="w-24 border-b border-slate-800 px-3 py-3">営業</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr key={row.service_date + '-' + index} className="border-b border-slate-800/80 align-top">
                    <td className="px-2 py-2">
                      <input type="date" value={row.service_date} min={selectedMonth + '-01'} max={selectedMonth + '-31'} onChange={event => updateRow(index, { service_date: event.target.value })} className="w-32 rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-[11px] text-white" aria-label="献立日付" />
                    </td>
                    {MENU_FIELDS.map(field => (
                      <td key={field.key} className="px-2 py-2">
                        <input type="text" value={row[field.key]} disabled={row.is_closed} onChange={event => updateRow(index, { [field.key]: event.target.value } as Partial<CafeteriaMenuImportRow>)} placeholder="読み取れなかった場合は入力" aria-label={row.service_date + ' ' + field.label} className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white placeholder:text-slate-600 disabled:opacity-40" />
                      </td>
                    ))}
                    <td className="px-3 py-2"><label className="flex items-center gap-2 text-[11px] font-bold text-slate-300"><input type="checkbox" checked={row.is_closed} onChange={event => updateRow(index, { is_closed: event.target.checked })} />休業</label></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[11px] text-slate-500">反映後も、月間献立表の一括保存を押すまではデータベースに保存されません。</p>
            <button
              type="button"
              onClick={() => {
                const validRows = rows.filter(row => row.service_date.startsWith(selectedMonth + '-'));
                if (!validRows.length) { setError('対象年月に一致する日付がありません。日付を確認してください。'); return; }
                onApply(validRows); setApplied(true); setError('');
              }}
              disabled={applied || monthLoading || rows.some(row => !row.service_date.startsWith(selectedMonth + '-'))}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-xs font-black text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {applied ? <CheckCircle2 size={15} /> : <Plus size={15} />}
              {applied ? '月間表に反映済み' : '確認した献立を月間表に反映'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
