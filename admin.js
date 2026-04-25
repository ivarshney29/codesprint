// ═══════════════════════════════════════════════════════════
// routes/admin.js — Admin-only endpoints
// ═══════════════════════════════════════════════════════════
const express = require('express');
const Item    = require('../models/Item');
const User    = require('../models/User');
const { Claim, Report } = require('../models/other');
const { protect, authorize } = require('../middleware/auth');
const { awardPoints }        = require('../utils/pointsEngine');

const router  = express.Router();
const adminOnly = [protect, authorize('admin')];

// ── Dashboard stats ───────────────────────────────────────────
router.get('/stats', adminOnly, async (req, res, next) => {
  try {
    const [totalItems, unclaimed, flagged, pendingClaims, returned, totalUsers, openReports] = await Promise.all([
      Item.countDocuments(),
      Item.countDocuments({ status: 'unclaimed' }),
      Item.countDocuments({ suspiciousFlag: true }),
      Claim.countDocuments({ status: 'pending' }),
      Item.countDocuments({ status: 'claimed' }),
      User.countDocuments({ role: 'user' }),
      Report.countDocuments({ status: 'open' }),
    ]);
    res.json({ success: true, stats: { totalItems, unclaimed, flagged, pendingClaims, returned, totalUsers, openReports } });
  } catch (err) { next(err); }
});

// ── Get all flagged items ─────────────────────────────────────
router.get('/flagged', adminOnly, async (req, res, next) => {
  try {
    const items = await Item.find({ suspiciousFlag: true })
      .populate('postedBy', 'name collegeEmail suspiciousActivityCount')
      .sort('-createdAt');
    res.json({ success: true, items });
  } catch (err) { next(err); }
});

// ── Approve/reject flagged item ───────────────────────────────
router.put('/items/:id/review', adminOnly, async (req, res, next) => {
  try {
    const { action } = req.body; // 'approve' | 'reject'
    const item = await Item.findById(req.params.id);
    if (!item) return res.status(404).json({ success: false, message: 'Item not found' });

    if (action === 'approve') {
      item.suspiciousFlag = false;
      item.status = 'unclaimed';
      item.fraudReasons = [];
    } else if (action === 'reject') {
      await item.deleteOne();
      return res.json({ success: true, message: 'Item removed' });
    }
    await item.save();
    res.json({ success: true, item });
  } catch (err) { next(err); }
});

// ── All claims with full detail ───────────────────────────────
router.get('/claims', adminOnly, async (req, res, next) => {
  try {
    const claims = await Claim.find()
      .populate('itemId', 'title category hiddenDetails type')
      .populate('userId', 'name collegeEmail')
      .sort('-createdAt');
    res.json({ success: true, claims });
  } catch (err) { next(err); }
});

// ── Approve / reject claim (with hidden fields comparison) ────
router.put('/claims/:id', adminOnly, async (req, res, next) => {
  try {
    const { action, adminFeedback } = req.body;
    const claim = await Claim.findById(req.params.id).populate('itemId').populate('userId');
    if (!claim) return res.status(404).json({ success: false, message: 'Claim not found' });

    claim.status        = action === 'approve' ? 'approved' : 'rejected';
    claim.adminFeedback = adminFeedback || '';
    claim.reviewedBy    = req.user._id;
    claim.reviewedAt    = new Date();
    await claim.save();

    if (action === 'approve') {
      // Mark item as claimed
      await Item.findByIdAndUpdate(claim.itemId._id, { status: 'claimed' });

      // Award points to the finder (item poster)
      const finder = await User.findById(claim.itemId.postedBy);
      if (finder && claim.itemId.type === 'found') {
        const result = await awardPoints(finder, claim.itemId);
        // Notify finder
        finder.notifications.push({ message: `🎉 Your item "${claim.itemId.title}" was claimed! +${result.pointsAwarded} generosity points awarded.` });
        await finder.save();
      }
      // Notify claimant
      const claimant = await User.findById(claim.userId._id);
      if (claimant) {
        claimant.notifications.push({ message: `✅ Your claim for "${claim.itemId.title}" was approved! Visit the pickup room to collect.` });
        await claimant.save();
      }
    } else {
      const claimant = await User.findById(claim.userId._id);
      if (claimant) {
        claimant.notifications.push({ message: `❌ Your claim for "${claim.itemId.title}" was not approved. Reason: ${adminFeedback || 'Incorrect details provided.'}` });
        await claimant.save();
      }
    }

    res.json({ success: true, claim });
  } catch (err) { next(err); }
});

// ── All users ─────────────────────────────────────────────────
router.get('/users', adminOnly, async (req, res, next) => {
  try {
    const users = await User.find({ role: 'user' })
      .select('name collegeEmail generosityPoints totalItemsReturned suspiciousActivityCount isBanned badges createdAt')
      .sort('-generosityPoints');
    res.json({ success: true, users });
  } catch (err) { next(err); }
});

// ── Ban / unban user ──────────────────────────────────────────
router.put('/users/:id/ban', adminOnly, async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    user.isBanned = !user.isBanned;
    await user.save();
    res.json({ success: true, isBanned: user.isBanned, message: `User ${user.isBanned ? 'banned' : 'unbanned'}` });
  } catch (err) { next(err); }
});

// ── Leaderboard ───────────────────────────────────────────────
router.get('/leaderboard', async (req, res, next) => {
  try {
    const users = await User.find({ role: 'user', isBanned: false })
      .select('name generosityPoints totalItemsReturned badges')
      .sort('-generosityPoints')
      .limit(20);
    res.json({ success: true, leaderboard: users });
  } catch (err) { next(err); }
});

module.exports = router;
