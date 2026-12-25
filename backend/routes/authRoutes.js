import express from 'express';
import { 
  register, 
  verifyOTP, 
  login, 
  verifyLogin, 
  resendOTPController,
  logout,
  getMe,
  updateMe,
  completeProfile,
  addAddress,
  updateAddress,
  deleteAddress,
  setDefaultAddressController
} from '../controllers/authController.js';
import { 
  validateRegistrationData, 
  validateLoginData, 
  validateOTPData,
  validateResendOTPData
} from '../middleware/validation.js';
import { authenticate } from '../middleware/auth.js';
import { uploadSingleImage, processUploadedFiles, handleUploadError } from '../middleware/upload.js';
import { otpSendIpLimiter, otpSendPhoneLimiter, otpVerifyLimiter } from '../middleware/rateLimiter.js';

const router = express.Router();

// Public routes
// SEC-004: every route that sends an OTP SMS is limited per IP and per phone number
router.post('/register', otpSendIpLimiter, otpSendPhoneLimiter, validateRegistrationData, register);
router.post('/verify-otp', otpVerifyLimiter, validateOTPData, verifyOTP);
router.post('/login', otpSendIpLimiter, otpSendPhoneLimiter, validateLoginData, login);
router.post('/verify-login', otpVerifyLimiter, validateOTPData, verifyLogin);
router.post('/resend-otp', otpSendIpLimiter, otpSendPhoneLimiter, validateResendOTPData, resendOTPController);

// Protected routes
router.post('/logout', authenticate, logout);
router.get('/me', authenticate, getMe);
router.put('/me', authenticate, uploadSingleImage('profileImage', 'profiles'), handleUploadError, processUploadedFiles, updateMe);
router.post('/complete-profile', authenticate, completeProfile);

// Address management routes
router.post('/addresses', authenticate, addAddress);
router.put('/addresses/:addressId', authenticate, updateAddress);
router.delete('/addresses/:addressId', authenticate, deleteAddress);
router.put('/addresses/:addressId/default', authenticate, setDefaultAddressController);

export default router;