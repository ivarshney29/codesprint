// ═══════════════════════════════════════════════════════════
// utils/pointsEngine.js — Generosity Points System
// ═══════════════════════════════════════════════════════════

// ── 50+ Item → Points mapping ────────────────────────────────
const POINTS_MAP = {
  // Electronics (high value)
  'Laptop':        100, 'Macbook':       100, 'Notebook PC': 100,
  'Phone':          80, 'Smartphone':     80, 'iPhone':       80,
  'Tablet':         75, 'iPad':           75,
  'Charger':        40, 'Power Adapter':  40, 'MacBook Charger': 45,
  'Earphones':      35, 'AirPods':        50, 'Earbuds':      35,
  'Headphones':     50, 'Wireless Headphones': 55,
  'Calculator':     30, 'Scientific Calculator': 35,
  'Pen Drive':      25, 'USB Drive':      25, 'Flash Drive':  25,
  'Camera':         70, 'DSLR':           80,
  'Power Bank':     35,
  'Hard Disk':      50, 'External HDD':   50, 'SSD':          50,
  'Mouse':          30, 'Keyboard':       35, 'Webcam':       40,
  'Smart Watch':    60, 'Fitness Band':   40,

  // Academic
  'Textbook':       30, 'Reference Book': 30, 'HC Verma':     35,
  'Notebook':       15, 'Spiral Notebook': 15,
  'Notes':          15, 'Handwritten Notes': 20,
  'ID Card':        50, 'College ID':     50,
  'Library Card':   40, 'Admit Card':     45,
  'Assignment':     10,
  'Lab Manual':     20, 'Record Book':    20,
  'Stationery Kit': 25, 'Geometry Box':   20,
  'Pen/Pencil Set': 10,

  // Personal
  'Wallet':         60, 'Purse':          55, 'Card Holder':  40,
  'Water Bottle':   20, 'Steel Bottle':   20,
  'Lunch Box':      20, 'Tiffin':         20,
  'Keys':           45, 'Key Chain':      30,
  'Glasses':        40, 'Spectacles':     40, 'Sunglasses':   35,
  'Medicine':       35, 'Medicines':      35,
  'Umbrella':       20,
  'Bag':            50, 'Backpack':       50, 'Laptop Bag':   55,

  // Accessories
  'Watch':          55, 'Wristwatch':     55,
  'Belt':           20,
  'Earrings':       25, 'Stud Earrings':  25,
  'Ring':           30, 'Finger Ring':    30,
  'Bracelet':       25, 'Bangle':         20,
  'Necklace':       30, 'Chain':          30,
  'Cap':            15, 'Hat':            15,
  'Scarf':          15,

  // Clothing
  'Jacket':         30, 'Windcheater':    30,
  'Hoodie':         25, 'Sweatshirt':     25,
  'T-Shirt':        15, 'Shirt':          15,
  'Shoes':          30, 'Sneakers':       30,
  'Socks':           5,

  // Misc
  'Charger Cable':  25, 'USB Cable':      20, 'Type-C Cable': 20,
  'Bottle':         20,
  'Sports Equipment': 35, 'Cricket Bat':  40,
  'Cycle Lock':     20, 'Helmet':         35,
};

// ── Category fallback points ──────────────────────────────────
const CATEGORY_FALLBACK = {
  'Electronics': 40,
  'Academic':    25,
  'Personal':    30,
  'Accessories': 25,
  'Clothing':    20,
  'Misc':        20,
};

// ── Get points for an item ───────────────────────────────────
function getPoints(title, category, subCategory) {
  // Try exact subCategory match
  if (subCategory && POINTS_MAP[subCategory]) return POINTS_MAP[subCategory];
  // Try keyword match in title
  for (const [key, pts] of Object.entries(POINTS_MAP)) {
    if (title.toLowerCase().includes(key.toLowerCase())) return pts;
  }
  // Category fallback
  return CATEGORY_FALLBACK[category] || 20;
}

// ── Award points to finder ────────────────────────────────────
async function awardPoints(user, item) {
  const User = require('../models/User');
  const pts  = item.pointsValue || getPoints(item.title, item.category, item.subCategory);

  user.generosityPoints    += pts;
  user.totalItemsReturned  += 1;

  // Track 15-day window for reward unlock
  const fifteenDaysAgo = new Date(Date.now() - 15 * 24 * 60 * 60 * 1000);
  user.itemsFoundLast15Days = user.itemsFoundLast15Days.filter(
    id => /* assume we track dates separately; simplify */ true
  );
  user.itemsFoundLast15Days.push(item._id);

  user.updateBadges();
  await user.save();

  return {
    pointsAwarded: pts,
    totalPoints:   user.generosityPoints,
    rewardUnlocked: user.generosityPoints >= 2500,
    newBadges:     user.badges,
  };
}

// ── Check if user qualifies for reward ───────────────────────
async function checkRewardEligibility(user) {
  // Must have found 6+ items in last 15 days
  const cutoff = new Date(Date.now() - 15 * 24 * 60 * 60 * 1000);
  const Item = require('../models/Item');
  const recentFound = await Item.countDocuments({
    postedBy:  user._id,
    type:      'found',
    createdAt: { $gte: cutoff },
    status:    { $ne: 'pending_review' },
  });

  return {
    eligible:       recentFound >= 6 && user.generosityPoints >= 2500,
    recentFound,
    points:         user.generosityPoints,
    needed:         Math.max(0, 2500 - user.generosityPoints),
    itemsNeeded:    Math.max(0, 6 - recentFound),
  };
}

module.exports = { getPoints, awardPoints, checkRewardEligibility, POINTS_MAP };
