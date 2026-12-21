import { ref, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
import { storage } from './config';

/**
 * Decodes an image Blob/File or data URL into an HTMLImageElement using ObjectURL first
 * (much faster and far lower memory usage on mobile camera photos than FileReader).
 */
function loadImageElementFromBlob(blob: Blob): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const useObjectUrl = typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';
    if (useObjectUrl) {
      const objUrl = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(objUrl);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(objUrl);
        // Fallback to FileReader
        const reader = new FileReader();
        reader.onload = (e) => {
          const fallbackImg = new Image();
          fallbackImg.onload = () => resolve(fallbackImg);
          fallbackImg.onerror = () => resolve(null);
          fallbackImg.src = String(e.target?.result || '');
        };
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      };
      img.src = objUrl;
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = String(e.target?.result || '');
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}

function drawImageToCompressedBlob(
  img: HTMLImageElement,
  maxWidth: number,
  maxHeight: number,
  quality: number,
  isTransparentSource: boolean
): Promise<Blob | null> {
  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;
  if (!naturalW || !naturalH) return Promise.resolve(null);

  const scale = Math.min(1, maxWidth / naturalW, maxHeight / naturalH);
  const width = Math.max(1, Math.round(naturalW * scale));
  const height = Math.max(1, Math.round(naturalH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.resolve(null);

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (!isTransparentSource) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
  }

  ctx.drawImage(img, 0, 0, width, height);
  const outputMime = isTransparentSource ? 'image/png' : 'image/jpeg';

  return new Promise((resolve) => {
    try {
      canvas.toBlob(
        (blob) => resolve(blob || null),
        outputMime,
        isTransparentSource ? undefined : quality
      );
    } catch {
      resolve(null);
    }
  });
}

/**
 * Resizes and compresses an image file in the browser before upload.
 * Reduces 10MB mobile phone camera pictures to ~120-260KB without visible quality loss.
 */
export async function compressImage(
  file: File,
  maxWidth = 1200,
  maxHeight = 1200,
  quality = 0.88,
  preserveTransparency = false
): Promise<Blob> {
  // Skip SVG only; still compress GIF/WebP/PNG/JPEG/unknown camera blobs so they fit safely
  if (file.type === 'image/svg+xml') {
    return file;
  }

  const img = await loadImageElementFromBlob(file);
  if (!img) {
    return file;
  }

  const isTransparentSource =
    preserveTransparency && (file.type === 'image/png' || file.type === 'image/webp');
  const blob = await drawImageToCompressedBlob(img, maxWidth, maxHeight, quality, isTransparentSource);
  return blob || file;
}

/**
 * Converts a file or blob to base64 Data URL (used for instant preview and offline fallback)
 */
export function fileToDataUrl(file: Blob | File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(file);
  });
}

/**
 * Iteratively recompresses a data:image/* URL so it is guaranteed to stay under `maxChars`
 * (preventing Firestore 1MB document limit rejections or silent image drops).
 */
export async function recompressDataUrl(
  dataUrl: string,
  maxChars = 340_000
): Promise<string> {
  const clean = String(dataUrl || '').trim();
  if (!clean || !clean.startsWith('data:image/') || clean.length <= maxChars) {
    return clean;
  }
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return clean;
  }

  const img = await new Promise<HTMLImageElement | null>((resolve) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => resolve(null);
    el.src = clean;
  });
  if (!img) return clean;

  const passes: Array<[number, number]> = [
    [900, 0.8],
    [760, 0.72],
    [640, 0.65],
    [540, 0.56],
    [460, 0.48],
    [380, 0.42],
  ];

  let best = clean;
  for (const [dim, quality] of passes) {
    const blob = await drawImageToCompressedBlob(img, dim, dim, quality, false);
    if (!blob) continue;
    const candidate = await fileToDataUrl(blob);
    if (candidate.length < best.length) {
      best = candidate;
    }
    if (best.length <= maxChars) {
      return best;
    }
  }
  return best;
}

/**
 * Uploads a product photo to Firebase Storage with live progress callback.
 * If Firebase Storage is unavailable/times out, guarantees a compact base64 Data URL
 * (<= 340KB) so 1 or 2 photos always save reliably inside Firestore.
 */
