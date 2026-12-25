import { User, Otp, Coupon, UserCoupon } from '../models/index.js';
import { revokeToken } from '../utils/tokenRevocation.js'; // SEC-011
import { clearTokenCookie } from '../utils/jwt.js';
import { Op } from 'sequelize';
import { generateToken } from '../utils/jwt.js';
import { generateUniqueSlug } from '../utils/slugGenerator.js';

// PERF-005: one indexed lookup per candidate instead of loading every user slug into memory
const userSlugExists = async (slug) => (await User.count({ where: { slug } })) > 0;
import { createOTP, verifyOTP } from './otpService.js';
import { validateRegistration, validateLogin } from '../utils/validators.js';
import { deleteImages } from '../middleware/upload.js';
import { removeStoredFiles } from '../utils/fileCleanup.js';
import { generateCouponCode } from '../utils/secureRandom.js';
import { pickProfileFields } from '../utils/profileFields.js';
import crypto from 'crypto';

// ---- Play Store reviewer ("test") account (SEC-003) ----
// Configured ONLY through .env and disabled unless all three are set:
//   REVIEW_ACCOUNT_ENABLED=true, REVIEW_ACCOUNT_PHONE=<phone>, REVIEW_ACCOUNT_OTP=<6 digits>
// The OTP is never returned in API responses or logged. 5 wrong OTPs lock the account for 15 minutes.
// The bypass only ever works for a customer-role account.
const reviewPhone = () => (process.env.REVIEW_ACCOUNT_PHONE || '').trim();
const reviewOtp = () => (process.env.REVIEW_ACCOUNT_OTP || '').trim();
const isReviewAccountEnabled = () =>
  process.env.REVIEW_ACCOUNT_ENABLED === 'true' && reviewPhone().length > 0 && /^\d{6}$/.test(reviewOtp());

/**
 * Check if phone number belongs to the (enabled) reviewer account
 */
const isTestUser = (phone) => {
  return isReviewAccountEnabled() && String(phone || '').trim() === reviewPhone();
};

const REVIEW_MAX_ATTEMPTS = 5;
const REVIEW_LOCK_MS = 15 * 60 * 1000;
const reviewOtpFailures = { count: 0, lockedUntil: 0 };

/**
 * Verify the reviewer account OTP with attempt limiting (constant-time compare)
 */
const verifyReviewOtp = (otp) => {
  const now = Date.now();
  if (reviewOtpFailures.lockedUntil > now) {
    return { success: false, code: 'OTP_ATTEMPTS_EXCEEDED', message: 'Too many incorrect attempts. Please try again after 15 minutes.' };
  }
  const input = Buffer.from(String(otp || ''));
  const expected = Buffer.from(reviewOtp());
  if (input.length === expected.length && crypto.timingSafeEqual(input, expected)) {
    reviewOtpFailures.count = 0;
    return { success: true };
  }
  reviewOtpFailures.count += 1;
  if (reviewOtpFailures.count >= REVIEW_MAX_ATTEMPTS) {
    reviewOtpFailures.count = 0;
    reviewOtpFailures.lockedUntil = now + REVIEW_LOCK_MS;
    console.warn('[otp-security] reviewer account locked for 15 minutes after repeated failed OTP attempts');
    return { success: false, code: 'OTP_ATTEMPTS_EXCEEDED', message: 'Too many incorrect attempts. Please try again after 15 minutes.' };
  }
  const left = REVIEW_MAX_ATTEMPTS - reviewOtpFailures.count;
  return { success: false, message: `Invalid OTP. ${left} attempt${left === 1 ? '' : 's'} left.` };
};

// The reviewer bypass must never log anyone into a staff account
const REVIEW_ROLE_ERROR = { success: false, message: 'This account cannot log in with this method. Please contact support.' };

/**
 * Check if user can send OTP (max 3 times per day)
 * Returns { canSend: boolean, remainingAttempts: number, message: string }
 */
