// ═══════════════════════════════════════════════════════════
// routes/auth.js — Authentication Routes
// ═══════════════════════════════════════════════════════════
const express  = require('express');
const { body, validationResult } = require('express-validator');
const User     = require('../models/User');
const { protect, validateCollegeEmail } = require('../middleware/auth');

const router = express.Router();

// Helper: send token response
const sendToken = (user, statusCode, res) => {
  const token = user.getSignedJWT();
  user.password = undefined;
  res.status(statusCode).json({ success: true, token, user });
};

// ── POST /api/auth/register ───────────────────────────────────
router.post('/register', [
  body('name').trim().isLength({ min: 2, max: 60 }).withMessage('Name must be 2–60 chars'),
  body('email').isEmail().withMessage('Invalid email'),
  body('password').isLength({ min: 6 }).withMessage('Password min 6 chars'),
], async (req, res, next) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ success: false, errors: errors.array() });

    const { name, email, password } = req.body;

    // College email gate
    if (!validateCollegeEmail(email)) {
      return res.status(400).json({ success: false, message: `Only @${process.env.COLLEGE_EMAIL_DOMAIN} emails are allowed` });
    }

    const existing = await User.findOne({ collegeEmail: email.toLowerCase() });
    if (existing) return res.status(409).json({ success: false, message: 'Email already registered' });

    const user = await User.create({
      name,
      collegeEmail: email.toLowerCase(),
      password,
      badges: ['Verified Student'],
    });

    sendToken(user, 201, res);
  } catch (err) { next(err); }
});

// ── POST /api/auth/login ──────────────────────────────────────
router.post('/login', [
  body('email').isEmail().withMessage('Invalid email'),
  body('password').notEmpty().withMessage('Password required'),
], async (req, res, next) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ success: false, errors: errors.array() });

    const { email, password } = req.body;
    const user = await User.findOne({ collegeEmail: email.toLowerCase() }).select('+password');

    if (!user || !(await user.matchPassword(password))) {
      return res.status(401).json({ success: false, message: 'Invalid credentials' });
    }
    if (user.isBanned) return res.status(403).json({ success: false, message: 'Account suspended. Contact admin.' });

    sendToken(user, 200, res);
  } catch (err) { next(err); }
});

// ── GET /api/auth/me ──────────────────────────────────────────
router.get('/me', protect, async (req, res) => {
  const user = await User.findById(req.user._id).populate('bookmarks', 'title category type status');
  res.json({ success: true, user });
});

// ── PUT /api/auth/me — update profile ────────────────────────
router.put('/me', protect, [
  body('name').optional().trim().isLength({ min: 2 }),
], async (req, res, next) => {
  try {
    const updates = {};
    if (req.body.name) updates.name = req.body.name;
    const user = await User.findByIdAndUpdate(req.user._id, updates, { new: true, runValidators: true });
    res.json({ success: true, user });
  } catch (err) { next(err); }
});

// ── GET /api/auth/notifications ──────────────────────────────
router.get('/notifications', protect, async (req, res) => {
  const user = await User.findById(req.user._id).select('notifications');
  res.json({ success: true, notifications: user.notifications.slice(-20).reverse() });
});

// ── PUT /api/auth/notifications/read ─────────────────────────
router.put('/notifications/read', protect, async (req, res) => {
  await User.updateOne(
    { _id: req.user._id },
    { $set: { 'notifications.$[].read': true } }
  );
  res.json({ success: true, message: 'All marked as read' });
});

module.exports = router;
