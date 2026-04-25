// ═══════════════════════════════════════════════════════════
// models/Item.js — Item Schema
// ═══════════════════════════════════════════════════════════
const mongoose = require('mongoose');
const QRCode   = require('qrcode');

const ItemSchema = new mongoose.Schema({
  title:       { type: String, required: [true, 'Title is required'], trim: true, maxlength: 120 },
  description: { type: String, required: [true, 'Description is required'], maxlength: 1000 },
  category: {
    type: String,
    required: true,
    enum: ['Electronics', 'Academic', 'Personal', 'Accessories', 'Clothing', 'Misc'],
  },
  subCategory: { type: String, trim: true },
  color:       { type: String, trim: true },
  date:        { type: Date, default: Date.now },
  location: {
    type: String,
    required: [true, 'Location is required'],
    enum: [
      'Library - Block A', 'Cafeteria', 'Main Gate', 'Lab Block',
      'Sports Complex', 'Hostel Block B', 'Admin Block', 'Auditorium',
      'Hostel Block A', 'Parking Lot', 'Medical Centre', 'Seminar Hall',
    ],
  },
  type: { type: String, enum: ['lost', 'found'], required: true },

  imageURL: { type: String, default: null },
  qrCode:   { type: String, default: null }, // base64 QR

  // ── Hidden Verification Fields (NOT in public APIs) ───────
  hiddenDetails: {
    brand:             { type: String, default: '' },
    serialNumber:      { type: String, default: '' },
    hiddenMark:        { type: String, default: '' },
    stickerText:       { type: String, default: '' },
    internalPlacement: { type: String, default: '' },
    wallpaperDesc:     { type: String, default: '' },
  },

  postedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },

  status: {
    type: String,
    enum: ['unclaimed', 'claimed', 'pending_review'],
    default: 'unclaimed',
  },

  // ── Fraud Detection ───────────────────────────────────────
  suspiciousFlag: { type: Boolean, default: false },
  fraudReasons:   [{ type: String }],

  // ── Assigned pickup room ──────────────────────────────────
  assignedRoom: { type: mongoose.Schema.Types.ObjectId, ref: 'LostFoundRoom', default: null },

  // ── Points awarded for this item ─────────────────────────
  pointsValue: { type: Number, default: 20 },

  // ── Matching engine cache ─────────────────────────────────
  keywords: [{ type: String }],

  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

// ── Auto-extract keywords on save ───────────────────────────
ItemSchema.pre('save', async function (next) {
  this.updatedAt = Date.now();
  // Extract keywords from title + description
  const stopWords = new Set(['the','a','an','is','it','in','on','at','to','for','of','and','or','with','has','was','this','that','are']);
  const words = `${this.title} ${this.description}`.toLowerCase().split(/\W+/);
  this.keywords = [...new Set(words.filter(w => w.length > 3 && !stopWords.has(w)))];

  // Generate QR code if new item
  if (this.isNew && this.type === 'found') {
    try {
      const qrData = JSON.stringify({ itemId: this._id, title: this.title, location: this.location });
      this.qrCode = await QRCode.toDataURL(qrData);
    } catch (e) { /* QR gen optional */ }
  }
  next();
});

// ── Index for search performance ─────────────────────────────
ItemSchema.index({ category: 1, type: 1, status: 1 });
ItemSchema.index({ location: 1, date: -1 });
ItemSchema.index({ keywords: 1 });
ItemSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Item', ItemSchema);
