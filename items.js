// ═══════════════════════════════════════════════════════════
// routes/items.js — Item CRUD + Search + Match
// ═══════════════════════════════════════════════════════════
const express = require('express');
const { body, query, validationResult } = require('express-validator');
const Item    = require('../models/Item');
const User    = require('../models/User');
const { protect, authorize }  = require('../middleware/auth');
const { detectFraud }         = require('../middleware/fraudDetection');
const { getPoints }           = require('../utils/pointsEngine');
const { findMatches, runMatchingAndNotify } = require('../utils/matchingEngine');

const router = express.Router();

// ── GET /api/items — List/Search items ───────────────────────
router.get('/', async (req, res, next) => {
  try {
    const {
      type, category, status = 'unclaimed',
      location, color, q,
      page = 1, limit = 20,
      sortBy = 'createdAt', order = 'desc',
    } = req.query;

    const filter = { suspiciousFlag: false };
    if (type)     filter.type     = type;
    if (category) filter.category = category;
    if (status)   filter.status   = status;
    if (location) filter.location = location;
    if (color)    filter.color    = new RegExp(color, 'i');

    // Text search across title + description
    if (q) {
      filter.$or = [
        { title:       new RegExp(q, 'i') },
        { description: new RegExp(q, 'i') },
        { keywords:    new RegExp(q, 'i') },
      ];
    }

    const skip     = (Number(page) - 1) * Number(limit);
    const sortDir  = order === 'asc' ? 1 : -1;

    const [items, total] = await Promise.all([
      Item.find(filter)
        .select('-hiddenDetails') // NEVER expose hidden fields in list
        .populate('postedBy', 'name badges')
        .populate('assignedRoom', 'locationName')
        .sort({ [sortBy]: sortDir })
        .skip(skip)
        .limit(Number(limit))
        .lean(),
      Item.countDocuments(filter),
    ]);

    res.json({ success: true, total, page: Number(page), pages: Math.ceil(total / limit), items });
  } catch (err) { next(err); }
});

// ── GET /api/items/:id — Single item (public fields only) ─────
router.get('/:id', async (req, res, next) => {
  try {
    const item = await Item.findById(req.params.id)
      .select('-hiddenDetails')
      .populate('postedBy', 'name badges generosityPoints')
      .populate('assignedRoom', 'locationName description timings')
      .lean();
    if (!item) return res.status(404).json({ success: false, message: 'Item not found' });
    res.json({ success: true, item });
  } catch (err) { next(err); }
});

// ── POST /api/items — Create item (auth + fraud check) ────────
router.post('/', protect, detectFraud, [
  body('title').trim().isLength({ min: 3, max: 120 }).withMessage('Title 3–120 chars'),
  body('description').trim().isLength({ min: 10 }).withMessage('Description too short'),
  body('category').isIn(['Electronics','Academic','Personal','Accessories','Clothing','Misc']),
  body('location').notEmpty().withMessage('Location required'),
  body('type').isIn(['lost','found']).withMessage('Type must be lost or found'),
], async (req, res, next) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ success: false, errors: errors.array() });

    const { title, description, category, subCategory, color, date, location, type, imageURL, hiddenDetails } = req.body;

    const pts    = getPoints(title, category, subCategory);
    const status = req.fraudResult.flagged ? 'pending_review' : 'unclaimed';

    const item = await Item.create({
      title, description, category, subCategory, color,
      date: date || Date.now(),
      location, type, imageURL,
      hiddenDetails: hiddenDetails || {},
      postedBy:    req.user._id,
      status,
      suspiciousFlag: req.fraudResult.flagged,
      fraudReasons:   req.fraudResult.reasons,
      pointsValue:    pts,
    });

    // Run matching in background (non-blocking)
    runMatchingAndNotify(item, User).catch(() => {});

    res.status(201).json({
      success: true,
      item: { ...item.toObject(), hiddenDetails: undefined }, // strip hidden from response
      fraudFlagged:   req.fraudResult.flagged,
      fraudReasons:   req.fraudResult.reasons,
      pointsValue:    pts,
    });
  } catch (err) { next(err); }
});

// ── PUT /api/items/:id — Edit own item ────────────────────────
router.put('/:id', protect, async (req, res, next) => {
  try {
    const item = await Item.findById(req.params.id);
    if (!item) return res.status(404).json({ success: false, message: 'Item not found' });
    if (item.postedBy.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Not authorised to edit this item' });
    }
    const allowed = ['title','description','color','imageURL','date'];
    allowed.forEach(f => { if (req.body[f] !== undefined) item[f] = req.body[f]; });
    await item.save();
    res.json({ success: true, item });
  } catch (err) { next(err); }
});

// ── DELETE /api/items/:id ─────────────────────────────────────
router.delete('/:id', protect, async (req, res, next) => {
  try {
    const item = await Item.findById(req.params.id);
    if (!item) return res.status(404).json({ success: false, message: 'Item not found' });
    if (item.postedBy.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Not authorised' });
    }
    await item.deleteOne();
    res.json({ success: true, message: 'Item removed' });
  } catch (err) { next(err); }
});

// ── GET /api/items/:id/matches — Matching engine ──────────────
router.get('/:id/matches', protect, async (req, res, next) => {
  try {
    const item = await Item.findById(req.params.id).lean();
    if (!item) return res.status(404).json({ success: false, message: 'Item not found' });
    const matches = await findMatches(item, 5);
    res.json({ success: true, matches: matches.map(m => ({ ...m, hiddenDetails: undefined })) });
  } catch (err) { next(err); }
});

// ── POST /api/items/:id/bookmark ─────────────────────────────
router.post('/:id/bookmark', protect, async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id);
    const itemId = req.params.id;
    const idx = user.bookmarks.indexOf(itemId);
    if (idx === -1) { user.bookmarks.push(itemId); }
    else            { user.bookmarks.splice(idx, 1); }
    await user.save();
    res.json({ success: true, bookmarked: idx === -1, bookmarks: user.bookmarks });
  } catch (err) { next(err); }
});

// ── GET /api/items/:id/qr ─────────────────────────────────────
router.get('/:id/qr', async (req, res, next) => {
  try {
    const item = await Item.findById(req.params.id).select('qrCode title');
    if (!item) return res.status(404).json({ success: false, message: 'Item not found' });
    res.json({ success: true, qrCode: item.qrCode, title: item.title });
  } catch (err) { next(err); }
});

module.exports = router;
