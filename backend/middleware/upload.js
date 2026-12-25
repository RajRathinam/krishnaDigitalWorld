import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { IMAGE_MAX_MB, IMAGE_MAX_BYTES, PUSH_IMAGE_MAX_MB, PUSH_IMAGE_MAX_BYTES, PUSH_IMAGE_EXTENSIONS, PUSH_IMAGE_FOLDER, SOUND_MAX_MB, SOUND_MAX_BYTES } from '../config/uploadLimits.js'; // FILE-008
import { guardUploads } from '../utils/imageGuard.js'; // SEC-016
import { UPLOADS_DIR, uploadFileName } from '../config/uploadPaths.js'; // FILE-007

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Create uploads directory if it doesn't exist
const uploadsDir = UPLOADS_DIR;
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
  console.log('✅ Created uploads directory:', uploadsDir);
}

/**
 * Configure local disk storage for multer
 */
const diskStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const folder = req.uploadFolder || '';
    const dest = path.join(uploadsDir, folder);
    if (!fs.existsSync(dest)) {
      fs.mkdirSync(dest, { recursive: true });
      console.log('✅ Created subdirectory:', dest);
    }
    cb(null, dest);
  },
  filename: (req, file, cb) => {
    // FILE-007: customers' photos (profiles, users) get random names, everything else keeps <timestamp>_<name>
    cb(null, uploadFileName(req.uploadFolder, file.originalname));
  }
});

/**
 * File filter for image uploads
 */
export const fileFilter = (req, file, cb) => {  // <-- ADDED export here
  // Accept images only
  if (!file.originalname.match(/\.(jpg|jpeg|png|gif|webp)$/i)) {
    return cb(new Error('Only image files are allowed!'), false);
  }
  cb(null, true);
};

/**
 * Multer upload instance
 */
export const upload = multer({
  storage: diskStorage,
  fileFilter: fileFilter,  // Now this references the exported function
  limits: {
    fileSize: IMAGE_MAX_BYTES, // FILE-008: was 100MB while the message said 10MB
    files: 20 // Maximum 20 files
  }
});

/**
 * Single image upload middleware
 */
export const uploadSingleImage = (fieldName = 'image', subDir = '') => {
  return (req, res, next) => {
    if (subDir) req.uploadFolder = subDir;
    upload.single(fieldName)(req, res, next);
  };
};

/**
 * Push notification picture: one file in field "image", JPG/PNG only, at most PUSH_IMAGE_MAX_MB.
 * Answers 400 with a clear message itself (multer errors otherwise reach the generic error handler).
 */
const pushImageUpload = multer({
  storage: diskStorage,
  fileFilter: (req, file, cb) => {
    const ext = path.extname(String(file.originalname || '')).toLowerCase();
    if (!PUSH_IMAGE_EXTENSIONS.includes(ext)) {
      return cb(new Error('Only JPG or PNG images can be used in a push notification.'), false);
    }
    cb(null, true);
  },
  limits: { fileSize: PUSH_IMAGE_MAX_BYTES, files: 1 }
});

export const uploadPushImage = (req, res, next) => {
  req.uploadFolder = PUSH_IMAGE_FOLDER;
  pushImageUpload.single('image')(req, res, (err) => {
    if (!err) return next();
    const message = err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
      ? `Image is too large. Maximum size is ${PUSH_IMAGE_MAX_MB} MB.`
      : err instanceof multer.MulterError
        ? 'Upload one image in the "image" field.'
        : err.message || 'File upload error.';
    return res.status(400).json({ success: false, message });
  });
};

/** Festival gift sound: one file in field "sound", kept in memory (the controller checks its content before it is stored) */
const soundUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: SOUND_MAX_BYTES, files: 1 } });
export const uploadSound = (req, res, next) => {
  soundUpload.single('sound')(req, res, (err) => {
    if (!err) return next();
    const message = err.code === 'LIMIT_FILE_SIZE' ? `The sound is too large. Maximum size is ${SOUND_MAX_MB} MB.` : 'Upload one sound file in the "sound" field.';
    return res.status(400).json({ success: false, message });
  });
};

/**
 * Multiple images upload middleware
 */
export const uploadMultipleImages = (fieldName = 'images', maxCount = 20, subDir = '') => {
  return (req, res, next) => {
    if (subDir) req.uploadFolder = subDir;
    upload.array(fieldName, maxCount)(req, res, next);
  };
};

