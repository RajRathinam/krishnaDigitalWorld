import { startOfShopDay, endOfShopDay } from '../utils/shopTime.js'; // LOG-020
import { Gift, OfflineGiftClaim, Order, User } from '../models/index.js';
import { deleteImage } from '../middleware/upload.js';
import { removeStoredFiles } from '../utils/fileCleanup.js';
import { Op, where, col } from 'sequelize';
import { getAdminPagination } from '../utils/pagination.js';
import {
  parsePurchaseAmount,
  verifyStaticSecret,
  withClaimLock,
} from '../utils/giftQr.js';
import { cadreForAmount, loadCadres } from '../utils/giftHelper.js';

// `why` = { reason, detail }: a real store QR that cannot be used; the app shows `detail` instead of "not a valid QR".
// The code and message stay as they were, because older app versions only know those.
const invalidQr = (res, message = 'Invalid QR code. This is not the correct store QR.', why = {}) =>
  res.status(400).json({ success: false, code: 'INVALID_QR', message, ...why });

// LOG-020: "today" is the shop's day (Asia/Kolkata), so the once-a-day gift scan resets at midnight in India, not at midnight on the server
const todayRange = () => [startOfShopDay(), endOfShopDay()];

const findTodaysClaim = (userId, options = {}) =>
  OfflineGiftClaim.findOne({
    where: {
      userId,
      created_at: { [Op.between]: todayRange() },
      status: { [Op.ne]: 'rejected' }
    },
    ...options
  });

const alreadyScanned = (res) => res.status(400).json({
  success: false,
  code: 'ALREADY_SCANNED',
  message: 'You have already scanned the shop QR code today. Come back tomorrow!'
});

/**
 * @desc    Scan offline shop QR code for gift
 * @route   POST /api/gifts/scan-offline
 * @access  Private
 *
 * The printed static store QRs (one per cadre, admin > Gift Cadres & QR): {"secret": GIFT_QR_SECRET, "category": "<cadre code>"}.
 * The customer enters bill number + amount, scans the counter QR whose cadre matches the amount, once a day.
 * (Client decision 2026-12-25: same flow as before; the signed per-bill QR was taken out.)
 * Kept underneath: constant-time secret compare, shop-day (IST) daily limit, and a DB lock so a double tap
 * cannot create two claims.
 */
