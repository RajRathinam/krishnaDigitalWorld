/**
 * FILE-003: delete stored files only AFTER the database change that made them unnecessary has succeeded.
 *
 * Pattern for every "replace a file" endpoint:
 *   1. remember the old reference(s)
 *   2. save the new file, update the record
 *   3. only then call removeStoredFiles(oldRefs)      <- never throws
 * and when the update fails, call removeStoredFiles(newRefs) so the request leaves nothing behind.
 */
import { deleteImages, toUploadPublicId } from '../middleware/upload.js';

/**
 * Best-effort delete of files inside uploads/. Accepts "/uploads/x/y.jpg", "x/y.jpg" or a full URL.
 * Anything outside uploads/, empty values and refs listed in `keep` are ignored. Never throws.
 * Returns the ids it tried to delete.
 */
// A stored reference is local ("/uploads/x.jpg", "x/y.jpg") or a full URL that points at our own /uploads/ path.
// Other URLs (CDN, data:, etc.) are not files on this server.
const toLocalId = (ref) => {
  if (typeof ref !== 'string') return null;
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(ref.trim());
  if (hasScheme && !/^https?:\/\/[^/]+\/uploads\//i.test(ref.trim())) return null;
  return toUploadPublicId(ref);
};

export const removeStoredFiles = async (refs = [], { keep = [] } = {}) => {
  try {
    const keepIds = new Set(keep.map(toLocalId).filter(Boolean));
    const ids = [...new Set(refs.map(toLocalId).filter(Boolean))].filter((id) => !keepIds.has(id));
    if (ids.length > 0) await deleteImages(ids);
    return ids;
  } catch (error) {
    console.error('Stored files could not be removed:', error.message);
    return [];
  }
};
