import { storage } from '../services/firebase';

/**
 * Convert data URL / base64 string to a Blob
 */
export function dataUrlToBlob(dataUrl: string): Blob {
  const arr = dataUrl.split(',');
  const mimeMatch = arr[0].match(/:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const bstr = atob(arr[1]);
  let n = bstr.length;
  const u8arr = new Uint8Array(n);
  while (n--) {
    u8arr[n] = bstr.charCodeAt(n);
  }
  return new Blob([u8arr], { type: mime });
}

/**
 * Compress an image file/blob to a lightweight data URL using Canvas (client-side preview)
 */
export async function compressImageToDataUrl(file: File | Blob, maxWidth = 1200, quality = 0.85): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;

        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(e.target?.result as string);
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        resolve(dataUrl);
      };
      img.onerror = () => resolve(e.target?.result as string || '');
      img.src = e.target?.result as string;
    };
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(file);
  });
}

/**
 * Upload an image File or Blob directly to Firebase Storage and return its public HTTPS download URL.
 */
export async function uploadImageToFirebaseStorage(
  fileOrBlob: File | Blob,
  folder = 'uploads',
  onProgress?: (percent: number) => void
): Promise<string> {
  if (!storage || typeof storage.ref !== 'function') {
    throw new Error('Firebase Storage bucket is not initialized.');
  }

  const rawExt =
    fileOrBlob instanceof File && fileOrBlob.name.includes('.')
      ? fileOrBlob.name.split('.').pop()?.toLowerCase()
      : fileOrBlob.type?.split('/')[1]?.toLowerCase();
  const normalizedExt = (rawExt || 'jpg').replace(/[^a-z0-9]/g, '') || 'jpg';
  const extension = normalizedExt === 'jpeg' ? 'jpg' : normalizedExt;

  const cleanFolder = folder.replace(/^\/+|\/+$/g, '') || 'uploads';
  const fileName = `${Date.now()}_${Math.random().toString(36).substring(2, 9)}.${extension}`;
  const storageRef = storage.ref().child(`${cleanFolder}/${fileName}`);
  const metadata = fileOrBlob.type ? { contentType: fileOrBlob.type } : undefined;

  const uploadTask = storageRef.put(fileOrBlob, metadata);
  const downloadUrl = await new Promise<string>((resolve, reject) => {
    uploadTask.on(
      'state_changed',
      (snapshot: any) => {
        if (onProgress && snapshot.totalBytes > 0) {
          onProgress(Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100));
        }
      },
      (error: any) => {
        reject(error instanceof Error ? error : new Error(error?.message || 'Firebase Storage upload failed.'));
      },
      async () => {
        try {
          const url = await uploadTask.snapshot.ref.getDownloadURL();
          if (!url) {
            reject(new Error('Could not retrieve Firebase Storage download URL.'));
            return;
          }
          resolve(url);
        } catch (err: any) {
          reject(err instanceof Error ? err : new Error(err?.message || 'Could not retrieve Firebase Storage download URL.'));
        }
      }
    );
  });

  return downloadUrl;
}

/**
 * Upload image exclusively to Firebase Storage bucket, with optional compressed data URL fallback for rich-text embeds
 */
export async function uploadImageToHosting(
  fileOrBlob: File | Blob,
  options?: { folder?: string; allowBase64Fallback?: boolean }
): Promise<string> {
  const folder = options?.folder || 'about_images';
  const allowBase64Fallback = options?.allowBase64Fallback ?? false;

  try {
    return await uploadImageToFirebaseStorage(fileOrBlob, folder);
  } catch (firebaseErr) {
    console.error('Firebase Storage upload failed:', firebaseErr);
    if (allowBase64Fallback) {
      return await compressImageToDataUrl(fileOrBlob, 600, 0.6);
    }
    const fbMsg = firebaseErr instanceof Error ? firebaseErr.message : String(firebaseErr || 'Unknown error');
    throw new Error(`Firebase Storage upload failed: ${fbMsg}`);
  }
}

/**
 * Scans an HTML string, identifies any base64 data URLs in <img> src attributes,
 * uploads each to cloud hosting, and replaces the src with the hosted HTTPS URL.
 * This prevents Firestore 1MB document size limits.
 */
export async function ensureAllImagesHosted(html: string): Promise<string> {
  if (!html || typeof html !== 'string') return html;

  // Regex to find data:image URLs in src attributes
  const dataUrlRegex = /src=["'](data:image\/[a-zA-Z0-9+.-]+;base64,[^"']+)["']/g;
  const matches: string[] = [];
  let match;

  while ((match = dataUrlRegex.exec(html)) !== null) {
    if (match[1] && !matches.includes(match[1])) {
      matches.push(match[1]);
    }
  }

  if (matches.length === 0) {
    return html;
  }

  let updatedHtml = html;

  // Upload each base64 image in parallel
  const uploadPromises = matches.map(async (dataUrl) => {
    try {
      const blob = dataUrlToBlob(dataUrl);
      const hostedUrl = await uploadImageToFirebaseStorage(blob, 'about_images');
      return { dataUrl, hostedUrl };
    } catch (err) {
      console.error('Failed to convert base64 image to hosted URL:', err);
      return { dataUrl, hostedUrl: dataUrl };
    }
  });

  const results = await Promise.all(uploadPromises);

  for (const { dataUrl, hostedUrl } of results) {
    if (hostedUrl && hostedUrl !== dataUrl) {
      updatedHtml = updatedHtml.split(dataUrl).join(hostedUrl);
    }
  }

  return updatedHtml;
}

