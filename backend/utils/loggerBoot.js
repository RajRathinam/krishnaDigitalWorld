// Imported FIRST by server.js (before every other module is evaluated):
//  1. loads .env, so every later module (JWT secret check, database settings, log level ...) sees the configuration no matter in
//     which order the imports below it are evaluated - the order used to be an accident of the import list and broke start-up once;
//  2. routes every console.* call, even those of modules evaluated later, through the structured logger (TECH-005).
import dotenv from 'dotenv';
dotenv.config({ quiet: true });
import { installConsoleBridge } from './logger.js';
installConsoleBridge();
