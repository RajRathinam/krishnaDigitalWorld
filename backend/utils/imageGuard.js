/**
 * SEC-016: uploaded files are checked by their CONTENT (magic bytes), not by the client-supplied name or MIME type, and images are
 * re-encoded with sharp. A script or HTML file renamed to .png is refused; an image with a payload hidden after the pixels, or with
 * EXIF data (GPS position of a customer photo), comes out clean.
 *
 * Use guardUploads() right after multer. On a bad file every file of the request is deleted and the request answers 400.
 */
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

// sharp keeps recently used files open in its cache; on Windows that makes deleting or replacing such a file fail (EBUSY).
// Not caching files costs nothing here (each upload is read once).
sharp.cache({ files: 0 });

const startsWith = (buf, bytes, offset = 0) => bytes.every((b, i) => buf[offset + i] === b);
const ascii = (buf, from, to) => buf.slice(from, to).toString('latin1');

/** 'jpeg' | 'png' | 'gif' | 'webp' | null from the first bytes of a file */
export const detectImageType = (buf) => {
  if (!buf || buf.length < 12) return null;
  if (startsWith(buf, [0xff, 0xd8, 0xff])) return 'jpeg';
  if (startsWith(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (ascii(buf, 0, 6) === 'GIF87a' || ascii(buf, 0, 6) === 'GIF89a') return 'gif';
  if (ascii(buf, 0, 4) === 'RIFF' && ascii(buf, 8, 12) === 'WEBP') return 'webp';
  return null;
};

/** 'mp4' (also mov) | 'webm' (also mkv) | 'ogg' | 'avi' | null */
export const detectVideoType = (buf) => {
  if (!buf || buf.length < 12) return null;
  if (ascii(buf, 4, 8) === 'ftyp') return 'mp4';
  if (startsWith(buf, [0x1a, 0x45, 0xdf, 0xa3])) return 'webm';
  if (ascii(buf, 0, 4) === 'OggS') return 'ogg';
  if (ascii(buf, 0, 4) === 'RIFF' && ascii(buf, 8, 12) === 'AVI ') return 'avi';
  return null;
};

const readHead = async (file) => {
  const fh = await fs.promises.open(file, 'r');
  try {
    const buf = Buffer.alloc(32);
    const { bytesRead } = await fh.read(buf, 0, 32, 0);
    return buf.slice(0, bytesRead);
  } finally {
    await fh.close();
  }
};

/** Re-encode jpeg / png / webp in the same format (drops EXIF and anything appended to the file). GIF is left as it is. */
const reencode = async (file, type) => {
  if (type === 'gif') return;
  const tmp = `${file}.sanitized`;
  try {
    await sharp(file, { failOn: 'error' }).rotate().toFormat(type, type === 'jpeg' ? { quality: 90 } : {}).toFile(tmp);
    await fs.promises.rename(tmp, file);
  } catch (error) {
    await fs.promises.rm(tmp, { force: true });
    throw error;
  }
};

/** Every file multer stored for this request: req.file, req.files as an array, or req.files as { field: [files] }. */
export const collectUploadedFiles = (req) => {
  const out = [];
  if (req.file) out.push(req.file);
  if (Array.isArray(req.files)) out.push(...req.files);
  else if (req.files && typeof req.files === 'object') for (const list of Object.values(req.files)) if (Array.isArray(list)) out.push(...list);
  return out.filter((f) => f && f.path);
};

const removeAll = async (files) => {
  for (const f of files) {
    try { await fs.promises.rm(f.path, { force: true }); } catch { /* ignore */ }
  }
};

/**
 * Express middleware. videoFields: multer field names that carry videos (everything else must be a real image).
 */
export const guardUploads = ({ videoFields = [] } = {}) => async (req, res, next) => {
  const files = collectUploadedFiles(req);
  if (files.length === 0) return next();
  try {
    for (const file of files) {
      const head = await readHead(file.path);
      if (videoFields.includes(file.fieldname)) {
        if (!detectVideoType(head)) throw new Error(`"${file.originalname}" is not a valid video file`);
        continue;
      }
      const type = detectImageType(head);
      if (!type) throw new Error(`"${file.originalname}" is not a valid image (JPG, PNG, GIF or WebP)`);
      await reencode(file.path, type);
      try { file.size = (await fs.promises.stat(file.path)).size; } catch { /* keep the old size */ }
    }
    return next();
  } catch (error) {
    await removeAll(files);
    console.warn(`[upload-guard] ${req.method} ${String(req.originalUrl).split('?')[0]} refused: ${error.message}`);
    const isFormat = /not a valid/.test(error.message);
    return res.status(400).json({ success: false, message: isFormat ? error.message : 'The uploaded image is damaged or not supported' });
  }
};

export const SERVABLE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.mp4', '.webm', '.ogg', '.mov', '.avi', '.mkv', '.mp3', '.m4a', '.wav']);
export const isServableUpload = (filePath) => SERVABLE_EXTENSIONS.has(path.extname(String(filePath)).toLowerCase());
