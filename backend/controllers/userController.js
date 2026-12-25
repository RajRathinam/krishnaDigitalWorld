import { User, Order, Review, Cart, Product } from '../models/index.js';
import { sanitizeUserForPublic } from '../utils/helpers.js';
import { isLikelyFcmToken } from '../services/notificationService.js';
import { getPagination } from '../utils/pagination.js';
import { pickProfileFields } from '../utils/profileFields.js';
import { removeStoredFiles } from '../utils/fileCleanup.js';

/**
 * @desc    Get public user profile by slug
 * @route   GET /api/users/public/:slug
 * @access  Public
 */
export const getPublicProfile = async (req, res) => {
  try {
    const { slug } = req.params;
    
    // SEC-018: public and unauthenticated, so only customer accounts can be found (staff accounts answer 404, like an unknown
    // slug), and only harmless fields come back - no id, role, verification flag or order/review counts.
    if (typeof slug !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(slug)) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    const user = await User.findOne({
      where: { slug, isActive: true, role: 'customer' },
      attributes: ['name', 'slug', 'created_at']
    });
    
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }
    
    const publicProfile = {
      name: user.name,
      slug: user.slug,
      memberSince: user.createdAt
    };
    
    res.status(200).json({
      success: true,
      data: publicProfile
    });
  } catch (error) {
    console.error('Get public profile error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching public profile'
    });
  }
};

/**
 * @desc    Get user's own profile
 * @route   GET /api/users/profile
 * @access  Private (Customer)
 */
export const getUserProfile = async (req, res) => {
  try {
    const user = await User.findByPk(req.user.id, {
      include: [
        {
          model: Order,
          as: 'orders',
          attributes: ['id', 'orderNumber', 'totalPrice', 'orderStatus', 'created_at'],
          limit: 5,
          order: [['created_at', 'DESC']]
        }
      ]
    });
    
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }
    
    res.status(200).json({
      success: true,
      data: user
    });
  } catch (error) {
    console.error('Get user profile error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching user profile'
    });
  }
};

/**
 * @desc    Update user's own profile
 * @route   PUT /api/users/profile
 * @access  Private (Customer)
 */
export const updateProfile = async (req, res) => {
  try {
    const user = await User.findByPk(req.user.id);
    
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }
    
    // SEC-014: allow-list (name, email, dateOfBirth, address) - role, phone, isVerified, giftReceived, otp counters, ... are ignored
    const updateData = pickProfileFields(req.body);
    
    // Check for uploaded profile image
    let oldImage = null;
    if (req.uploadedFiles && req.uploadedFiles.length > 0) {
      oldImage = user.profileImage;
      updateData.profileImage = req.uploadedFiles[0].url;
    }
    
    // Update user
    await user.update(updateData);

    // The old image is deleted only after the update succeeded (FILE-003 pattern)
    if (oldImage && oldImage.startsWith('/uploads/')) {
      await removeStoredFiles([oldImage], { keep: [updateData.profileImage] });
    }
    
    // Get updated user
    const updatedUser = await User.findByPk(req.user.id);
    
    res.status(200).json({
      success: true,
      message: 'Profile updated successfully',
      data: updatedUser
    });
  } catch (error) {
    console.error('Update profile error:', error);
    
    if (error.name === 'SequelizeUniqueConstraintError') {
      const field = error.errors[0].path;
      return res.status(400).json({
        success: false,
        message: `${field} already exists`
      });
    }
    
    res.status(500).json({
      success: false,
      message: 'Server error while updating profile'
    });
  }
};

/**
 * @desc    Complete user profile (add DOB and address)
 * @route   POST /api/users/complete-profile
 * @access  Private (Customer)
 */