/**
 * Product images upload middleware (accepts any field name)
 */
export const uploadProductImages = () => {
  return (req, res, next) => {
    req.uploadFolder = 'products';
    upload.any()(req, res, next);
  };
};

/**
 * Handle upload errors
 */
export const handleUploadError = (err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        success: false,
        message: `File size too large. Maximum size is ${IMAGE_MAX_MB}MB.`
      });
    }
    if (err.code === 'LIMIT_FILE_COUNT') {
      return res.status(400).json({
        success: false,
        message: 'Too many files. Maximum 20 files allowed.'
      });
    }
    if (err.code === 'LIMIT_UNEXPECTED_FILE') {
      return res.status(400).json({
        success: false,
        message: 'Unexpected field in file upload.'
      });
    }
  } else if (err) {
    return res.status(400).json({
      success: false,
      message: err.message || 'File upload error.'
    });
  }
  next();
};

// ---- FILE-004: uploads of a failed request are removed again ----
// Tables/columns that can hold a reference to an uploaded file (matched by file name).
const UPLOAD_REFERENCE_COLUMNS = [
  ['users', 'profile_image'],
  ['brands', 'logo'],
  ['gifts', 'image'],
  ['hero_sliders', 'image'],
  ['categories', 'image'],
  ['categories', 'subcategory_images'],
  ['products', 'colors_and_images'],
  ['products', 'images'],
  ['shop_info', 'logo_url'],
  ['shop_info', 'favicon_url'],
  ['advertisements', 'video_url'],
  ['advertisements', 'thumbnail_url'],
  ['push_campaigns', 'image_url'],
  ['festival_themes', 'custom_lottie'],
  ['festival_themes', 'gift_sound']
];