/**
 * Sanitizes all string fields in a content object to ensure no base64 images are stored in Firestore
 */
export async function sanitizeContentForStorage<T extends Record<string, any>>(content: T): Promise<T> {
  const result: any = { ...content };

  for (const [key, value] of Object.entries(result)) {
    if (typeof value === 'string' && value.includes('data:image/')) {
      result[key] = await ensureAllImagesHosted(value);
    }
  }

  return result as T;
}

/**
 * Inserts an image cleanly into a Quill editor at the current selection or end
 */
export function insertImageAtQuillCursor(quill: any, imageUrl: string, alt = 'Bethel Church Photo') {
  if (!quill) return;
  const range = quill.getSelection(true) || { index: quill.getLength() - 1, length: 0 };
  
  // Insert newline if needed, then insert image
  quill.insertEmbed(range.index, 'image', imageUrl, 'user');
  quill.setSelection(range.index + 1, 0);

  // Set alt and styling attributes if the image element is in DOM
  setTimeout(() => {
    try {
      const imgs = quill.root.querySelectorAll('img');
      imgs.forEach((img: HTMLImageElement) => {
        if (img.src === imageUrl && !img.alt) {
          img.alt = alt;
          img.setAttribute('class', 'church-inserted-image');
        }
      });
    } catch {
      // ignore
    }
  }, 100);
}

/**
 * Attach clipboard paste and drag-drop image handlers to a Quill instance
 */
export function attachImagePasteAndDrop(
  quill: any, 
  onStatusChange?: (status: { uploading: boolean; message: string }) => void
): () => void {
  if (!quill || !quill.root) return () => {};

  const handlePaste = async (event: ClipboardEvent) => {
    const clipboardData = event.clipboardData;
    if (!clipboardData) return;

    // Check if items contain an image
    const items = Array.from(clipboardData.items || []);
    const imageItem = items.find(item => item.type.startsWith('image/'));

    if (imageItem) {
      event.preventDefault();
      event.stopPropagation();

      const file = imageItem.getAsFile();
      if (!file) return;

      onStatusChange?.({ uploading: true, message: 'Uploading pasted image to cloud storage...' });
      try {
        const url = await uploadImageToFirebaseStorage(file, 'about_images');
        insertImageAtQuillCursor(quill, url, 'Pasted church image');
        onStatusChange?.({ uploading: false, message: 'Image inserted successfully!' });
      } catch (err) {
        console.error('Failed to paste image:', err);
        onStatusChange?.({ uploading: false, message: 'Failed to paste image' });
      } finally {
        setTimeout(() => onStatusChange?.({ uploading: false, message: '' }), 2500);
      }
      return;
    }

    // Also check if HTML was pasted that contains base64 images
    const pastedHtml = clipboardData.getData('text/html');
    if (pastedHtml && pastedHtml.includes('data:image/')) {
      event.preventDefault();
      event.stopPropagation();
      onStatusChange?.({ uploading: true, message: 'Uploading embedded images to cloud...' });
      try {
        const cleanHtml = await ensureAllImagesHosted(pastedHtml);
        const range = quill.getSelection(true) || { index: quill.getLength() - 1, length: 0 };
        quill.clipboard.dangerouslyPasteHTML(range.index, cleanHtml, 'user');
        onStatusChange?.({ uploading: false, message: 'Content pasted with hosted images!' });
      } catch (err) {
        console.error('Failed to process pasted HTML with images:', err);
      } finally {
        setTimeout(() => onStatusChange?.({ uploading: false, message: '' }), 2500);
      }
    }
  };

  const handleDrop = async (event: DragEvent) => {
    const dataTransfer = event.dataTransfer;
    if (!dataTransfer) return;

    const files = Array.from(dataTransfer.files || []);
    const imageFile = files.find(file => file.type.startsWith('image/'));

    if (imageFile) {
      event.preventDefault();
      event.stopPropagation();

      onStatusChange?.({ uploading: true, message: 'Uploading dropped image to cloud storage...' });
      try {
        const url = await uploadImageToFirebaseStorage(imageFile, 'about_images');
        insertImageAtQuillCursor(quill, url, 'Uploaded church image');
        onStatusChange?.({ uploading: false, message: 'Image dropped successfully!' });
      } catch (err) {
        console.error('Failed to drop image:', err);
        onStatusChange?.({ uploading: false, message: 'Failed to drop image' });
      } finally {
        setTimeout(() => onStatusChange?.({ uploading: false, message: '' }), 2500);
      }
    }
  };

  const rootElement = quill.root;
  rootElement.addEventListener('paste', handlePaste, true);
  rootElement.addEventListener('drop', handleDrop, true);

  return () => {
    rootElement.removeEventListener('paste', handlePaste, true);
    rootElement.removeEventListener('drop', handleDrop, true);
  };
}