export const checkOTPLimit = async (phone) => {
  try {
    const user = await User.findOne({
      where: { phone },
      attributes: ['id', 'otpSendCount', 'otpLastResetDate']
    });

    if (!user) {
      // For new registrations, allow OTP sending
      return { canSend: true, remainingAttempts: 3, message: 'OK' };
    }

    const today = new Date().toISOString().split('T')[0];
    
    // Handle otpLastResetDate - it could be null, a string, or a Date object
    let lastResetDate = null;
    if (user.otpLastResetDate) {
      if (typeof user.otpLastResetDate === 'string') {
        lastResetDate = user.otpLastResetDate;
      } else if (user.otpLastResetDate instanceof Date) {
        lastResetDate = user.otpLastResetDate.toISOString().split('T')[0];
      }
    }

    // If it's a new day or never set, reset the count
    if (lastResetDate !== today) {
      await user.update({
        otpSendCount: 0,
        otpLastResetDate: today
      });
      return { canSend: true, remainingAttempts: 3, message: 'OK' };
    }

    // Check if user has reached the limit (3 times per day)
    const MAX_OTP_ATTEMPTS = 3;
    if (user.otpSendCount >= MAX_OTP_ATTEMPTS) {
      return {
        canSend: false,
        remainingAttempts: 0,
        message: `OTP limit reached. You can send OTP again tomorrow.`
      };
    }

    return {
      canSend: true,
      remainingAttempts: MAX_OTP_ATTEMPTS - user.otpSendCount,
      message: 'OK'
    };
  } catch (error) {
    console.error('Error checking OTP limit:', error);
    throw error;
  }
};

/**
 * Increment OTP send count for user
 */
export const incrementOTPSendCount = async (phone) => {
  try {
    const user = await User.findOne({
      where: { phone }
    });

    if (!user) return;

    const today = new Date().toISOString().split('T')[0];
    
    // Handle otpLastResetDate - it could be null, a string, or a Date object
    let lastResetDate = null;
    if (user.otpLastResetDate) {
      if (typeof user.otpLastResetDate === 'string') {
        lastResetDate = user.otpLastResetDate;
      } else if (user.otpLastResetDate instanceof Date) {
        lastResetDate = user.otpLastResetDate.toISOString().split('T')[0];
      }
    }

    if (lastResetDate !== today) {
      // New day, reset count to 1
      await user.update({
        otpSendCount: 1,
        otpLastResetDate: today
      });
    } else {
      // Same day, increment count
      await user.update({
        otpSendCount: user.otpSendCount + 1
      });
    }
  } catch (error) {
    console.error('Error incrementing OTP send count:', error);
    throw error;
  }
};

/**
 * Generate a unique coupon code with 6 characters (mix of uppercase and lowercase)
 */
const generateUniqueCouponCode = () => generateCouponCode(); // SEC-023: crypto.randomInt based

/**
 * Create welcome gift coupon for new user
 */
const createWelcomeGiftCoupon = async (userId) => {
  try {
    const coupon = await Coupon.create({
      code: generateUniqueCouponCode(),
      description: 'Welcome to our store! Enjoy this special 10% discount on your first purchase.',
      discountType: 'percentage',
      discountValue: 10, // 10% discount
      minOrderAmount: 0,
      maxDiscount: 100,
      validFrom: new Date(),
      validUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // Valid for 30 days
      usageLimit: 1,
      isSingleUse: true,
      isActive: true
    });

    // Assign coupon to user
    await UserCoupon.create({
      userId,
      couponId: coupon.id,
      isUsed: false
    });

    return coupon;
  } catch (error) {
    console.error('Error creating welcome gift coupon:', error);
    throw error;
  }
};

/**
 * Register a new user
 */
