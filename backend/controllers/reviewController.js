import { Review, ReviewVote, Product, User, Order, Sequelize, sequelize } from '../models/index.js';
import { getPagination } from '../utils/pagination.js';

const MAX_COMMENT_LENGTH = 1000;
// A review counts (rating, product page, statistics) only when it is approved and active.
const VISIBLE = { isApproved: true, isActive: true };

/** Integer 1..5 (accepts "4" from forms), otherwise null. */
const parseRating = (value) => {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
};

/** Positive integer id, otherwise null. */
const parseId = (value) => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
};

/**
 * LOG-014: has this user received (order delivered) the product?
 * order_items is a MySQL JSON array of { productId, ... }; Op.contains generated PostgreSQL syntax and failed.
 * Matches productId stored as number or as string.
 */
export const hasDeliveredPurchase = async (userId, productId) => {
  const contains = (candidate) =>
    sequelize.where(sequelize.fn('JSON_CONTAINS', sequelize.col('order_items'), JSON.stringify(candidate)), 1);
  const order = await Order.findOne({
    where: {
      userId,
      orderStatus: 'delivered',
      [Sequelize.Op.or]: [contains({ productId }), contains({ productId: String(productId) })]
    },
    attributes: ['id']
  });
  return !!order;
};

/**
 * @desc    Get reviews for a product
 * @route   GET /api/products/:productId/reviews
 * @access  Public
 */
export const getProductReviews = async (req, res) => {
  try {
    const productId = parseId(req.params.productId);
    if (!productId) {
      return res.status(400).json({ success: false, message: 'Valid product ID is required' });
    }
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 50);
    const offset = (page - 1) * limit;
    const rating = parseRating(req.query.rating);

    const where = { productId, ...VISIBLE };
    if (rating) where.rating = rating;

    const { count, rows: reviews } = await Review.findAndCountAll({
      where,
      limit,
      offset,
      order: [['created_at', 'DESC']],
      include: [
        {
          model: User,
          as: 'user',
          attributes: ['id', 'name', 'slug']
        }
      ]
    });

    // Statistics over ALL visible reviews (not only the ?rating= filter).
    // LOG-014: this GET no longer writes Product.rating - that is done when a review is created/changed/moderated.
    const stats = await Review.findOne({
      where: { productId, ...VISIBLE },
      attributes: [
        [Sequelize.fn('AVG', Sequelize.col('rating')), 'averageRating'],
        [Sequelize.fn('COUNT', Sequelize.col('id')), 'totalReviews']
      ],
      raw: true
    });

    // Get rating distribution
    const ratingDistribution = await Review.findAll({
      where: { productId, ...VISIBLE },
      attributes: [
        'rating',
        [Sequelize.fn('COUNT', Sequelize.col('id')), 'count']
      ],
      group: ['rating'],
      order: [['rating', 'DESC']]
    });

    res.status(200).json({
      success: true,
      data: {
        reviews,
        statistics: {
          averageRating: parseFloat(stats?.averageRating || 0),
          totalReviews: parseInt(stats?.totalReviews || 0, 10),
          ratingDistribution
        },
        pagination: {
          currentPage: page,
          totalPages: Math.ceil(count / limit),
          totalItems: count,
          itemsPerPage: limit
        }
      }
    });
  } catch (error) {
    console.error('Get product reviews error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching reviews'
    });
  }
};

/**
 * @desc    Create a review
 * @route   POST /api/reviews
 * @access  Private (Customer)
 */
