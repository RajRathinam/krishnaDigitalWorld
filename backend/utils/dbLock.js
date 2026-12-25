// utils/dbLock.js
// PERF-011: "run this on ONE server process at a time". Scheduled jobs (birthday wishes, unpaid-order expiry,
// session housekeeping) used to start on every process; with two instances each job ran twice.
// MySQL named locks (GET_LOCK) live on a connection, need no extra service and vanish if that process dies.
import { sequelize } from '../models/index.js';

const lockName = (name) => `${process.env.DB_NAME || 'app'}:${name}`.slice(0, 64); // MySQL limit: 64 characters

/**
 * Runs fn() only if the named lock is free right now; otherwise returns { ran: false } without waiting.
 * The lock is released when fn finishes (or throws). Returns { ran: true, value } otherwise.
 * If the lock cannot be asked for at all (database down) the error is thrown to the caller.
 */
export const runExclusive = async (name, fn) => {
  const key = lockName(name);
  const t = await sequelize.transaction(); // only used to pin ONE connection for GET_LOCK ... RELEASE_LOCK
  let locked = false;
  try {
    const [rows] = await sequelize.query('SELECT GET_LOCK(?, 0) AS got', { replacements: [key], transaction: t });
    locked = Number(rows?.[0]?.got ?? rows?.got) === 1;
    if (!locked) return { ran: false };
    return { ran: true, value: await fn() };
  } finally {
    try {
      if (locked) await sequelize.query('SELECT RELEASE_LOCK(?)', { replacements: [key], transaction: t });
    } finally {
      await t.rollback().catch(() => {});
    }
  }
};

export const _lockName = lockName;