export const registerUser = async (userData) => {
  try {
    // Validate user data
    const validation = validateRegistration(userData);
    if (!validation.isValid) {
      return {
        success: false,
        errors: validation.errors
      };
    }

    // Check if user already exists
    const existingUser = await User.findOne({
      where: {
        phone: userData.phone
      }
    });

    if (existingUser) {
      return {
        success: false,
        message: 'User with this phone number already exists'
      };
    }

    // Check if email exists (if provided)
    if (userData.email) {
      const existingEmail = await User.findOne({
        where: {
          email: userData.email
        }
      });

      if (existingEmail) {
        return {
          success: false,
          message: 'User with this email already exists'
        };
      }
    }

    // Generate unique slug
    const slug = await generateUniqueSlug(userData.name, userSlugExists);

    // Create user (not verified yet)
    const user = await User.create({
      name: userData.name,
      phone: userData.phone,
      email: userData.email || null,
      role: 'customer',
      slug,
      isVerified: false,
      additionalAddresses: []
    });

    // For the reviewer account, don't send an SMS (OTP is configured in .env and never revealed)
    if (isTestUser(userData.phone)) {
      return {
        success: true,
        message: 'Registration successful. OTP sent for verification.',
        userId: user.id,
        phone: user.phone,
        slug: user.slug
      };
    }

    // Check OTP limit (max 3 times per day)
    const otpLimitCheck = await checkOTPLimit(userData.phone);
    if (!otpLimitCheck.canSend) {
      return {
        success: false,
        message: otpLimitCheck.message
      };
    }

    // Generate OTP for verification (for real users)
    const otpResult = await createOTP(userData.phone, 'register');

    // Increment OTP send count
    await incrementOTPSendCount(userData.phone);

    return {
      success: true,
      message: 'Registration successful. OTP sent for verification.',
      userId: user.id,
      phone: user.phone,
      slug: user.slug,
      remainingAttempts: otpLimitCheck.remainingAttempts - 1
    };
  } catch (error) {
    console.error('Error registering user:', error);

    // Handle unique constraint errors
    if (error.name === 'SequelizeUniqueConstraintError') {
      const field = error.errors[0].path;
      return {
        success: false,
        message: `${field} already exists`
      };
    }

    throw error;
  }
};

/**
 * Complete registration by verifying OTP
 */
export const completeRegistration = async (phone, otp) => {
  try {
    let otpResult;

    // Reviewer account: OTP from .env, with attempt limiting
    if (isTestUser(phone)) {
      otpResult = verifyReviewOtp(otp);
      if (!otpResult.success) {
        return otpResult;
      }
    } else {
      // Normal OTP verification for real users
      otpResult = await verifyOTP(phone, otp, 'register');
      if (!otpResult.success) {
        return otpResult;
      }
    }

    // Find user
    const user = await User.findOne({
      where: { phone }
    });

    if (!user) {
      return {
        success: false,
        message: 'User not found'
      };
    }

    if (isTestUser(phone) && user.role !== 'customer') {
      return { ...REVIEW_ROLE_ERROR };
    }

    // Mark user as verified
    await user.update({ isVerified: true });

    // Generate welcome gift coupon for first-time registration
    if (!user.giftReceived) {
      await createWelcomeGiftCoupon(user.id);
      await user.update({ giftReceived: true });
    }

    // Generate JWT token
    const token = generateToken(user);

    return {
      success: true,
      message: 'Registration completed successfully',
      token,
      user: {
        id: user.id,
        name: user.name,
        phone: user.phone,
        slug: user.slug,
        role: user.role,
        isVerified: user.isVerified,
        address: user.address,
        profileImage: user.profileImage,
        additionalAddresses: user.additionalAddresses || []
      }
    };
  } catch (error) {
    console.error('Error completing registration:', error);
    throw error;
  }
};

/**
 * Login user
 */
export const loginUser = async (loginData) => {
  try {
    // Validate login data
    const validation = validateLogin(loginData);
    if (!validation.isValid) {
      return {
        success: false,
        errors: validation.errors
      };
    }

    // Find user
    const user = await User.findOne({
      where: { phone: loginData.phone }
    });

    if (!user) {
      // If test user doesn't exist and trying to login with test phone
      if (isTestUser(loginData.phone)) {
        // Same response as a normal login: never reveal the OTP or that this is the reviewer account
        return {
          success: true,
          message: 'OTP sent for login verification',
          phone: loginData.phone
        };
      }
      
      return {
        success: false,
        message: 'User not found. Please register first.'
      };
    }

    // Check if user is active
    if (!user.isActive) {
      return {
        success: false,
        message: 'Account is deactivated. Please contact support.'
      };
    }

    // Reviewer account: no SMS; same response as a normal login (OTP is configured in .env, never revealed)
    if (isTestUser(loginData.phone)) {
      if (user.role !== 'customer') {
        return { ...REVIEW_ROLE_ERROR };
      }
      return {
        success: true,
        message: 'OTP sent for login verification',
        phone: user.phone
      };
    }

    // Check OTP limit (max 3 times per day)
    const otpLimitCheck = await checkOTPLimit(loginData.phone);
    if (!otpLimitCheck.canSend) {
      return {
        success: false,
        message: otpLimitCheck.message
      };
    }

    // Generate OTP for login verification (for real users)
    const otpResult = await createOTP(loginData.phone, 'login');

    // Increment OTP send count
    await incrementOTPSendCount(loginData.phone);

    return {
      success: true,
      message: 'OTP sent for login verification',
      phone: user.phone,
      remainingAttempts: otpLimitCheck.remainingAttempts - 1
    };
  } catch (error) {
    console.error('Error in login:', error);
    throw error;
  }
};

