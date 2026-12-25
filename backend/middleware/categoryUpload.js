// middleware/categoryUpload.js
import multer from 'multer';
import { IMAGE_MAX_MB } from '../config/uploadLimits.js'; // FILE-008

/**
 * File filter for images
 */
export const fileFilter = (req, file, cb) => {
  // SEC-016: SVG is not accepted any more (it can carry scripts and was served from the API's own origin)
  if (!file.originalname.match(/\.(jpg|jpeg|png|gif|webp)$/i)) {
    return cb(new Error('Only image files are allowed!'), false);
  }
  cb(null, true);
};

/**
 * Handle category upload errors
 */
export const handleCategoryUploadError = (err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') { // FILE-008: FILE_TOO_LARGE is not a multer error code, the message never showed
      return res.status(400).json({
        success: false,
        message: `File too large. Maximum size is ${IMAGE_MAX_MB}MB.`
      });
    }
    if (err.code === 'LIMIT_FILE_COUNT') {
      return res.status(400).json({
        success: false,
        message: 'Too many files. Maximum 20 subcategory images allowed.'
      });
    }
    if (err.code === 'LIMIT_UNEXPECTED_FILE') {
      return res.status(400).json({
        success: false,
        message: 'Unexpected field. Expected categoryImage or subcategoryImages.'
      });
    }
    return res.status(400).json({
      success: false,
      message: err.message
    });
  } else if (err) {
    return res.status(400).json({
      success: false,
      message: err.message || 'File upload error.'
    });
  }
  next();
};
