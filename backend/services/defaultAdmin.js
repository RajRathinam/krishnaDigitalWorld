/**
 * TECH-007: first-start admin account.
 *
 * Before: every boot looked for an admin with DEFAULT_ADMIN_PHONE - and when that variable was missing it used the made-up number
 * 9999999999 - and created one if it was not there, even when other admins already existed.
 * Now: nothing is created unless DEFAULT_ADMIN_PHONE is set to a real 10-digit mobile number AND the database has no admin at all.
 * Whoever controls that phone can log in as admin by OTP, so use your own number and remove the variable after the first start.
 */
export const isValidAdminPhone = (phone) => /^[6-9]\d{9}$/.test(String(phone || '').trim());

export const ensureDefaultAdmin = async ({ User, env = process.env, log = console.log } = {}) => {
  const phone = String(env.DEFAULT_ADMIN_PHONE || '').trim();
  if (!phone) { log('👤 DEFAULT_ADMIN_PHONE is not set: no default admin is created.'); return { created: false, reason: 'not-configured' }; }
  if (!isValidAdminPhone(phone)) { log('👤 DEFAULT_ADMIN_PHONE is not a valid 10-digit mobile number: no default admin is created.'); return { created: false, reason: 'invalid-phone' }; }

  const existing = await User.count({ where: { role: 'admin' } });
  if (existing > 0) { log('✅ An admin account already exists: no default admin is created.'); return { created: false, reason: 'admin-exists' }; }

  const taken = await User.findOne({ where: { phone } });
  if (taken) { log('👤 That phone already belongs to a non-admin account: no default admin is created (change its role in the database if intended).'); return { created: false, reason: 'phone-in-use' }; }

  const admin = await User.create({
    name: 'Admin User',
    phone,
    role: 'admin',
    isVerified: true,
    slug: 'admin-user-' + Date.now().toString().slice(-6)
  });
  log('✅ Default admin user created for the configured phone.');
  return { created: true, id: admin.id };
};