/**
 * Complete login by verifying OTP
 */
export const completeLogin = async (phone, otp) => {
  try {
    let otpResult;

    // Reviewer account: OTP from .env, with attempt limiting
    if (isTestUser(phone)) {
      otpResult = verifyReviewOtp(otp);
      if (!otpResult.success) {
        return otpResult;
      }
    } else {
      // Normal OTP verification for real users
      otpResult = await verifyOTP(phone, otp, 'login');
      if (!otpResult.success) {
        return otpResult;
      }
    }

    // Find user (or create if test user doesn't exist)
    let user = await User.findOne({
      where: { phone }
    });

    // The reviewer bypass never logs into an admin/subadmin account
    if (user && isTestUser(phone) && user.role !== 'customer') {
      return { ...REVIEW_ROLE_ERROR };
    }

    // If test user doesn't exist, create them automatically
    if (!user && isTestUser(phone)) {
      // Create test user
      const slug = await generateUniqueSlug('Test User', userSlugExists);

      user = await User.create({
        name: 'Test User',
        phone: reviewPhone(),
        email: 'test@example.com',
        role: 'customer',
        slug,
        isVerified: true,
        additionalAddresses: [
          {
            id: 'test-address-1',
            name: 'Test User',
            phone: reviewPhone(),
            street: '123 Test Street',
            city: 'Test City',
            state: 'Test State',
            pincode: '123456',
            type: 'home',
            isDefault: true,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          }
        ],
        address: {
          street: '123 Test Street',
          city: 'Test City',
          state: 'Test State',
          pincode: '123456',
          fullAddress: '123 Test Street, Test City, Test State, 123456'
        },
        isActive: true,
        giftReceived: false // Will be set below
      });

      // Generate welcome gift coupon for test user
      await createWelcomeGiftCoupon(user.id);
      await user.update({ giftReceived: true });
    }

    if (!user) {
      return {
        success: false,
        message: 'User not found'
      };
    }

    // Check if user is active
    if (!user.isActive) {
      return {
        success: false,
        message: 'Account is deactivated. Please contact support.'
      };
    }

    // Generate JWT token
    const token = generateToken(user);

    return {
      success: true,
      message: 'Login successful',
      token,
      user: {
        id: user.id,
        name: user.name,
        phone: user.phone,
        slug: user.slug,
        role: user.role,
        isVerified: user.isVerified,
        address: user.address,
        profileImage: user.profileImage,
        additionalAddresses: user.additionalAddresses || []
      }
    };
  } catch (error) {
    console.error('Error completing login:', error);
    throw error;
  }
};

/**
 * Logout user
 */
export const logoutUser = async (res, decodedToken = null) => {
  // SEC-011: the token that made this request is revoked (other devices stay logged in) and the cookie is cleared
  if (decodedToken) await revokeToken(decodedToken);
  if (res) clearTokenCookie(res);
  return {
    success: true,
    message: 'Logged out successfully'
  };
};

/**
 * Get current user profile
 */
export const getCurrentUser = async (userId) => {
  try {
    const user = await User.findByPk(userId, {
      attributes: {
        exclude: ['password'] // Remove if you have password field
      }
    });

    if (!user) {
      return {
        success: false,
        message: 'User not found'
      };
    }

    return {
      success: true,
      user: {
        id: user.id,
        name: user.name,
        phone: user.phone,
        email: user.email,
        slug: user.slug,
        role: user.role,
        dateOfBirth: user.dateOfBirth,
        address: user.address,
        additionalAddresses: user.additionalAddresses || [],
        isVerified: user.isVerified,
        isActive: user.isActive,
        profileImage: user.profileImage,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt
      }
    };
  } catch (error) {
    console.error('Error getting user profile:', error);
    throw error;
  }
};

/**
 * Update user profile with additional address support
 */