/** True when a file name is referenced by any record (or when that cannot be checked: then it is kept). */
const isUploadReferenced = async (fileName) => {
  try {
    const { sequelize } = await import('../models/index.js');
    const like = `%${fileName.replace(/[\\%_]/g, (c) => '\\' + c)}%`;
    for (const [table, column] of UPLOAD_REFERENCE_COLUMNS) {
      let rows;
      try {
        [rows] = await sequelize.query(
          `SELECT 1 FROM \`${table}\` WHERE CAST(\`${column}\` AS CHAR) LIKE ? LIMIT 1`,
          { replacements: [like] }
        );
      } catch (e) {
        if (/doesn't exist|Unknown column|ER_NO_SUCH_TABLE|ER_BAD_FIELD/i.test(e.message || '')) continue;
        throw e;
      }
      if (rows.length > 0) return true;
    }
    return false;
  } catch (error) {
    console.error('[upload-cleanup] reference check failed, keeping file:', error.message);
    return true;
  }
};

/**
 * Remove files that this request stored but that no record references. Never throws.
 * Used when the request fails (status >= 400): validation errors, rollbacks, early returns.
 */
export const discardUnusedUploads = async (files = []) => {
  try {
    const seen = new Set();
    for (const f of files) {
      const id = f && (toUploadPublicId(f.publicId) || toUploadPublicId(f.url));
      if (!id || seen.has(id)) continue;
      seen.add(id);
      if (await isUploadReferenced(path.posix.basename(id))) continue;
      await deleteImage(id);
    }
  } catch (error) {
    console.error('[upload-cleanup] could not remove unused uploads:', error.message);
  }
};

/**
 * Process uploaded files - Creates the req.uploadedFiles array with local paths
 */
// SEC-016: every request that goes through processUploadedFiles first has its files checked by content and re-encoded
export const processUploadedFiles = (req, res, next) => guardUploads()(req, res, () => buildUploadedFiles(req, res, next));

const buildUploadedFiles = (req, res, next) => {
  console.log('Processing uploaded files...');

  // FILE-004: when the response turns out to be an error, the files stored for this request are removed
  // (unless some record already points at them, e.g. the error came after a successful save).
  res.once('finish', () => {
    if (res.statusCode >= 400 && req.uploadedFiles && req.uploadedFiles.length > 0) {
      discardUnusedUploads(req.uploadedFiles);
    }
  });

  if (req.files && req.files.length > 0) {
    console.log(`Found ${req.files.length} uploaded files`);

    const folder = req.uploadFolder ? `${req.uploadFolder}/` : '';

    req.uploadedFiles = req.files.map(file => {
      const localPath = `/uploads/${folder}${file.filename}`;
      console.log(`File saved locally: ${localPath}`);
      return {
        url: localPath, // Local path instead of Cloudinary URL
        publicId: `${folder}${file.filename}`, // Include folder prefix for deletion
        originalName: file.originalname,
        size: file.size,
        mimetype: file.mimetype
      };
    });

    console.log('Uploaded files processed:', req.uploadedFiles.length);
  } else if (req.file) {
    const folder = req.uploadFolder ? `${req.uploadFolder}/` : '';
    const localPath = `/uploads/${folder}${req.file.filename}`;
    console.log('Single file saved locally:', localPath);

    req.uploadedFiles = [{
      url: localPath, // Local path instead of Cloudinary URL
      publicId: `${folder}${req.file.filename}`, // Include folder prefix for deletion
      originalName: req.file.originalname,
      size: req.file.size,
      mimetype: req.file.mimetype
    }];
  } else {
    req.uploadedFiles = [];
    console.log('No files uploaded');
  }
  next();
};

/**
 * Validate images for product
 */
export const validateProductImages = (req, res, next) => {
  console.log('Validating product images...');

  // Check if we have existing colorsAndImages or uploaded files
  const hasColorsAndImages = req.body.colorsAndImages &&
    req.body.colorsAndImages.trim() !== '' &&
    req.body.colorsAndImages.trim() !== '{}';

  const hasUploadedFiles = req.uploadedFiles && req.uploadedFiles.length > 0;

  console.log('Validation check:', { hasColorsAndImages, hasUploadedFiles });

  if (!hasColorsAndImages && !hasUploadedFiles) {
    return res.status(400).json({
      success: false,
      message: 'At least one image is required for the product.'
    });
  }
  next();
};

// ---- Path confinement for file deletion (SEC-007) ----
const UPLOADS_ROOT = path.resolve(uploadsDir);

/**
 * Resolve a stored file reference to an absolute path INSIDE the uploads folder.
 * Accepts "products/x.webp", "/uploads/products/x.webp" or "http(s)://host/uploads/products/x.webp".
 * Returns null for anything that would point outside uploads/ ("../.env", absolute paths, null bytes, etc.).
 */
export const resolveUploadPath = (ref) => {
  if (typeof ref !== 'string') return null;
  let rel = ref.trim();
  if (!rel || rel.includes('\0')) return null;
  const m = rel.match(/^(?:https?:\/\/[^/]+)?\/?uploads\/(.+)$/i);
  if (m) rel = m[1];
  rel = rel.split(/[?#]/)[0];
  try { rel = decodeURIComponent(rel); } catch { return null; }
  if (!rel || rel.includes('\0') || path.isAbsolute(rel) || /^[a-zA-Z]:/.test(rel)) return null;
  const full = path.resolve(UPLOADS_ROOT, rel);
  if (!full.startsWith(UPLOADS_ROOT + path.sep)) return null;
  return full;
};

/**
 * Server-side publicId ("folder/file.ext", relative to uploads/) for a stored URL, or null if not a valid upload
 */
export const toUploadPublicId = (ref) => {
  const full = resolveUploadPath(ref);
  return full ? path.relative(UPLOADS_ROOT, full).split(path.sep).join('/') : null;
};

/**
 * Delete image from local storage (only ever inside the uploads folder)
 */
export const deleteImage = async (filename) => {
  try {
    const filePath = resolveUploadPath(filename);
    if (!filePath) {
      console.warn('[file-security] refused to delete a path outside uploads/:', String(filename).slice(0, 200));
      return { result: 'rejected' };
    }
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      fs.unlinkSync(filePath);
      console.log('✅ Deleted local file:', filename);
      return { result: 'ok' };
    } else {
      console.log('⚠️ File not found:', filename);
      return { result: 'not found' };
    }
  } catch (error) {
    console.error('Error deleting local file:', error);
    throw error;
  }
};

/**
 * Delete multiple images from local storage
 */
export const deleteImages = async (filenames) => {
  try {
    const results = [];
    for (const filename of filenames) {
      const result = await deleteImage(filename);
      results.push(result);
    }
    return { deleted: results.length };
  } catch (error) {
    console.error('Error deleting local files:', error);
    throw error;
  }
};