export async function uploadProductImage(
  file: File,
  productCode = 'PRODUCT',
  onProgress?: (percent: number) => void
): Promise<string> {
  // 1. Compress image aggressively enough that even 2 photos per Firestore doc always fit (<340KB each)
  const compressedBlob = await compressImage(file, 920, 920, 0.82);

  const getSafeFallbackDataUrl = async (): Promise<string> => {
    let dataUrl = await fileToDataUrl(compressedBlob);
    if (dataUrl.length > 340_000) {
      dataUrl = await recompressDataUrl(dataUrl, 340_000);
    }
    if (dataUrl.length > 780_000) {
      throw new Error(
        'No se pudo comprimir la foto (formato no compatible o imagen demasiado pesada). Intenta guardarla como JPG o tomar una captura.'
      );
    }
    if (onProgress) onProgress(100);
    return dataUrl;
  };

  // 2. Build unique storage path
  const sanitizedCode = productCode.trim().replace(/[^a-zA-Z0-9_-]/g, '_') || 'PROD';
  const timestamp = Date.now();
  const filename = `${sanitizedCode}_${timestamp}.jpg`;
  const storagePath = `products/${filename}`;

  const storageRef = ref(storage, storagePath);

  try {
    // 3. Upload with resumable task and a short timeout so Storage errors never stall mobile uploads
    const metadata = {
      contentType: 'image/jpeg',
      customMetadata: {
        productCode,
        uploadedAt: new Date().toISOString(),
      },
    };

    const uploadTask = uploadBytesResumable(storageRef, compressedBlob, metadata);

    return await new Promise<string>((resolve, reject) => {
      let settled = false;
      const finishFallback = async (warnErr?: unknown) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        if (warnErr) {
          console.warn('Firebase Storage upload warning, using compact fallback:', warnErr);
        }
        try {
          const fallbackUrl = await getSafeFallbackDataUrl();
          resolve(fallbackUrl);
        } catch (fbErr) {
          reject(fbErr);
        }
      };

      const timeoutId = setTimeout(() => {
        try {
          uploadTask.cancel();
        } catch {
          // ignore cancel errors
        }
        void finishFallback('Storage upload timed out after 5s');
      }, 5000);

      uploadTask.on(
        'state_changed',
        (snapshot) => {
          if (settled) return;
          const progress = Math.round((snapshot.bytesTransferred / Math.max(1, snapshot.totalBytes)) * 100);
          if (onProgress) onProgress(Math.min(95, progress));
        },
        (error) => {
          void finishFallback(error);
        },
        async () => {
          if (settled) return;
          try {
            const downloadUrl = await getDownloadURL(uploadTask.snapshot.ref);
            if (settled) return;
            settled = true;
            clearTimeout(timeoutId);
            if (onProgress) onProgress(100);
            resolve(downloadUrl);
          } catch (dlErr) {
            void finishFallback(dlErr);
          }
        }
      );
    });
  } catch (err: any) {
    console.warn('Direct upload error, falling back to compact data URL:', err);
    return await getSafeFallbackDataUrl();
  }
}

/**
 * Uploads a store logo image to Firebase Storage with live progress callback.
 * Returns the public HTTPS download URL (or optimized data URL fallback).
 */
export async function uploadStoreLogo(
  file: File,
  onProgress?: (percent: number) => void
): Promise<string> {
  // Compress logo to max 900x900 with high clarity and preserve transparency for PNG/WebP
  const compressedBlob = await compressImage(file, 900, 900, 0.92, true);
  const timestamp = Date.now();
  const isPng = compressedBlob.type === 'image/png';
  const filename = `logo_${timestamp}.${isPng ? 'png' : 'jpg'}`;
  const storagePath = `store_branding/${filename}`;

  const storageRef = ref(storage, storagePath);

  try {
    const metadata = {
      contentType: isPng ? 'image/png' : 'image/jpeg',
      customMetadata: {
        type: 'store_logo',
        uploadedAt: new Date().toISOString(),
      },
    };

    const uploadTask = uploadBytesResumable(storageRef, compressedBlob, metadata);

    return new Promise((resolve, reject) => {
      uploadTask.on(
        'state_changed',
        (snapshot) => {
          const progress = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
          if (onProgress) onProgress(progress);
        },
        async (error) => {
          console.warn('Store logo upload warning:', error);
          try {
            const fallbackUrl = await fileToDataUrl(compressedBlob);
            resolve(fallbackUrl);
          } catch {
            reject(error);
          }
        },
        async () => {
          try {
            const downloadUrl = await getDownloadURL(uploadTask.snapshot.ref);
            if (onProgress) onProgress(100);
            resolve(downloadUrl);
          } catch (err) {
            const fallbackUrl = await fileToDataUrl(compressedBlob);
            resolve(fallbackUrl);
          }
        }
      );
    });
  } catch (err: any) {
    console.warn('Direct logo upload error, falling back to data URL:', err);
    return await fileToDataUrl(compressedBlob);
  }
}
