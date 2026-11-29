import { preprocessReceiptImage } from './imagePreprocessor';
import { extractWithGeminiVision } from './geminiEngine';
import { parseMandiReceiptText } from './mandiParser';
import type { ExtractedReceiptData } from './types';

function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(
        new Error(
          `${label} timed out after ${timeoutMs / 1000} seconds.`
        )
      );
    }, timeoutMs);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

async function runTesseractOCR(
  processedBuffer: Buffer,
  cleanBuffer?: Buffer
): Promise<ExtractedReceiptData> {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng');
  try {
    const primary = await worker.recognize(processedBuffer);
    const primaryText = primary?.data?.text || '';
    const primaryConf = Number(primary?.data?.confidence ?? 0);
    const primaryParsed = parseMandiReceiptText(primaryText, primaryConf);

    const hasPrimaryAmount = primaryParsed.net_amount !== null || primaryParsed.gross_amount !== null;
    if (cleanBuffer && (!hasPrimaryAmount || !primaryParsed.commodity || primaryText.trim().length < 25)) {
      const secondary = await worker.recognize(cleanBuffer);
      const secondaryText = secondary?.data?.text || '';
      const secondaryConf = Number(secondary?.data?.confidence ?? 0);
      const secondaryParsed = parseMandiReceiptText(secondaryText, secondaryConf);

      const primaryScore =
        (hasPrimaryAmount ? 3 : 0) +
        (primaryParsed.commodity ? 2 : 0) +
        Object.keys(primaryParsed.field_confidences || {}).length +
        primaryParsed.confidence / 100;
      const hasSecondaryAmount = secondaryParsed.net_amount !== null || secondaryParsed.gross_amount !== null;
      const secondaryScore =
        (hasSecondaryAmount ? 3 : 0) +
        (secondaryParsed.commodity ? 2 : 0) +
        Object.keys(secondaryParsed.field_confidences || {}).length +
        secondaryParsed.confidence / 100;

      if (secondaryScore > primaryScore) {
        return secondaryParsed;
      }
    }

    return primaryParsed;
  } finally {
    await worker.terminate();
  }
}

function calculateFinalConfidence(
  data: ExtractedReceiptData,
  qualityScore: number
): number {
  let confidence = Math.min(
    100,
    Math.max(0, Number(data.confidence) || 0)
  );

  const fieldConfidences =
    data.field_confidences || {};

  const values = Object.values(
    fieldConfidences
  ).filter(
    (fieldValue) =>
      typeof fieldValue === 'number' &&
      Number.isFinite(fieldValue)
  );

  if (values.length > 0) {
    const average =
      values.reduce(
        (sum, fieldValue) =>
          sum + fieldValue,
        0
      ) / values.length;

    confidence = Math.round(
      confidence * 0.55 +
        average * 0.45
    );
  }

  /*
   * Apply image quality to the final confidence.
   *
   * qualityScore is normally between 0.2 and 1.0.
   */
  confidence = Math.round(
    confidence *
      Math.max(
        0.2,
        Math.min(1, qualityScore)
      )
  );

  return Math.min(
    100,
    Math.max(0, confidence)
  );
}

