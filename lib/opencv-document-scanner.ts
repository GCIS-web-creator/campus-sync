import { orderDocumentCorners, type DocumentPoint } from '@/lib/document-scanner';

type OpenCvMat = {
  rows: number;
  data32S: Int32Array;
  delete: () => void;
};
type OpenCvMatVector = {
  size: () => number;
  get: (index: number) => OpenCvMat;
  delete: () => void;
};
type OpenCvApi = {
  Mat: new () => OpenCvMat;
  MatVector: new () => OpenCvMatVector;
  Size: new (width: number, height: number) => unknown;
  imread: (canvas: HTMLCanvasElement) => OpenCvMat;
  cvtColor: (source: OpenCvMat, destination: OpenCvMat, code: number) => void;
  GaussianBlur: (source: OpenCvMat, destination: OpenCvMat, size: unknown, sigmaX: number, sigmaY: number, borderType: number) => void;
  Canny: (source: OpenCvMat, destination: OpenCvMat, threshold1: number, threshold2: number) => void;
  findContours: (image: OpenCvMat, contours: OpenCvMatVector, hierarchy: OpenCvMat, mode: number, method: number) => void;
  arcLength: (curve: OpenCvMat, closed: boolean) => number;
  approxPolyDP: (curve: OpenCvMat, approximation: OpenCvMat, epsilon: number, closed: boolean) => void;
  contourArea: (contour: OpenCvMat) => number;
  isContourConvex: (contour: OpenCvMat) => boolean;
  COLOR_RGBA2GRAY: number;
  BORDER_DEFAULT: number;
  RETR_LIST: number;
  CHAIN_APPROX_SIMPLE: number;
};

let openCvPromise: Promise<OpenCvApi> | null = null;

async function loadOpenCv(): Promise<OpenCvApi> {
  if (!openCvPromise) {
    openCvPromise = import('@techstark/opencv-js')
      .then(async module => {
        const cv = await Promise.resolve(module.default);
        if (!cv || typeof cv.Mat !== 'function') {
          throw new Error('OpenCVの初期化に失敗しました。');
        }
        return cv as unknown as OpenCvApi;
      })
      .catch(error => {
        openCvPromise = null;
        throw error;
      });
  }
  return openCvPromise;
}

/**
 * Detects a page-like quadrilateral with OpenCV.js.
 * The large WASM-backed module is loaded only when the scanner is opened.
 * The caller should keep its existing detector as a fallback.
 */
export async function detectDocumentCornersWithOpenCv(
  canvas: HTMLCanvasElement,
): Promise<DocumentPoint[] | null> {
  if (canvas.width < 3 || canvas.height < 3) return null;
  const cv = await loadOpenCv();

  const resizeScale = Math.min(1, 1100 / Math.max(canvas.width, canvas.height));
  let workingCanvas = canvas;
  if (resizeScale < 1) {
    workingCanvas = document.createElement('canvas');
    workingCanvas.width = Math.max(3, Math.round(canvas.width * resizeScale));
    workingCanvas.height = Math.max(3, Math.round(canvas.height * resizeScale));
    const context = workingCanvas.getContext('2d', { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(canvas, 0, 0, workingCanvas.width, workingCanvas.height);
  }

  let source: OpenCvMat | null = null;
  let gray: OpenCvMat | null = null;
  let blurred: OpenCvMat | null = null;
  let edges: OpenCvMat | null = null;
  let hierarchy: OpenCvMat | null = null;
  let contours: OpenCvMatVector | null = null;

  try {
    source = cv.imread(workingCanvas);
    gray = new cv.Mat();
    blurred = new cv.Mat();
    edges = new cv.Mat();
    hierarchy = new cv.Mat();
    contours = new cv.MatVector();

    cv.cvtColor(source, gray, cv.COLOR_RGBA2GRAY);
    cv.GaussianBlur(gray, blurred, new cv.Size(5, 5), 0, 0, cv.BORDER_DEFAULT);
    cv.Canny(blurred, edges, 55, 160);
    cv.findContours(edges, contours, hierarchy, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);

    const imageArea = workingCanvas.width * workingCanvas.height;
    const candidates: Array<{ area: number; points: DocumentPoint[] }> = [];
    for (let index = 0; index < contours.size(); index += 1) {
      const contour = contours.get(index);
      const approximation = new cv.Mat();
      try {
        const perimeter = cv.arcLength(contour, true);
        if (perimeter <= 0) continue;
        cv.approxPolyDP(contour, approximation, perimeter * 0.02, true);
        if (approximation.rows !== 4 || !cv.isContourConvex(approximation)) continue;

        const area = Math.abs(cv.contourArea(approximation));
        if (area < imageArea * 0.08 || area > imageArea * 0.996) continue;
        const values = approximation.data32S;
        if (!values || values.length < 8) continue;
        const points = [0, 1, 2, 3].map(index => ({
          x: values[index * 2],
          y: values[index * 2 + 1],
        }));
        const ordered = orderDocumentCorners(points);
        if (ordered) candidates.push({ area, points: ordered });
      } finally {
        approximation.delete();
        contour.delete();
      }
    }

    candidates.sort((a, b) => b.area - a.area);
    const best = candidates[0];
    if (!best) return null;

    const scaleX = canvas.width / workingCanvas.width;
    const scaleY = canvas.height / workingCanvas.height;
    return best.points.map(point => ({
      x: Math.max(0, Math.min(canvas.width - 1, point.x * scaleX)),
      y: Math.max(0, Math.min(canvas.height - 1, point.y * scaleY)),
    }));
  } finally {
    contours?.delete();
    hierarchy?.delete();
    edges?.delete();
    blurred?.delete();
    gray?.delete();
    source?.delete();
  }
}
