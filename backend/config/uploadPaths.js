// config/uploadPaths.js
// FILE-007: ONE definition of where uploads live. Before, some routes used paths relative to the folder the server was started
// from ('uploads/hero', 'uploads/'), so starting the server from another directory (PM2, Docker WORKDIR, a script) created a second
// uploads folder and stored files where /uploads could not serve them. Everything here is absolute, built from this file's location.
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const UPLOADS_DIR = path.join(here, '..', 'uploads');

/** Absolute path of uploads/<parts...>; the folder is created when it does not exist. */
export const uploadsSubdir = (...parts) => {
  const dir = path.join(UPLOADS_DIR, ...parts);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
};

/**
 * Folders that hold customers' own photos (profile pictures, the photo used for gift verification).
 * /uploads is still served without a login (the shop, admin and mobile apps show these with plain <img> tags), so files there get a
 * random, unguessable name: knowing a customer's id or the upload time is not enough to find their photo.
 */
export const PRIVATE_UPLOAD_FOLDERS = new Set(['profiles', 'users']);
export const isPrivateUploadFolder = (folder) => PRIVATE_UPLOAD_FOLDERS.has(String(folder || '').replace(/^\/+|\/+$/g, ''));

/** File name for a new upload: random for private folders, "<timestamp>_<clean original name>.<ext>" for the rest (unchanged). */
export const uploadFileName = (folder, originalname, now = Date.now()) => {
  const ext = path.extname(String(originalname || '')).toLowerCase();
  if (isPrivateUploadFolder(folder)) return `${crypto.randomBytes(16).toString('hex')}${ext}`;
  const cleanName = String(originalname || '').split('.')[0].replace(/[^a-zA-Z0-9]/g, '_');
  return `${now}_${cleanName}${path.extname(String(originalname || ''))}`;
};