export const scanOfflineGift = async (req, res) => {
  try {
    const { secretKey, billNumber, purchasedAmount } = req.body;

    if (typeof secretKey !== 'string' || !secretKey.trim() || secretKey.length > 1000) {
      return invalidQr(res, 'Invalid QR code.');
    }

    // Check if user already scanned today — fail fast before validating form details (re-checked under the lock below)
    if (await findTodaysClaim(req.user.id)) {
      return alreadyScanned(res);
    }

    const bill = typeof billNumber === 'string' || typeof billNumber === 'number' ? String(billNumber).trim() : '';
    if (!bill) {
      return res.status(400).json({ success: false, code: 'BILL_NUMBER_REQUIRED', message: 'Bill number is required.' });
    }
    if (bill.length > 100) { // column is VARCHAR(100)
      return res.status(400).json({ success: false, code: 'BILL_NUMBER_REQUIRED', message: 'Please enter a valid bill number.' });
    }

    const amount = parsePurchaseAmount(purchasedAmount);
    if (amount === null) {
      return res.status(400).json({ success: false, code: 'AMOUNT_REQUIRED', message: 'Purchased amount is required.' });
    }

    // Profile photo: required once, unless the user already has one on file.
    // The auth middleware only attaches a minimal req.user (no profileImage), so look it up directly.
    const currentUser = await User.findByPk(req.user.id, { attributes: ['id', 'profileImage'] });
    let newProfileImage = null;
    if (!currentUser?.profileImage) {
      if (!req.uploadedFiles || req.uploadedFiles.length === 0) {
        return res.status(400).json({ success: false, code: 'PHOTO_REQUIRED', message: 'Profile photo is required.' });
      }
      newProfileImage = req.uploadedFiles[0].url;
    } else if (req.uploadedFiles && req.uploadedFiles.length > 0) {
      // FILE-004: the user already has a profile photo, so an extra upload would never be referenced
      await removeStoredFiles(req.uploadedFiles.map((u) => u.url));
    }

    let parsedQR;
    try {
      parsedQR = JSON.parse(secretKey);
    } catch (e) {
      // Fallback for old QR codes
      parsedQR = { secret: secretKey, category: 'Basic' };
    }
    if (!parsedQR || typeof parsedQR !== 'object' || !verifyStaticSecret(parsedQR.secret)) {
      return invalidQr(res);
    }

    const cadres = await loadCadres();
    const targetCadre = parsedQR.category || 'Basic';
    const scannedCadre = cadres.find((c) => c.code === targetCadre);
    if (!scannedCadre) {
      return invalidQr(res, 'Invalid QR code. This store QR is no longer in use. Please ask the shop for the new one.', {
        reason: 'QR_RETIRED',
        detail: 'This shop QR is no longer in use. Please ask the shop for the new QR.'
      });
    }

    // The scanned QR's cadre must match the cadre computed from the entered purchase amount
    const expectedCadre = cadreForAmount(cadres, amount);
    if (expectedCadre.code !== targetCadre) {
      return invalidQr(res, `Invalid QR code. This QR does not match your purchase amount (expected the ${expectedCadre.name} counter QR).`, {
        reason: 'AMOUNT_MISMATCH',
        detail: `Your bill amount is ₹${amount.toLocaleString('en-IN')}, but you scanned the "${scannedCadre.name}" QR. Please scan the "${expectedCadre.name}" QR.`
      });
    }

    if (newProfileImage) {
      await User.update({ profileImage: newProfileImage }, { where: { id: req.user.id } });
    }

    const result = await withClaimLock(async () => {
      if (await findTodaysClaim(req.user.id)) return { error: 'ALREADY_SCANNED' };

      // Always win — every scan gets a gift (subject to stock availability below)
      const gifts = await Gift.findAll({ where: { status: true, cadre: targetCadre } });
      if (gifts.length > 0) {
        const randomGift = gifts[Math.floor(Math.random() * gifts.length)];
        await OfflineGiftClaim.create({
          userId: req.user.id,
          giftId: randomGift.id,
          status: 'won',
          billNumber: bill,
          purchasedAmount: amount
        });
        return { status: 'won', gift: randomGift };
      }

      // Lost (no active gift in this cadre)
      await OfflineGiftClaim.create({
        userId: req.user.id,
        status: 'lost',
        billNumber: bill,
        purchasedAmount: amount
      });
      return { status: 'lost' };
    });

    if (!result.locked) {
      return res.status(503).json({ success: false, code: 'BUSY', message: 'Too many scans right now. Please try again in a moment.' });
    }
    const outcome = result.value;
    if (outcome.error === 'ALREADY_SCANNED') return alreadyScanned(res);

    console.log(`[gift-claim] user=${req.user.id} cadre=${targetCadre} status=${outcome.status}`);

    if (outcome.status === 'won') {
      return res.status(200).json({
        success: true,
        status: 'won',
        gift: outcome.gift,
        message: 'Congratulations! You won a gift.'
      });
    }

    return res.status(200).json({
      success: true,
      status: 'lost',
      message: 'Better luck next time!'
    });

  } catch (error) {
    console.error('Offline scan error:', error);
    res.status(500).json({ success: false, message: 'Server error during scan' });
  }
};

/**
 * @desc    Get all gifts
 * @route   GET /api/gifts
 * @access  Public or Admin
 */
export const getGifts = async (req, res) => {
  try {
    const gifts = await Gift.findAll({
      order: [['created_at', 'DESC']]
    });

    res.status(200).json({
      success: true,
      data: gifts
    });
  } catch (error) {
    console.error('Get gifts error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching gifts'
    });
  }
};

/**
 * @desc    Get single gift
 * @route   GET /api/gifts/:id
 * @access  Public or Admin
 */
export const getGift = async (req, res) => {
  try {
    const gift = await Gift.findByPk(req.params.id);

    if (!gift) {
      return res.status(404).json({
        success: false,
        message: 'Gift not found'
      });
    }

    res.status(200).json({
      success: true,
      data: gift
    });
  } catch (error) {
    console.error('Get gift error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching gift'
    });
  }
};

