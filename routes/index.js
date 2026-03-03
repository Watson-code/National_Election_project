const express = require('express');
const router  = express.Router();
const pool    = require('../config/db');

const { register, login, getMe }                  = require('../controllers/authController');
const { registerVoter, getVoterStatus,
        getAllVoters, verifyVoter }                = require('../controllers/voterController');
const { applyAsCandidate, adminRegisterCandidate,
        getAllCandidates, getCandidateById,
        updateCandidateStatus }                   = require('../controllers/candidateController');
const { castVote, getMyVotes }                    = require('../controllers/voteController');
const { getDashboardStats, getAllElections,
        createElection, updateElectionStatus,
        getAllParties, createParty,
        getAuditLogs, createRegion,
        createConstituency,
        getElectionPositions,
        createElectionPosition }                  = require('../controllers/adminController');
const { authenticateToken,
        requireAdmin,
        requireCommissioner }                     = require('../middleware/auth');

// ══════════════════════════════════════
// AUTH
// ══════════════════════════════════════
router.post('/auth/register', register);
router.post('/auth/login',    login);
router.get('/auth/me',        authenticateToken, getMe);

// ══════════════════════════════════════
// ELECTIONS (public - accessible by all logged in users)
// ══════════════════════════════════════
router.get('/elections', authenticateToken, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, title, election_type, status, start_date, end_date
       FROM elections ORDER BY start_date DESC`
    );
    res.json({ success: true, elections: result.rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
});

// ══════════════════════════════════════
// POLLING STATIONS (public - accessible by all logged in users)
// ══════════════════════════════════════
router.get('/polling-stations', authenticateToken, async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT id, name, location_address FROM polling_stations ORDER BY name'
    );
    res.json({ success: true, stations: result.rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
});

// ══════════════════════════════════════
// CITIZENS (admin only)
// ══════════════════════════════════════
router.get('/citizens', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT id, first_name, last_name, national_id FROM citizens ORDER BY first_name'
    );
    res.json({ success: true, citizens: result.rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
});

// ══════════════════════════════════════
// VOTERS
// ══════════════════════════════════════
router.post('/voters/register',    authenticateToken, registerVoter);
router.get('/voters/status',       authenticateToken, getVoterStatus);
router.get('/voters',              authenticateToken, requireCommissioner, getAllVoters);
router.patch('/voters/:id/verify', authenticateToken, requireCommissioner, verifyVoter);

// ══════════════════════════════════════
// CANDIDATES
// ══════════════════════════════════════
router.post('/candidates/apply',          authenticateToken, applyAsCandidate);
router.post('/candidates/admin-register', authenticateToken, requireAdmin, adminRegisterCandidate);
router.get('/candidates',                 authenticateToken, getAllCandidates);
router.get('/candidates/:id',             authenticateToken, getCandidateById);
router.patch('/candidates/:id/status',    authenticateToken, requireAdmin, updateCandidateStatus);

// ══════════════════════════════════════
// VOTES
// ══════════════════════════════════════
router.post('/votes/cast',    authenticateToken, castVote);
router.get('/votes/my-votes', authenticateToken, getMyVotes);

// ══════════════════════════════════════
// RESULTS
// ══════════════════════════════════════
const { getLiveResults, declareResults,
        getOfficialResults } = require('../controllers/resultsController');

router.get('/results/live/:election_id',              authenticateToken, getLiveResults);
router.post('/results/declare/:election_position_id', authenticateToken, requireCommissioner, declareResults);
router.get('/results/official/:election_id',          getOfficialResults);

// ══════════════════════════════════════
// ADMIN
// ══════════════════════════════════════
router.get('/admin/stats',                  authenticateToken, requireAdmin, getDashboardStats);
router.get('/admin/elections',              authenticateToken, requireAdmin, getAllElections);
router.post('/admin/elections',             authenticateToken, requireAdmin, createElection);
router.patch('/admin/elections/:id/status', authenticateToken, requireAdmin, updateElectionStatus);
router.get('/admin/parties',                authenticateToken, getAllParties);
router.post('/admin/parties',               authenticateToken, requireAdmin, createParty);
router.get('/admin/audit-logs',             authenticateToken, requireAdmin, getAuditLogs);
router.post('/admin/regions',               authenticateToken, requireAdmin, createRegion);
router.post('/admin/constituencies',        authenticateToken, requireAdmin, createConstituency);
router.get('/admin/election-positions',     authenticateToken, getElectionPositions);
router.post('/admin/election-positions',    authenticateToken, requireAdmin, createElectionPosition);

module.exports = router;