export const updateUserProfile = async (userId, updateData, uploadedFiles = null) => {
  // FILE-003: the old image is deleted only after the update is saved; the new upload of a failed update is removed again
  const newImageUrl = uploadedFiles && uploadedFiles.length > 0 ? uploadedFiles[0].url : null;
  let oldProfileImage = null;
  let saved = false;
  const discardNewUpload = () => (newImageUrl && !saved ? removeStoredFiles([newImageUrl]) : null);
  try {
    const user = await User.findByPk(userId);

    if (!user) {
      await discardNewUpload();
      return {
        success: false,
        message: 'User not found'
      };
    }

    // SEC-014: allow-list instead of deny-list - role, phone, isVerified, giftReceived, otp counters, slug,
    // customerCode, push token ... can never be set from the request body. profileImage only comes from the
    // processed upload below.
    updateData = pickProfileFields(updateData);

    // Handle profile image update
    if (uploadedFiles && uploadedFiles.length > 0) {
      oldProfileImage = user.profileImage;
      updateData.profileImage = uploadedFiles[0].url;
    }

    // Handle address updates
    if (updateData.address && typeof updateData.address === 'object') {
      // If address is an object, format it as primary address
      const { street, city, state, pincode, ...rest } = updateData.address;
      const fullAddress = `${street || ''}${city ? `, ${city}` : ''}${state ? `, ${state}` : ''}${pincode ? `, ${pincode}` : ''}`;

      // Save structured address in JSON
      updateData.address = {
        street: street || '',
        city: city || '',
        state: state || '',
        pincode: pincode || '',
        fullAddress: fullAddress,
        ...rest
      };
    }

    // Handle email updates & validate uniqueness
    if (updateData.email !== undefined) {
      const trimmedEmail = typeof updateData.email === 'string' ? updateData.email.trim().toLowerCase() : '';
      if (trimmedEmail) {
        // If email is changed, check if it's already used by another user
        if (trimmedEmail !== (user.email || '').toLowerCase()) {
          const existingUserWithEmail = await User.findOne({
            where: {
              email: trimmedEmail,
              id: { [Op.ne]: userId }
            }
          });

          if (existingUserWithEmail) {
            await discardNewUpload();
            return {
              success: false,
              message: 'This email is already registered with another account'
            };
          }
        }
        updateData.email = trimmedEmail;
      } else {
        // Clear email if empty string is supplied
        updateData.email = null;
      }
    }

    // Update user
    await user.update(updateData);
    saved = true;

    // FILE-003: the record now points at the new image, so the old file can go
    if (oldProfileImage && oldProfileImage.startsWith('/uploads/')) {
      await removeStoredFiles([oldProfileImage], { keep: [updateData.profileImage] });
    }

    // Reload user to get updated data
    const updatedUser = await User.findByPk(userId);

    return {
      success: true,
      message: 'Profile updated successfully',
      user: {
        id: updatedUser.id,
        name: updatedUser.name,
        phone: updatedUser.phone,
        email: updatedUser.email,
        slug: updatedUser.slug,
        role: updatedUser.role,
        dateOfBirth: updatedUser.dateOfBirth,
        address: updatedUser.address,
        additionalAddresses: updatedUser.additionalAddresses || [],
        isVerified: updatedUser.isVerified,
        profileImage: updatedUser.profileImage,
        createdAt: updatedUser.createdAt
      }
    };
  } catch (error) {
    await discardNewUpload();
    // Handle unique constraint errors cleanly without logging as unhandled server crash
    if (error.name === 'SequelizeUniqueConstraintError') {
      const field = error.errors?.[0]?.path || 'field';
      const capitalizedField = field.charAt(0).toUpperCase() + field.slice(1);
      return {
        success: false,
        message: `${capitalizedField} is already registered with another account`
      };
    }

    console.error('Error updating user profile:', error);
    throw error;
  }
};

/**
 * Add new additional address
 */
