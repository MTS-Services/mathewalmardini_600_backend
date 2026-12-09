const crypto = require('crypto');
const express = require('express');
const prisma = require('../config/database');
const publicConsultation = require('../utils/publicConsultation');

const router = express.Router();

// Read-only access for the other server. Closed unless INTEGRATION_API_KEY is set.
function requireApiKey(req, res, next) {
  const expected = process.env.INTEGRATION_API_KEY;
  const hash = (value) => crypto.createHash('sha256').update(value).digest();

  if (!expected || !crypto.timingSafeEqual(hash(req.get('X-API-Key') || ''), hash(expected))) {
    return res.status(401).json({ success: false, message: 'Unauthorized' });
  }

  next();
}

// GET /api/integration/consultations?since=<ISO date>&limit=<1-200>
router.get('/integration/consultations', requireApiKey, async (req, res) => {
  const since = req.query.since ? new Date(req.query.since) : null;
  if (since && Number.isNaN(since.getTime())) {
    return res.status(400).json({ success: false, message: 'Invalid "since" date' });
  }

  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);

  try {
    const rows = await prisma.consultation.findMany({
      where: since ? { createdAt: { gt: since } } : {},
      orderBy: { createdAt: 'asc' },
      take: limit + 1,
    });
    const page = rows.slice(0, limit);

    res.set('Cache-Control', 'no-store').json({
      success: true,
      data: page.map(publicConsultation),
      hasMore: rows.length > limit,
      nextSince: page.length ? page[page.length - 1].createdAt : req.query.since || null,
    });
  } catch (error) {
    console.error('Integration list error:', error.message);
    res.status(500).json({ success: false, message: 'Failed to fetch consultations' });
  }
});

module.exports = router;