/**
 * @desc    Create new gift
 * @route   POST /api/gifts
 * @access  Private (Admin)
 */
export const createGift = async (req, res) => {
  try {
    const { productName, productCode, status, cadre } = req.body;

    if (!productName) {
      return res.status(400).json({
        success: false,
        message: 'Product name is required'
      });
    }

    const cadres = await loadCadres();
    if (cadre && !cadres.some((c) => c.code === cadre)) {
      return res.status(400).json({ success: false, message: 'This cadre does not exist any more. Reload the page and choose another one.' });
    }

    let image = null;
    if (req.uploadedFiles && req.uploadedFiles.length > 0) {
      const file = req.uploadedFiles[0];
      
      // Check for 3MB size limit
      if (file.size > 3 * 1024 * 1024) {
        // Delete the uploaded file since it's too large
        const filename = file.publicId; 
        await deleteImage(filename);
        
        return res.status(400).json({
          success: false,
          message: 'Image size must be less than 3MB'
        });
      }
      
      image = file.url;
    }

    const gift = await Gift.create({
      productName,
      productCode: productCode || null,
      status: status !== undefined ? status : true,
      cadre: cadre || cadres[0].code,
      image
    });

    res.status(201).json({
      success: true,
      message: 'Gift created successfully',
      data: gift
    });
  } catch (error) {
    console.error('Create gift error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while creating gift'
    });
  }
};

/**
 * @desc    Update gift
 * @route   PUT /api/gifts/:id
 * @access  Private (Admin)
 */
export const updateGift = async (req, res) => {
  // FILE-003: old image is deleted only after the update is saved; the new upload of a failed update is removed again
  const newImage = req.uploadedFiles && req.uploadedFiles.length > 0 ? req.uploadedFiles[0].url : null;
  let saved = false;
  try {
    const gift = await Gift.findByPk(req.params.id);

    if (!gift) {
      await removeStoredFiles([newImage]);
      return res.status(404).json({
        success: false,
        message: 'Gift not found'
      });
    }

    if (req.body.cadre !== undefined && !(await loadCadres()).some((c) => c.code === req.body.cadre)) {
      return res.status(400).json({ success: false, message: 'This cadre does not exist any more. Reload the page and choose another one.' });
    }

    // Process image update
    if (req.uploadedFiles && req.uploadedFiles.length > 0) {
      const file = req.uploadedFiles[0];
      
      // Check for 3MB size limit
      if (file.size > 3 * 1024 * 1024) {
        const filename = file.publicId; 
        await deleteImage(filename);
        
        return res.status(400).json({
          success: false,
          message: 'Image size must be less than 3MB'
        });
      }
      
      req.body.image = file.url;
    }

    const oldImage = gift.image;
    await gift.update(req.body);
    saved = true;

    // The record now points at the new image, so the old file can go
    if (newImage && oldImage && oldImage.startsWith('/uploads/')) {
      await removeStoredFiles([oldImage], { keep: [newImage] });
    }

    res.status(200).json({
      success: true,
      message: 'Gift updated successfully',
      data: gift
    });
  } catch (error) {
    if (!saved) await removeStoredFiles([newImage]);
    console.error('Update gift error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while updating gift'
    });
  }
};

/**
 * @desc    Delete gift
 * @route   DELETE /api/gifts/:id
 * @access  Private (Admin)
 */
export const deleteGift = async (req, res) => {
  try {
    const gift = await Gift.findByPk(req.params.id);

    if (!gift) {
      return res.status(404).json({
        success: false,
        message: 'Gift not found'
      });
    }

    // FILE-005: a gift that orders or offline claims still point at is deactivated instead of deleted, and keeps its image
    // (order history / claim lists display it). Only an unreferenced gift is deleted, and its image goes after the delete succeeded.
    const [orderRefs, claimRefs] = await Promise.all([
      Order.count({ where: { giftId: gift.id } }),
      OfflineGiftClaim.count({ where: { giftId: gift.id } })
    ]);
    if (orderRefs + claimRefs > 0) {
      await gift.update({ status: false });
      return res.status(200).json({
        success: true,
        deactivated: true,
        message: 'Gift is used in orders or claims, so it was deactivated instead of deleted'
      });
    }

    const image = gift.image;
    await gift.destroy();
    if (image && image.startsWith('/uploads/')) await removeStoredFiles([image]);

    res.status(200).json({
      success: true,
      message: 'Gift deleted successfully'
    });
  } catch (error) {
    console.error('Delete gift error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while deleting gift'
    });
  }
};

