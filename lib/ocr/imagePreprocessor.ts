import sharp from 'sharp';

export interface PreprocessingResult {
  processedBuffer: Buffer;
  cleanBuffer: Buffer;
  mimeType: string;
  width: number;
  height: number;
  qualityScore: number;
  warnings: string[];
}

export async function preprocessReceiptImage(
  imageBuffer: Buffer
): Promise<PreprocessingResult> {
  if (!imageBuffer || imageBuffer.length === 0) {
    throw new Error('Empty image buffer.');
  }

  const warnings: string[] = [];

  console.log('[Image Preprocessor] Reading image metadata...');

  const metadata = await sharp(imageBuffer).metadata();

  if (!metadata.width || !metadata.height) {
    throw new Error(
      'Unable to read image dimensions. Invalid image file.'
    );
  }

  const originalWidth = metadata.width;
  const originalHeight = metadata.height;

  console.log(
    `[Image Preprocessor] Original dimensions: ${originalWidth}x${originalHeight}`
  );

  let qualityScore = 1;

  if (originalWidth < 300 || originalHeight < 300) {
    qualityScore -= 0.25;

    warnings.push(
      'Low image resolution may reduce OCR accuracy.'
    );
  }

  if (originalWidth < 180 || originalHeight < 180) {
    qualityScore -= 0.25;

    warnings.push(
      'Very low resolution. Please upload a clearer receipt photo.'
    );
  }

  let basePipeline = sharp(imageBuffer).rotate();

  /*
   * Upscale small/medium receipts so Tesseract sees crisp ~1400px+ characters.
   */
  if (originalWidth < 1200) {
    const scale = Math.min(3, Math.max(1.5, Math.ceil(1400 / originalWidth)));
    basePipeline = basePipeline.resize({
      width: Math.round(originalWidth * scale),
      height: Math.round(originalHeight * scale),
      fit: 'inside',
      kernel: sharp.kernel.lanczos3,
    });
  } else if (
    originalWidth > 2400 ||
    originalHeight > 2400
  ) {
    basePipeline = basePipeline.resize({
      width: 2200,
      height: 2200,
      fit: 'inside',
      withoutEnlargement: true,
    });
  }

  console.log(
    '[Image Preprocessor] Enhancing image for local OCR...'
  );

  const cleanBuffer = await basePipeline
    .clone()
    .grayscale()
    .png()
    .toBuffer();

  const processedBuffer = await basePipeline
    .grayscale()
    .normalise()
    .sharpen({
      sigma: 1,
      m1: 0.8,
      m2: 2,
    })
    .png()
    .toBuffer();

  console.log(
    `[Image Preprocessor] Processed image size: ${processedBuffer.length} bytes`
  );

  return {
    processedBuffer,
    cleanBuffer,
    mimeType: 'image/png',
    width: originalWidth,
    height: originalHeight,
    qualityScore: Math.max(
      0.2,
      Math.min(1, qualityScore)
    ),
    warnings,
  };
}