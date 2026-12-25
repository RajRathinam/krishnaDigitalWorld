// FILE-008: one place for the image upload size limit, so the enforced limit and the error messages cannot drift apart.
// Override with IMAGE_MAX_UPLOAD_MB (whole MB, 1-50). Default 10 MB, which is what the messages always promised.
const parsed = parseInt(process.env.IMAGE_MAX_UPLOAD_MB, 10);
export const IMAGE_MAX_MB = Number.isFinite(parsed) && parsed >= 1 && parsed <= 50 ? parsed : 10;
export const IMAGE_MAX_BYTES = IMAGE_MAX_MB * 1024 * 1024;

// Push notification picture (admin > Push Notifications). Firebase/Android drop notification images over 1 MB,
// and only JPG/PNG are shown reliably as the big picture, so the upload is held to that.
export const PUSH_IMAGE_MAX_MB = 1;
export const PUSH_IMAGE_MAX_BYTES = PUSH_IMAGE_MAX_MB * 1024 * 1024;
export const PUSH_IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png'];
export const PUSH_IMAGE_FOLDER = 'push';

// Festival gift sound (admin > Festival Themes): phones download it when a customer wins, so it stays small
export const SOUND_MAX_MB = 3;
export const SOUND_MAX_BYTES = SOUND_MAX_MB * 1024 * 1024;
