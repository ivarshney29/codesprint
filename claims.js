// ═══════════════════════════════════════════════════════════
// routes/claims.js
// ═══════════════════════════════════════════════════════════
const express = require('express');
const Item    = require('../models/Item');
const { Claim } = require('../models/other');
const { protect } = require('../middleware/auth');
const { awardPoints } = require('../utils/pointsEngine');
const router  = express.Router();

// Submit a claim
router.post('/', protect, async (req, res, next) => {
  try {
    const { itemId, answers } = req.body;
    const item = await Item.findById(itemId);
    if (!item) return res.status(404).json({ success: false, message: 'Item not found' });
    if (item.status === 'claimed') return res.status(400).json({ success: false, message: 'Already claimed' });
    if (item.postedBy.toString() === req.user._id.toString())
      return res.status(400).json({ success: false, message: 'Cannot claim your own listing' });

    const claim = await Claim.create({ itemId, userId: req.user._id, answers });
    item.status = 'pending_review';
    await item.save();
    res.status(201).json({ success: true, claim });
  } catch (err) {
    if (err.code === 11000) return res.status(400).json({ success: false, message: 'You already submitted a claim for this item' });
    next(err);
  }
});

// Get own claims
router.get('/my', protect, async (req, res, next) => {
  try {
    const claims = await Claim.find({ userId: req.user._id }).populate('itemId', 'title category type status emoji').sort('-createdAt');
    res.json({ success: true, claims });
  } catch (err) { next(err); }
});

module.exports = router;