export const createReview = async (req, res) => {
  try {
    const productId = parseId(req.body.productId);
    const rating = parseRating(req.body.rating);
    const comment = typeof req.body.comment === 'string' ? req.body.comment.trim() : '';

    // Validate required fields
    if (!productId || req.body.rating === undefined || req.body.rating === null || req.body.rating === '') {
      return res.status(400).json({
        success: false,
        message: 'Product ID and rating are required'
      });
    }

    if (!rating) {
      return res.status(400).json({
        success: false,
        message: 'Rating must be a whole number between 1 and 5'
      });
    }

    if (comment.length > MAX_COMMENT_LENGTH) {
      return res.status(400).json({ success: false, message: `Comment must not exceed ${MAX_COMMENT_LENGTH} characters` });
    }

    // Check if product exists
    const product = await Product.findByPk(productId, { attributes: ['id'] });
    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    // Only customers who received the product (delivered order) can review it
    if (!(await hasDeliveredPurchase(req.user.id, productId))) {
      return res.status(403).json({
        success: false,
        message: 'You must purchase this product before reviewing it'
      });
    }

    // Check if user already reviewed this product
    const existingReview = await Review.findOne({
      where: {
        productId,
        userId: req.user.id
      }
    });

    if (existingReview) {
      return res.status(400).json({
        success: false,
        message: 'You have already reviewed this product'
      });
    }

    // Create review. LOG-014: reviews from verified (delivered) purchases are published immediately;
    // staff can hide one later via PUT /api/reviews/admin/:id/approval. (The old code saved isApproved=false
    // and nothing could ever approve it, so no rating was ever shown.)
    const review = await Review.create({
      productId,
      userId: req.user.id,
      rating,
      comment: comment || null,
      isApproved: true
    });

    // Update product rating
    await updateProductRating(productId);

    // Get created review with user details
    const createdReview = await Review.findByPk(review.id, {
      include: [
        {
          model: User,
          as: 'user',
          attributes: ['id', 'name', 'slug']
        },
        {
          model: Product,
          as: 'product',
          attributes: ['id', 'name', 'slug']
        }
      ]
    });

    res.status(201).json({
      success: true,
      message: 'Review submitted successfully',
      data: createdReview
    });
  } catch (error) {
    console.error('Create review error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while creating review'
    });
  }
};

/**
 * @desc    Update a review
 * @route   PUT /api/reviews/:id
 * @access  Private (Customer/Owner)
 */
export const updateReview = async (req, res) => {
  try {
    const review = await Review.findByPk(req.params.id);

    if (!review) {
      return res.status(404).json({
        success: false,
        message: 'Review not found'
      });
    }

    // Check ownership
    if (review.userId !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to update this review'
      });
    }

    const changes = {};
    if (req.body.rating !== undefined) {
      const rating = parseRating(req.body.rating);
      if (!rating) {
        return res.status(400).json({ success: false, message: 'Rating must be a whole number between 1 and 5' });
      }
      changes.rating = rating;
    }
    if (req.body.comment !== undefined) {
      const comment = typeof req.body.comment === 'string' ? req.body.comment.trim() : '';
      if (comment.length > MAX_COMMENT_LENGTH) {
        return res.status(400).json({ success: false, message: `Comment must not exceed ${MAX_COMMENT_LENGTH} characters` });
      }
      changes.comment = comment || null;
    }

    // Update review
    await review.update(changes);

    // Update product rating
    await updateProductRating(review.productId);

    // Get updated review with user details
    const updatedReview = await Review.findByPk(review.id, {
      include: [
        {
          model: User,
          as: 'user',
          attributes: ['id', 'name', 'slug']
        },
        {
          model: Product,
          as: 'product',
          attributes: ['id', 'name', 'slug']
        }
      ]
    });

    res.status(200).json({
      success: true,
      message: 'Review updated successfully',
      data: updatedReview
    });
  } catch (error) {
    console.error('Update review error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while updating review'
    });
  }
};

/**
 * @desc    Delete a review
 * @route   DELETE /api/reviews/:id
 * @access  Private (Customer/Owner or Admin)
 */
export const deleteReview = async (req, res) => {
  try {
    const review = await Review.findByPk(req.params.id);

    if (!review) {
      return res.status(404).json({
        success: false,
        message: 'Review not found'
      });
    }

    // Check ownership
    if (review.userId !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to delete this review'
      });
    }

    const productId = review.productId;

    // Delete review
    await review.destroy();

    // Update product rating
    await updateProductRating(productId);

    res.status(200).json({
      success: true,
      message: 'Review deleted successfully'
    });
  } catch (error) {
    console.error('Delete review error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while deleting review'
    });
  }
};

/**
 * @desc    Mark review as helpful
 * @route   POST /api/reviews/:id/helpful
 * @access  Private (Customer)
 */
export const markHelpful = async (req, res) => {
  try {
    const review = await Review.findByPk(req.params.id);

    if (!review) {
      return res.status(404).json({
        success: false,
        message: 'Review not found'
      });
    }

    // LOG-015: one helpful vote per customer and review. Nobody votes on their own review.
    if (Number(review.userId) === Number(req.user.id)) {
      return res.status(400).json({
        success: false,
        message: 'You cannot mark your own review as helpful'
      });
    }

    // the vote row and the counter change together (unique review_id + user_id decides who is first)
    const t = await sequelize.transaction();
    let counted = false;
    try {
      const [, created] = await ReviewVote.findOrCreate({
        where: { reviewId: review.id, userId: req.user.id },
        defaults: { reviewId: review.id, userId: req.user.id },
        transaction: t
      });
      if (created) {
        await review.increment('helpfulCount', { transaction: t });
        counted = true;
      }
      await t.commit();
    } catch (voteError) {
      await t.rollback();
      throw voteError;
    }

    await review.reload();

    res.status(200).json({
      success: true,
      message: counted ? 'Review marked as helpful' : 'You already marked this review as helpful',
      data: {
        id: review.id,
        helpfulCount: review.helpfulCount,
        alreadyVoted: !counted
      }
    });
  } catch (error) {
    console.error('Mark helpful error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while marking review as helpful'
    });
  }
};

