import { QueryTypes } from 'sequelize';
import { sequelize, Gift, GiftCadre } from '../models/index.js';
import { DEFAULT_CADRES, loadCadres, newCadreCode, validateCadres, withRanges } from '../utils/giftHelper.js';
import { buildQrPayload } from '../utils/giftQr.js';
import { setAuditDetails } from '../utils/audit.js';

class CadreError extends Error {
  constructor(status, message, code) { super(message); this.status = status; this.code = code; }
}

const SQL_FILE = 'docs/sql/gift_cadres_and_sound.sql';

const ensureCadres = async () => {
  if (await GiftCadre.count() === 0) await GiftCadre.bulkCreate(DEFAULT_CADRES, { ignoreDuplicates: true });
};

const listPayload = async () => {
  const [cadres, gifts] = await Promise.all([loadCadres(), Gift.findAll({ attributes: ['cadre', 'status'], raw: true })]);
  return cadres.map((c) => {
    const own = gifts.filter((g) => g.cadre === c.code);
    return { ...c, giftCount: own.length, activeGiftCount: own.filter((g) => Boolean(g.status)).length, qrPayload: buildQrPayload(c.code) };
  });
};

const fail = (res, error, what) => {
  if (error instanceof CadreError) return res.status(error.status).json({ success: false, code: error.code, message: error.message });
  if (error?.original?.code === 'ER_NO_SUCH_TABLE') return res.status(503).json({ success: false, code: 'CADRE_TABLE_MISSING', message: `The gift_cadres table does not exist yet. Run ${SQL_FILE}, then reload this page.` });
  console.error(`${what} gift cadres error:`, error);
  return res.status(500).json({ success: false, message: 'Server error while working with the gift cadres' });
};

/**
 * @desc    The gift cadres with their amount ranges, gift counts and store QR content
 * @route   GET /api/gifts/cadres
 * @access  Private (gifts.manage). The QR content holds the store secret: never make this public.
 */
export const getGiftCadres = async (req, res) => {
  try {
    await ensureCadres();
    res.set('Cache-Control', 'no-store');
    res.status(200).json({ success: true, data: await listPayload() });
  } catch (error) {
    fail(res, error, 'Get');
  }
};

/**
 * @desc    Save the complete list of cadres at once (names, ranges, new and removed ones)
 * @route   PUT /api/gifts/cadres    body: see validateCadres in utils/giftHelper.js
 * @access  Private (gifts.manage)
 * All or nothing, so customers never meet half-changed ranges. Gifts of a removed cadre move to the chosen cadre;
 * gifts, claims and orders are never deleted (a claim points at its gift, not at a cadre).
 */
export const saveGiftCadres = async (req, res) => {
  try {
    const { error, cadres, removed } = validateCadres(req.body);
    if (error) throw new CadreError(400, error, 'INVALID_CADRES');

    if (cadres.some((c) => c.id === null)) {
      const [column] = await sequelize.query("SELECT DATA_TYPE AS t FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'gifts' AND COLUMN_NAME = 'cadre'", { type: QueryTypes.SELECT });
      if (String(column?.t).toLowerCase() === 'enum') throw new CadreError(503, `The database cannot store new cadres yet. Run ${SQL_FILE} first.`, 'CADRE_COLUMN_OLD');
    }

    let before;
    await sequelize.transaction(async (transaction) => {
      const rows = await GiftCadre.findAll({ transaction, lock: transaction.LOCK.UPDATE });
      before = withRanges(rows);
      const byId = new Map(rows.map((r) => [r.id, r]));
      const sent = [...cadres.filter((c) => c.id !== null), ...removed].map((c) => c.id);
      if (sent.length !== rows.length || sent.some((id) => !byId.has(id))) {
        throw new CadreError(409, 'The cadres were changed in the meantime. Reload the page and try again.', 'CADRES_CHANGED');
      }

      const codeOf = new Map();
      const taken = new Set(rows.map((r) => r.code));
      for (const c of cadres) {
        if (c.id !== null) {
          const row = byId.get(c.id);
          await row.update({ name: c.name, maxAmount: c.maxAmount }, { transaction });
          codeOf.set(c.key, row.code);
        } else {
          const code = newCadreCode(c.name, taken);
          taken.add(code);
          await GiftCadre.create({ code, name: c.name, maxAmount: c.maxAmount }, { transaction });
          codeOf.set(c.key, code);
        }
      }

      for (const r of removed) {
        const row = byId.get(r.id);
        if (r.moveTo) {
          await Gift.update({ cadre: codeOf.get(r.moveTo) }, { where: { cadre: row.code }, transaction });
        } else {
          const gifts = await Gift.count({ where: { cadre: row.code }, transaction });
          if (gifts > 0) throw new CadreError(400, `"${row.name}" still has ${gifts} gift(s). Choose the cadre they should move to.`, 'GIFTS_NEED_MOVE');
        }
        await row.destroy({ transaction });
      }
    });

    const data = await listPayload();
    setAuditDetails(res, { before, after: data.map(({ qrPayload, ...c }) => c) }); // the secret stays out of the audit log
    res.status(200).json({ success: true, message: 'Gift cadres saved', data });
  } catch (error) {
    fail(res, error, 'Save');
  }
};
