// ═══════════════════════════════════════════════════════════
// routes/rewards.js
// ═══════════════════════════════════════════════════════════
const express = require('express');
const { Reward } = require('../models/other');
const { protect, authorize } = require('../middleware/auth');
const { checkRewardEligibility } = require('../utils/pointsEngine');
const { v4: uuidv4 } = require('uuid');
const router  = express.Router();

router.get('/eligibility', protect, async (req, res, next) => {
  try {
    const result = await checkRewardEligibility(req.user);
    res.json({ success: true, ...result });
  } catch (err) { next(err); }
});

router.post('/redeem', protect, async (req, res, next) => {
  try {
    const eligibility = await checkRewardEligibility(req.user);
    if (!eligibility.eligible)
      return res.status(400).json({ success: false, message: 'Not eligible yet', ...eligibility });

    const reward = await Reward.create({ userId: req.user._id, pointsRedeemed: 2500 });
    req.user.generosityPoints -= 2500;
    if (!req.user.badges.includes('Reward Redeemed')) req.user.badges.push('Reward Redeemed');
    await req.user.save();
    res.status(201).json({ success: true, reward });
  } catch (err) { next(err); }
});

router.get('/my', protect, async (req, res, next) => {
  try {
    const rewards = await Reward.find({ userId: req.user._id }).sort('-createdAt');
    res.json({ success: true, rewards });
  } catch (err) { next(err); }
});

// Admin: list all pending rewards and issue vouchers
router.get('/', protect, authorize('admin'), async (req, res, next) => {
  try {
    const rewards = await Reward.find().populate('userId', 'name collegeEmail').sort('-createdAt');
    res.json({ success: true, rewards });
  } catch (err) { next(err); }
});

router.put('/:id/issue', protect, authorize('admin'), async (req, res, next) => {
  try {
    const reward = await Reward.findById(req.params.id).populate('userId');
    if (!reward) return res.status(404).json({ success: false, message: 'Not found' });
    reward.status      = 'issued';
    reward.voucherCode = `CF-${uuidv4().slice(0,8).toUpperCase()}`;
    reward.issuedBy    = req.user._id;
    reward.issuedAt    = new Date();
    await reward.save();
    reward.userId.notifications.push({ message: `🎁 Your ₹100 canteen voucher is ready! Code: ${reward.voucherCode}` });
    await reward.userId.save();
    res.json({ success: true, reward });
  } catch (err) { next(err); }
});

module.exports = router;