/**
 * @desc    Get user's reviews
 * @route   GET /api/users/me/reviews
 * @access  Private (Customer)
 */
export const getMyReviews = async (req, res) => {
  try {
    const { page, limit, offset } = getPagination(req.query, { defaultLimit: 10 }); // PERF-001: capped page size

    const { count, rows: reviews } = await Review.findAndCountAll({
      where: { userId: req.user.id },
      limit: parseInt(limit),
      offset: parseInt(offset),
      order: [['created_at', 'DESC']],
      include: [
        {
          model: Product,
          as: 'product',
          attributes: ['id', 'name', 'slug', 'images']
        }
      ]
    });

    res.status(200).json({
      success: true,
      data: {
        reviews,
        pagination: {
          currentPage: parseInt(page),
          totalPages: Math.ceil(count / limit),
          totalItems: count,
          itemsPerPage: parseInt(limit)
        }
      }
    });
  } catch (error) {
    console.error('Get my reviews error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching reviews'
    });
  }
};

/**
 * @desc    List reviews for moderation (newest first)
 * @route   GET /api/reviews/admin/all?productId=&status=visible|hidden&page=&limit=
 * @access  Private (Admin / Subadmin)
 */
export const getAllReviewsAdmin = async (req, res) => {
  try {
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
    const where = {};
    const productId = parseId(req.query.productId);
    if (productId) where.productId = productId;
    if (req.query.status === 'visible') where.isApproved = true;
    if (req.query.status === 'hidden') where.isApproved = false;

    const { count, rows } = await Review.findAndCountAll({
      where,
      limit,
      offset: (page - 1) * limit,
      order: [['created_at', 'DESC']],
      include: [
        { model: User, as: 'user', attributes: ['id', 'name', 'phone'] },
        { model: Product, as: 'product', attributes: ['id', 'name', 'slug'] }
      ]
    });

    res.status(200).json({
      success: true,
      data: {
        reviews: rows,
        pagination: { currentPage: page, totalPages: Math.ceil(count / limit), totalItems: count, itemsPerPage: limit }
      }
    });
  } catch (error) {
    console.error('Admin get reviews error:', error);
    res.status(500).json({ success: false, message: 'Server error while fetching reviews' });
  }
};

/**
 * @desc    Hide or re-publish a review (moderation); recomputes the product rating
 * @route   PUT /api/reviews/admin/:id/approval   body: { isApproved: true|false }
 * @access  Private (Admin / Subadmin)
 */
export const setReviewApproval = async (req, res) => {
  try {
    if (typeof req.body?.isApproved !== 'boolean') {
      return res.status(400).json({ success: false, message: 'isApproved must be true or false' });
    }
    const review = await Review.findByPk(req.params.id);
    if (!review) {
      return res.status(404).json({ success: false, message: 'Review not found' });
    }

    await review.update({ isApproved: req.body.isApproved });
    await updateProductRating(review.productId);
    console.log(`[review-moderation] review=${review.id} product=${review.productId} isApproved=${req.body.isApproved} by user=${req.user.id}`);

    res.status(200).json({ success: true, message: req.body.isApproved ? 'Review published' : 'Review hidden', data: review });
  } catch (error) {
    console.error('Set review approval error:', error);
    res.status(500).json({ success: false, message: 'Server error while updating review' });
  }
};

/**
 * Helper function to update product rating (visible reviews only)
 */
export const updateProductRating = async (productId) => {
  try {
    const stats = await Review.findOne({
      where: { productId, ...VISIBLE },
      attributes: [
        [Sequelize.fn('AVG', Sequelize.col('rating')), 'averageRating'],
        [Sequelize.fn('COUNT', Sequelize.col('id')), 'totalReviews']
      ],
      raw: true
    });

    if (stats) {
      await Product.update(
        {
          // products.rating is DECIMAL(3,2)
          rating: Math.round(parseFloat(stats.averageRating || 0) * 100) / 100,
          totalReviews: parseInt(stats.totalReviews || 0, 10)
        },
        { where: { id: productId } }
      );
    }
  } catch (error) {
    console.error('Update product rating error:', error);
  }
};