// ═══════════════════════════════════════════════════════════
// utils/matchingEngine.js — Smart Item Matching
// ═══════════════════════════════════════════════════════════
const Item = require('../models/Item');

// ── Location adjacency map (campus layout) ───────────────────
const LOCATION_PROXIMITY = {
  'Library - Block A': ['Lab Block', 'Admin Block', 'Seminar Hall'],
  'Cafeteria':         ['Main Gate', 'Hostel Block B', 'Hostel Block A'],
  'Main Gate':         ['Cafeteria', 'Parking Lot', 'Admin Block'],
  'Lab Block':         ['Library - Block A', 'Seminar Hall', 'Admin Block'],
  'Sports Complex':    ['Hostel Block B', 'Hostel Block A', 'Parking Lot'],
  'Hostel Block B':    ['Hostel Block A', 'Cafeteria', 'Sports Complex'],
  'Admin Block':       ['Main Gate', 'Library - Block A', 'Medical Centre'],
  'Auditorium':        ['Seminar Hall', 'Admin Block', 'Library - Block A'],
};

// ── Score an item pair ────────────────────────────────────────
function scoreMatch(source, candidate) {
  let score = 0;
  const breakdown = {};

  // 1. Category exact match (30 pts)
  if (source.category === candidate.category) {
    score += 30; breakdown.category = 30;
  }

  // 2. SubCategory match (15 pts bonus)
  if (source.subCategory && candidate.subCategory &&
      source.subCategory.toLowerCase() === candidate.subCategory.toLowerCase()) {
    score += 15; breakdown.subCategory = 15;
  }

  // 3. Color match (20 pts)
  if (source.color && candidate.color &&
      source.color.toLowerCase() === candidate.color.toLowerCase()) {
    score += 20; breakdown.color = 20;
  }

  // 4. Location match / proximity (25 pts)
  if (source.location === candidate.location) {
    score += 25; breakdown.location = 25;
  } else {
    const nearby = LOCATION_PROXIMITY[source.location] || [];
    if (nearby.includes(candidate.location)) {
      score += 12; breakdown.location = 12;
    }
  }

  // 5. Date proximity (15 pts max)
  const daysDiff = Math.abs(new Date(source.date) - new Date(candidate.date)) / (1000 * 60 * 60 * 24);
  let datePts = 0;
  if (daysDiff <= 1)       datePts = 15;
  else if (daysDiff <= 3)  datePts = 10;
  else if (daysDiff <= 7)  datePts = 6;
  else if (daysDiff <= 14) datePts = 2;
  score += datePts; breakdown.date = datePts;

  // 6. Keyword overlap (TF-IDF simplified) (15 pts max)
  if (source.keywords?.length && candidate.keywords?.length) {
    const srcSet  = new Set(source.keywords);
    const common  = candidate.keywords.filter(k => srcSet.has(k));
    const overlap = Math.min(common.length * 3, 15);
    score += overlap; breakdown.keywords = overlap;
    if (overlap > 0) breakdown.matchedKeywords = common.slice(0, 5);
  }

  const maxScore = 120; // 30+15+20+25+15+15
  const pct = Math.min(Math.round((score / maxScore) * 100), 99);

  return { score, pct, breakdown };
}

// ── Find top matches for an item ─────────────────────────────
async function findMatches(item, limit = 5) {
  const oppositeType = item.type === 'lost' ? 'found' : 'lost';

  // Candidates: opposite type, same category, not claimed, not suspicious
  const candidates = await Item.find({
    type:           oppositeType,
    category:       item.category,
    status:         { $ne: 'claimed' },
    suspiciousFlag: false,
    _id:            { $ne: item._id },
  })
    .populate('postedBy', 'name')
    .select('-hiddenDetails')
    .limit(50)
    .lean();

  // Score all candidates
  const scored = candidates
    .map(c => ({ ...c, matchResult: scoreMatch(item, c) }))
    .filter(c => c.matchResult.pct >= 25) // minimum 25% to surface
    .sort((a, b) => b.matchResult.pct - a.matchResult.pct)
    .slice(0, limit);

  return scored;
}

// ── Run matching after a new item is posted ──────────────────
async function runMatchingAndNotify(newItem, User) {
  try {
    const matches = await findMatches(newItem, 3);
    if (!matches.length) return;

    for (const match of matches) {
      if (match.matchResult.pct < 40) continue;
      // Notify the original poster of the matched item
      const ownerUser = await User.findById(match.postedBy._id || match.postedBy);
      if (!ownerUser) continue;

      ownerUser.notifications.push({
        message: `🔗 Possible match found for your ${match.type} item "${match.title}" — ${match.matchResult.pct}% match with a new "${newItem.title}" listing.`,
      });
      await ownerUser.save();
    }
  } catch (e) { /* non-blocking */ }
}

module.exports = { findMatches, scoreMatch, runMatchingAndNotify };