/**
 * @desc    Get all offline gift claims
 * @route   GET /api/gifts/claims
 * @access  Private (Admin)
 */
export const getOfflineClaims = async (req, res) => {
  try {
    // PERF-004: server-side paging, search and "today only" (was: every claim, paged in the browser)
    const { page, limit, offset } = getAdminPagination(req.query, 15);
    const search = String(req.query.search || '').trim().slice(0, 100);
    const filter = {};
    const and = [];
    if (search) {
      const like = { [Op.like]: `%${search.replace(/[\\%_]/g, (ch) => '\\' + ch)}%` };
      and.push({ [Op.or]: [
        { '$user.name$': like }, { '$user.phone$': like }, { '$gift.product_name$': like }, { status: like }
      ] });
    }
    if (req.query.today === 'true') {
      const start = startOfShopDay(); // LOG-020
      and.push(where(col('OfflineGiftClaim.created_at'), Op.gte, start)); // the table's real column name is created_at
    }
    if (and.length) filter[Op.and] = and;

    const { count, rows: claims } = await OfflineGiftClaim.findAndCountAll({
      where: filter,
      include: [
        { model: User, as: 'user', attributes: ['id', 'name', 'phone', 'email'] },
        { model: Gift, as: 'gift' }
      ],
      order: [['created_at', 'DESC'], ['id', 'DESC']],
      limit,
      offset,
      distinct: true,
      subQuery: false
    });

    res.status(200).json({
      success: true,
      data: claims,
      pagination: {
        currentPage: page,
        totalPages: Math.max(1, Math.ceil(count / limit)),
        totalItems: count,
        itemsPerPage: limit
      }
    });
  } catch (error) {
    console.error('Get offline claims error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching claims'
    });
  }
};

/**
 * @desc    Update offline gift claim status
 * @route   PUT /api/gifts/claims/:id
 * @access  Private (Admin)
 */
export const updateClaimStatus = async (req, res) => {
  try {
    const { status } = req.body;
    const claim = await OfflineGiftClaim.findByPk(req.params.id);

    if (!claim) {
      return res.status(404).json({
        success: false,
        message: 'Claim not found'
      });
    }

    await claim.update({ status });

    res.status(200).json({
      success: true,
      message: 'Claim status updated',
      data: claim
    });
  } catch (error) {
    console.error('Update claim status error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while updating claim'
    });
  }
};

/**
 * @desc    Get the logged-in user's own claimed/won gifts (online orders + offline QR scans)
 * @route   GET /api/gifts/my-claims
 * @access  Private
 */
export const getMyClaimedGifts = async (req, res) => {
  try {
    const userId = req.user.id;

    const [onlineOrders, offlineClaims] = await Promise.all([
      Order.findAll({
        where: { userId, giftStatus: 'won' },
        include: [{ model: Gift, as: 'gift' }],
        order: [['created_at', 'DESC']]
      }),
      OfflineGiftClaim.findAll({
        where: { userId, status: 'won' },
        include: [{ model: Gift, as: 'gift' }],
        order: [['created_at', 'DESC']]
      })
    ]);

    const claimed = [
      ...onlineOrders
        .filter(o => o.gift)
        .map(o => ({
          id: `order-${o.id}`,
          source: 'online',
          gift: o.gift,
          orderId: o.id,
          orderNumber: o.orderNumber,
          claimedAt: o.createdAt
        })),
      ...offlineClaims
        .filter(c => c.gift)
        .map(c => ({
          id: `offline-${c.id}`,
          source: 'offline',
          gift: c.gift,
          billNumber: c.billNumber,
          purchasedAmount: c.purchasedAmount,
          claimedAt: c.createdAt
        }))
    ].sort((a, b) => new Date(b.claimedAt) - new Date(a.claimedAt));

    res.status(200).json({
      success: true,
      data: claimed
    });
  } catch (error) {
    console.error('Get my claimed gifts error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching your claimed gifts'
    });
  }
};