export const addAdditionalAddress = async (userId, addressData) => {
  try {
    const user = await User.findByPk(userId);

    if (!user) {
      return {
        success: false,
        message: 'User not found'
      };
    }

    // Generate proper UUID for the address
    const addressId = crypto.randomUUID ? crypto.randomUUID() :
      Date.now().toString(36) + Math.random().toString(36).substr(2);

    const newAddress = {
      id: addressId,
      name: addressData.name || user.name,
      phone: addressData.phone || user.phone,
      street: addressData.street || '',
      city: addressData.city || '',
      state: addressData.state || '',
      pincode: addressData.pincode || '',
      type: addressData.type || 'other',
      isDefault: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    // Get current additional addresses or initialize empty array
    let additionalAddresses = user.additionalAddresses || [];

    // If this is the first additional address, set as default
    if (additionalAddresses.length === 0) {
      newAddress.isDefault = true;
    }

    // Add new address
    additionalAddresses.push(newAddress);

    // Update user
    await user.update({ additionalAddresses });

    // Reload user to get updated data
    const updatedUser = await User.findByPk(userId);

    return {
      success: true,
      message: 'Address added successfully',
      address: newAddress,
      additionalAddresses: updatedUser.additionalAddresses || []
    };
  } catch (error) {
    console.error('Error adding additional address:', error);
    throw error;
  }
};

/**
 * Update additional address
 */
export const updateAdditionalAddress = async (userId, addressId, updateData) => {
  try {
    const user = await User.findByPk(userId);

    if (!user) {
      return {
        success: false,
        message: 'User not found'
      };
    }

    const additionalAddresses = user.additionalAddresses || [];
    const addressIndex = additionalAddresses.findIndex(addr => String(addr.id) === String(addressId));

    if (addressIndex === -1) {
      return {
        success: false,
        message: 'Address not found'
      };
    }

    // Update address
    additionalAddresses[addressIndex] = {
      ...additionalAddresses[addressIndex],
      ...updateData,
      updatedAt: new Date().toISOString()
    };

    await user.update({ additionalAddresses });

    // Reload user to get updated data
    const updatedUser = await User.findByPk(userId);

    return {
      success: true,
      message: 'Address updated successfully',
      address: additionalAddresses[addressIndex],
      additionalAddresses: updatedUser.additionalAddresses || []
    };
  } catch (error) {
    console.error('Error updating additional address:', error);
    throw error;
  }
};

/**
 * Delete additional address
 */
export const deleteAdditionalAddress = async (userId, addressId) => {
  try {
    const user = await User.findByPk(userId);

    if (!user) {
      return {
        success: false,
        message: 'User not found'
      };
    }

    let additionalAddresses = user.additionalAddresses || [];
    const addressIndex = additionalAddresses.findIndex(addr => String(addr.id) === String(addressId));

    if (addressIndex === -1) {
      return {
        success: false,
        message: 'Address not found'
      };
    }

    const wasDefault = additionalAddresses[addressIndex].isDefault;

    // Remove address
    additionalAddresses = additionalAddresses.filter(addr => String(addr.id) !== String(addressId));

    // If we deleted a default address and there are other addresses, set first one as default
    if (wasDefault && additionalAddresses.length > 0) {
      additionalAddresses[0].isDefault = true;
    }

    await user.update({ additionalAddresses });

    // Reload user to get updated data
    const updatedUser = await User.findByPk(userId);

    return {
      success: true,
      message: 'Address deleted successfully',
      additionalAddresses: updatedUser.additionalAddresses || []
    };
  } catch (error) {
    console.error('Error deleting additional address:', error);
    throw error;
  }
};

/**
 * Set default additional address
 */
export const setDefaultAddress = async (userId, addressId) => {
  try {
    const user = await User.findByPk(userId);

    if (!user) {
      return {
        success: false,
        message: 'User not found'
      };
    }

    const additionalAddresses = user.additionalAddresses || [];

    // Update all addresses: set the selected one as default, others as not default
    const updatedAddresses = additionalAddresses.map(addr => ({
      ...addr,
      isDefault: String(addr.id) === String(addressId)
    }));

    await user.update({ additionalAddresses: updatedAddresses });

    return {
      success: true,
      message: 'Default address updated successfully',
      additionalAddresses: updatedAddresses
    };
  } catch (error) {
    console.error('Error setting default address:', error);
    throw error;
  }
};

/**
 * Complete user profile (add DOB and address)
 */
export const completeUserProfile = async (userId, profileData) => {
  try {
    const user = await User.findByPk(userId);

    if (!user) {
      return {
        success: false,
        message: 'User not found'
      };
    }

    const updateData = {};

    if (profileData.dateOfBirth) {
      updateData.dateOfBirth = profileData.dateOfBirth;
    }

    if (profileData.address) {
      updateData.address = profileData.address;
    }

    // Update user
    await user.update(updateData);

    // Reload user to get updated data
    const updatedUser = await User.findByPk(userId);

    return {
      success: true,
      message: 'Profile completed successfully',
      user: {
        id: updatedUser.id,
        name: updatedUser.name,
        phone: updatedUser.phone,
        email: updatedUser.email,
        dateOfBirth: updatedUser.dateOfBirth,
        address: updatedUser.address,
        additionalAddresses: updatedUser.additionalAddresses || [],
        isVerified: updatedUser.isVerified
      }
    };
  } catch (error) {
    console.error('Error completing user profile:', error);
    throw error;
  }
};

/**
 * Seed test user (run this once to create test user)
 */
export const seedTestUser = async () => {
  try {
    if (!isReviewAccountEnabled()) {
      return {
        success: false,
        message: 'Reviewer account is not configured. Set REVIEW_ACCOUNT_ENABLED, REVIEW_ACCOUNT_PHONE and REVIEW_ACCOUNT_OTP in .env'
      };
    }

    const existingTestUser = await User.findOne({
      where: { phone: reviewPhone() }
    });

    if (!existingTestUser) {
      // Get all slugs to generate unique slug
      const slug = await generateUniqueSlug('Test User', userSlugExists);

      // Create test user
      const testUser = await User.create({
        name: 'Test User',
        phone: reviewPhone(),
        email: 'test@example.com',
        role: 'customer',
        slug,
        isVerified: true,
        additionalAddresses: [
          {
            id: 'test-address-1',
            name: 'Test User',
            phone: reviewPhone(),
            street: '123 Test Street',
            city: 'Test City',
            state: 'Test State',
            pincode: '123456',
            type: 'home',
            isDefault: true,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          },
          {
            id: 'test-address-2',
            name: 'Test User',
            phone: reviewPhone(),
            street: '456 Work Avenue',
            city: 'Work City',
            state: 'Work State',
            pincode: '654321',
            type: 'work',
            isDefault: false,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          }
        ],
        address: {
          street: '123 Test Street',
          city: 'Test City',
          state: 'Test State',
          pincode: '123456',
          fullAddress: '123 Test Street, Test City, Test State, 123456'
        },
        isActive: true,
        giftReceived: false // Will be set below
      });

      // Create welcome coupon for test user
      await createWelcomeGiftCoupon(testUser.id);
      await testUser.update({ giftReceived: true });

      console.log('✅ Test user created successfully!');
      console.log('📱 Phone:', reviewPhone());
      console.log('👤 Name:', testUser.name);
      console.log('📧 Email:', testUser.email);
      console.log('🏠 Addresses:', testUser.additionalAddresses.length);

      return {
        success: true,
        message: 'Test user created successfully',
        user: {
          id: testUser.id,
          name: testUser.name,
          phone: testUser.phone,
          email: testUser.email
        }
      };
    }

    console.log('ℹ️ Test user already exists:', {
      phone: reviewPhone(),
      name: existingTestUser.name,
      id: existingTestUser.id
    });

    return {
      success: true,
      message: 'Test user already exists',
      user: {
        id: existingTestUser.id,
        name: existingTestUser.name,
        phone: existingTestUser.phone
      }
    };
  } catch (error) {
    console.error('❌ Error seeding test user:', error);
    return {
      success: false,
      message: 'Failed to seed test user',
      error: error.message
    };
  }
};

/**
 * Get test user info (for debugging)
 */
export const getTestUserInfo = async () => {
  try {
    if (!isReviewAccountEnabled()) {
      return { exists: false, message: 'Reviewer account is not configured in .env' };
    }

    const testUser = await User.findOne({
      where: { phone: reviewPhone() },
      include: [{
        model: UserCoupon,
        include: [Coupon]
      }]
    });

    if (!testUser) {
      return {
        exists: false,
        message: 'Test user not found. Run seedTestUser() to create it.'
      };
    }

    return {
      exists: true,
      user: {
        id: testUser.id,
        name: testUser.name,
        phone: testUser.phone,
        email: testUser.email,
        isVerified: testUser.isVerified,
        isActive: testUser.isActive,
        giftReceived: testUser.giftReceived,
        addresses: testUser.additionalAddresses,
        coupons: testUser.UserCoupons?.map(uc => ({
          code: uc.Coupon?.code,
          description: uc.Coupon?.description,
          discount: uc.Coupon?.discountValue,
          isUsed: uc.isUsed
        })) || []
      }
    };
  } catch (error) {
    console.error('Error getting test user info:', error);
    throw error;
  }
};