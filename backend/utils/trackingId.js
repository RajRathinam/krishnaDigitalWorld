import crypto from 'crypto';

/**
 * SEC-013: unguessable tracking id. The old format "TRK" + millisecond timestamp + 0-9999 could be enumerated around a known
 * shipping time. This one is "TRK" + 16 random hex characters (64 bits from a CSPRNG).
 */
export const generateTrackingId = () => `TRK${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
