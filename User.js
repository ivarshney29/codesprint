// ═══════════════════════════════════════════════════════════
// models/User.js — User Schema
// ═══════════════════════════════════════════════════════════
const mongoose = require('mongoose');
const bcrypt   = require('bcryptjs');
const jwt      = require('jsonwebtoken');

const UserSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'Name is required'],
    trim: true,
    maxlength: [60, 'Name cannot exceed 60 characters'],
  },
  collegeEmail: {
    type: String,
    required: [true, 'College email is required'],
    unique: true,
    lowercase: true,
    trim: true,
    match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Invalid email format'],
  },
  password: {
    type: String,
    required: [true, 'Password is required'],
    minlength: [6, 'Password must be at least 6 characters'],
    select: false, // never returned in queries
  },
  role: {
    type: String,
    enum: ['user', 'admin'],
    default: 'user',
  },
  // ── Gamification ──────────────────────────────────────────
  generosityPoints: { type: Number, default: 0 },
  finderReliabilityScore: { type: Number, default: 100 }, // 0-100
  totalItemsReturned: { type: Number, default: 0 },
  // Items found in last 15 days (for reward unlock gate)
  itemsFoundLast15Days: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Item' }],

  badges: [{
    type: String,
    enum: ['Verified Student', 'Trusted Finder', 'Campus Hero', 'Diamond Finder', 'Star Finder', 'Rising Star', 'Reward Redeemed'],
  }],

  // ── Fraud tracking ────────────────────────────────────────
  suspiciousActivityCount: { type: Number, default: 0 },
  isBanned: { type: Boolean, default: false },

  // ── Bookmarks ─────────────────────────────────────────────
  bookmarks: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Item' }],

  // ── Notifications ─────────────────────────────────────────
  notifications: [{
    message: String,
    read: { type: Boolean, default: false },
    createdAt: { type: Date, default: Date.now },
  }],

  createdAt: { type: Date, default: Date.now },
});

// ── Hash password before save ────────────────────────────────
UserSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  const salt = await bcrypt.genSalt(12);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

// ── Issue JWT ────────────────────────────────────────────────
UserSchema.methods.getSignedJWT = function () {
  return jwt.sign({ id: this._id, role: this.role }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRE,
  });
};

// ── Compare password ─────────────────────────────────────────
UserSchema.methods.matchPassword = async function (enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

// ── Auto-assign badges based on points ──────────────────────
UserSchema.methods.updateBadges = function () {
  const pts = this.generosityPoints;
  if (pts >= 5000 && !this.badges.includes('Campus Hero'))        this.badges.push('Campus Hero');
  if (pts >= 3000 && !this.badges.includes('Diamond Finder'))     this.badges.push('Diamond Finder');
  if (pts >= 2000 && !this.badges.includes('Star Finder'))        this.badges.push('Star Finder');
  if (pts >= 1000 && !this.badges.includes('Trusted Finder'))     this.badges.push('Trusted Finder');
  if (!this.badges.includes('Verified Student'))                  this.badges.push('Verified Student');
};

module.exports = mongoose.model('User', UserSchema);