export const completeProfile = async (req, res) => {
  try {
    const user = await User.findByPk(req.user.id);
    
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }
    
    const updateData = {};
    
    if (req.body.dateOfBirth) {
      updateData.dateOfBirth = req.body.dateOfBirth;
    }
    
    if (req.body.address) {
      updateData.address = req.body.address;
    }
    
    if (Object.keys(updateData).length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No data provided to complete profile'
      });
    }
    
    await user.update(updateData);
    
    const updatedUser = await User.findByPk(req.user.id);
    
    res.status(200).json({
      success: true,
      message: 'Profile completed successfully',
      data: updatedUser
    });
  } catch (error) {
    console.error('Complete profile error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while completing profile'
    });
  }
};

/**
 * @desc    Get user's cart
 * @route   GET /api/users/cart
 * @access  Private (Customer)
 */
export const getUserCart = async (req, res) => {
  try {
    const cart = await Cart.findOne({
      where: { userId: req.user.id },
      include: [
        {
          model: User,
          as: 'user',
          attributes: ['id', 'name', 'slug']
        }
      ]
    });
    
    if (!cart) {
      // Create empty cart if doesn't exist
      const newCart = await Cart.create({
        userId: req.user.id,
        items: [],
        totalAmount: 0
      });
      
      return res.status(200).json({
        success: true,
        data: newCart
      });
    }
    
    res.status(200).json({
      success: true,
      data: cart
    });
  } catch (error) {
    console.error('Get user cart error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching cart'
    });
  }
};

/**
 * @desc    Get user's orders
 * @route   GET /api/users/orders
 * @access  Private (Customer)
 */
export const getUserOrders = async (req, res) => {
  try {
    const { page, limit, offset } = getPagination(req.query, { defaultLimit: 10 }); // PERF-001: capped page size
    
    const orders = await Order.findAndCountAll({
      where: { userId: req.user.id },
      limit: parseInt(limit),
      offset: parseInt(offset),
      order: [['created_at', 'DESC']]
    });
    
    res.status(200).json({
      success: true,
      data: {
        orders: orders.rows,
        pagination: {
          currentPage: parseInt(page),
          totalPages: Math.ceil(orders.count / limit),
          totalItems: orders.count,
          itemsPerPage: parseInt(limit)
        }
      }
    });
  } catch (error) {
    console.error('Get user orders error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching orders'
    });
  }
};

/**
 * @desc    Get user's reviews
 * @route   GET /api/users/reviews
 * @access  Private (Customer)
 */
export const getUserReviews = async (req, res) => {
  try {
    const { page, limit, offset } = getPagination(req.query, { defaultLimit: 10 }); // PERF-001: capped page size
    
    const reviews = await Review.findAndCountAll({
      where: { userId: req.user.id },
      limit: parseInt(limit),
      offset: parseInt(offset),
      order: [['created_at', 'DESC']],
      include: [
        {
          model: User,
          as: 'user',
          attributes: ['id', 'name', 'slug']
        },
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
        reviews: reviews.rows,
        pagination: {
          currentPage: parseInt(page),
          totalPages: Math.ceil(reviews.count / limit),
          totalItems: reviews.count,
          itemsPerPage: parseInt(limit)
        }
      }
    });
  } catch (error) {
    console.error('Get user reviews error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching reviews'
    });
  }
};

/**
 * @desc    Save the user's FCM device push token (body: { fcmToken }; { pushToken } is still accepted)
 * @route   POST /api/users/push-token
 * @access  Private (Customer)
 */
export const savePushToken = async (req, res) => {
  try {
    const pushToken = req.body?.fcmToken ?? req.body?.pushToken;

    if (!isLikelyFcmToken(pushToken)) {
      return res.status(400).json({
        success: false,
        message: 'A valid FCM device token is required'
      });
    }
    
    const user = await User.findByPk(req.user.id);
    
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }
    
    // one device token per user: the same phone used by another account is taken away from that account first
    await User.update({ fcmToken: null }, { where: { fcmToken: pushToken } });
    await user.update({ fcmToken: pushToken });
    
    res.status(200).json({
      success: true,
      message: 'Push token saved successfully'
    });
  } catch (error) {
    console.error('Save push token error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while saving push token'
    });
  }
};