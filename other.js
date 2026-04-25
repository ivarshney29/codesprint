// ═══════════════════════════════════════════════════════════
// models/Claim.js
// ═══════════════════════════════════════════════════════════
const mongoose = require('mongoose');

const ClaimSchema = new mongoose.Schema({
  itemId:  { type: mongoose.Schema.Types.ObjectId, ref: 'Item',  required: true },
  userId:  { type: mongoose.Schema.Types.ObjectId, ref: 'User',  required: true },
  answers: {
    brandAnswer:       { type: String },
    stickerAnswer:     { type: String },
    markAnswer:        { type: String },
    serialAnswer:      { type: String },
    additionalDetails: { type: String },
  },
  status:        { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
  adminFeedback: { type: String, default: '' },
  reviewedBy:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  reviewedAt:    { type: Date, default: null },
  createdAt:     { type: Date, default: Date.now },
});

// Prevent duplicate claims on same item by same user
ClaimSchema.index({ itemId: 1, userId: 1 }, { unique: true });

// ═══════════════════════════════════════════════════════════
// models/Report.js — Flag a suspicious listing
// ═══════════════════════════════════════════════════════════
const ReportSchema = new mongoose.Schema({
  itemId:      { type: mongoose.Schema.Types.ObjectId, ref: 'Item', required: true },
  reportedBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  reason:      { type: String, required: true, maxlength: 500 },
  category:    { type: String, enum: ['fake', 'duplicate', 'inappropriate', 'suspicious', 'other'], required: true },
  status:      { type: String, enum: ['open', 'reviewed', 'dismissed'], default: 'open' },
  adminNotes:  { type: String, default: '' },
  createdAt:   { type: Date, default: Date.now },
});

// ═══════════════════════════════════════════════════════════
// models/Reward.js — Canteen voucher redemption
// ═══════════════════════════════════════════════════════════
const RewardSchema = new mongoose.Schema({
  userId:         { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  pointsRedeemed: { type: Number, required: true },
  rewardType:     { type: String, enum: ['₹100 Canteen Voucher', '₹200 Canteen Voucher', 'Certificate'], default: '₹100 Canteen Voucher' },
  status:         { type: String, enum: ['pending', 'approved', 'issued', 'rejected'], default: 'pending' },
  voucherCode:    { type: String, default: null },
  issuedBy:       { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  issuedAt:       { type: Date, default: null },
  createdAt:      { type: Date, default: Date.now },
});

// ═══════════════════════════════════════════════════════════
// models/LostFoundRoom.js — Physical pickup locations
// ═══════════════════════════════════════════════════════════
const RoomSchema = new mongoose.Schema({
  locationName: { type: String, required: true, unique: true, trim: true },
  description:  { type: String, default: '' },
  timings:      { type: String, default: 'Mon–Sat, 9am–5pm' },
  contactName:  { type: String, default: '' },
  contactPhone: { type: String, default: '' },
  addedBy:      { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  isActive:     { type: Boolean, default: true },
  createdAt:    { type: Date, default: Date.now },
});

module.exports = {
  Claim:         mongoose.model('Claim',         ClaimSchema),
  Report:        mongoose.model('Report',        ReportSchema),
  Reward:        mongoose.model('Reward',        RewardSchema),
  LostFoundRoom: mongoose.model('LostFoundRoom', RoomSchema),
};
