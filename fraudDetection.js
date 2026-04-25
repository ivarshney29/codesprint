// ═══════════════════════════════════════════════════════════
// middleware/fraudDetection.js
// Rule-based fraud detection before item is posted
// ═══════════════════════════════════════════════════════════
const Item = require('../models/Item');

const FRAUD_WINDOW_HOURS = 48;
const MAX_SAME_CATEGORY   = 3;  // same category in window → flag
const MAX_TOTAL_POSTS     = 6;  // total posts in window → flag
const DUPLICATE_SCORE     = 0.8; // similarity threshold

// ── Compute basic string similarity (Jaccard) ────────────────
function jaccardSimilarity(str1, str2) {
  const set1 = new Set(str1.toLowerCase().split(/\W+/).filter(w => w.length > 3));
  const set2 = new Set(str2.toLowerCase().split(/\W+/).filter(w => w.length > 3));
  if (!set1.size || !set2.size) return 0;
  const intersection = new Set([...set1].filter(x => set2.has(x)));
  const union        = new Set([...set1, ...set2]);
  return intersection.size / union.size;
}

// ── Main fraud detection middleware ──────────────────────────
exports.detectFraud = async (req, res, next) => {
  try {
    const { category, location, title, description, type } = req.body;
    const userId    = req.user._id;
    const windowStart = new Date(Date.now() - FRAUD_WINDOW_HOURS * 60 * 60 * 1000);

    // Fetch recent items by this user in the fraud window
    const recentItems = await Item.find({
      postedBy:  userId,
      createdAt: { $gte: windowStart },
    }).select('title description category location type').lean();

    const flags   = [];
    let flagged   = false;

    // Rule 1: Too many posts in 48h
    if (recentItems.length >= MAX_TOTAL_POSTS) {
      flags.push(`High-frequency posting: ${recentItems.length} items in ${FRAUD_WINDOW_HOURS}h`);
      flagged = true;
    }

    // Rule 2: Same category + location combination exceeds limit
    const sameCatLoc = recentItems.filter(
      i => i.category === category && i.location === location
    );
    if (sameCatLoc.length >= MAX_SAME_CATEGORY) {
      flags.push(`Repeated ${category} at ${location}: ${sameCatLoc.length} times`);
      flagged = true;
    }

    // Rule 3: Near-duplicate title/description
    const combinedNew = `${title} ${description}`;
    for (const item of recentItems) {
      const combinedOld = `${item.title} ${item.description}`;
      const sim = jaccardSimilarity(combinedNew, combinedOld);
      if (sim >= DUPLICATE_SCORE) {
        flags.push(`Near-duplicate entry detected (${Math.round(sim * 100)}% similar to recent post)`);
        flagged = true;
        break;
      }
    }

    // Rule 4: Same type + category posted 2+ times in 6h
    const sixHrWindow = new Date(Date.now() - 6 * 60 * 60 * 1000);
    const shortBurst  = recentItems.filter(
      i => i.category === category && i.type === type && new Date(i.createdAt) >= sixHrWindow
    );
    if (shortBurst.length >= 2) {
      flags.push(`Suspicious burst: ${shortBurst.length} similar ${type} items in 6h`);
      flagged = true;
    }

    // Attach results for controller
    req.fraudResult = { flagged, reasons: flags };

    // Increment suspicious count if flagged
    if (flagged) {
      req.user.suspiciousActivityCount += 1;
      await req.user.save();
    }

    next();
  } catch (err) {
    next(err);
  }
};