export async function processReceiptPipeline(
  imageBuffer: Buffer,
  originalMimeType: string = 'image/jpeg'
): Promise<{
  status:
    | 'CONFIDENT'
    | 'NEEDS_REVIEW'
    | 'POOR_QUALITY';

  data: ExtractedReceiptData;
}> {
  console.log(
    '[OCR Pipeline] ===== START ====='
  );

  // ==================================================
  // VALIDATE INPUT
  // ==================================================

  if (
    !imageBuffer ||
    imageBuffer.length === 0
  ) {
    throw new Error(
      'Receipt image is empty.'
    );
  }

  console.log(
    `[OCR Pipeline] Image size: ${imageBuffer.length} bytes`
  );

  // ==================================================
  // STEP 1 — IMAGE PREPROCESSING
  // ==================================================

  console.log(
    '[OCR Pipeline] Step 1: preprocessing...'
  );

  const {
    processedBuffer,
    cleanBuffer,
    qualityScore,
    warnings,
  } = await withTimeout(
    preprocessReceiptImage(
      imageBuffer
    ),
    10_000,
    'Image preprocessing'
  );

  console.log(
    `[OCR Pipeline] Preprocessing complete. Quality: ${qualityScore}`
  );

  if (warnings.length > 0) {
    console.log(
      '[OCR Pipeline] Image warnings:',
      warnings
    );
  }

  // ==================================================
  // STEP 2 — OCR EXTRACTION (Gemini Vision -> Tesseract fallback)
  // ==================================================

  const hasGeminiKey = Boolean(
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.GOOGLE_GENAI_API_KEY
  );

  let extractedData: ExtractedReceiptData;

  if (hasGeminiKey) {
    console.log(
      '[OCR Pipeline] Step 2: sending receipt to Gemini Vision...'
    );
    try {
      extractedData =
        await extractWithGeminiVision(
          imageBuffer,
          originalMimeType
        );
      console.log(
        '[OCR Pipeline] Gemini extraction successful.'
      );
    } catch (error) {
      console.warn(
        '[OCR Pipeline] Gemini failed, falling back to local Tesseract OCR:',
        error
      );
      extractedData = await withTimeout(
        runTesseractOCR(processedBuffer, cleanBuffer),
        25_000,
        'Tesseract OCR'
      );
    }
  } else {
    console.log(
      '[OCR Pipeline] No Gemini API key configured; using local Tesseract OCR fallback.'
    );
    extractedData = await withTimeout(
      runTesseractOCR(processedBuffer, cleanBuffer),
      25_000,
      'Tesseract OCR'
    );
  }

  // ==================================================
  // STEP 4 — FINAL CONFIDENCE
  // ==================================================

  console.log(
    '[OCR Pipeline] Step 3: calculating confidence...'
  );

  extractedData.confidence =
    calculateFinalConfidence(
      extractedData,
      qualityScore
    );

  // ==================================================
  // STEP 5 — QUALITY WARNINGS
  // ==================================================

  if (
    !extractedData.quality_warnings
  ) {
    extractedData.quality_warnings =
      [];
  }

  if (warnings.length > 0) {
    extractedData.quality_warnings.push(
      ...warnings
    );
  }

  /*
   * Remove duplicate warnings.
   */
  extractedData.quality_warnings = [
    ...new Set(
      extractedData.quality_warnings
    ),
  ];

  // ==================================================
  // STEP 6 — DETERMINE STATUS
  // ==================================================

  const hasAmount =
    extractedData.net_amount !== null ||
    extractedData.gross_amount !== null;
  const hasCommodity = Boolean(
    extractedData.commodity && String(extractedData.commodity).trim()
  );
  const hasReadableText = Boolean(
    extractedData.raw_text && extractedData.raw_text.trim().length >= 25
  );

  let status:
    | 'CONFIDENT'
    | 'NEEDS_REVIEW'
    | 'POOR_QUALITY' =
    'NEEDS_REVIEW';

  if (
    extractedData.confidence >= 80 &&
    (extractedData.math_verified === true || (hasAmount && hasCommodity))
  ) {
    status = 'CONFIDENT';
  } else if (
    extractedData.confidence < 45 &&
    !hasAmount &&
    !hasCommodity &&
    !hasReadableText
  ) {
    status = 'POOR_QUALITY';
  }

  /*
   * Otherwise:
   * NEEDS_REVIEW
   */

  // ==================================================
  // LOG FINAL RESULT
  // ==================================================

  console.log(
    `[OCR Pipeline] Final confidence: ${extractedData.confidence}`
  );

  console.log(
    `[OCR Pipeline] Math verified: ${extractedData.math_verified}`
  );

  console.log(
    `[OCR Pipeline] Status: ${status}`
  );

  console.log(
    `[OCR Pipeline] Engine: ${extractedData.engine_used}`
  );

  console.log(
    '[OCR Pipeline] ===== END ====='
  );

  // ==================================================
  // RETURN RESULT
  // ==================================================

  return {
    status,
    data: extractedData,
  };
}