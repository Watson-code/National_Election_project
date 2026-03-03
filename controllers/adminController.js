const pool = require('../config/db');

// DASHBOARD STATS
const getDashboardStats = async (req, res) => {
  try {
    const [
      citizens, voters, candidates, elections,
      votes, parties, pendingCandidates, unverifiedVoters
    ] = await Promise.all([
      pool.query('SELECT COUNT(*) FROM citizens'),
      pool.query('SELECT COUNT(*) FROM registered_voters'),
      pool.query('SELECT COUNT(*) FROM candidates'),
      pool.query('SELECT COUNT(*) FROM elections'),
      pool.query('SELECT COUNT(*) FROM votes'),
      pool.query('SELECT COUNT(*) FROM political_parties'),
      pool.query("SELECT COUNT(*) FROM candidates WHERE status = 'pending'"),
      pool.query('SELECT COUNT(*) FROM registered_voters WHERE is_verified = false'),
    ]);

    res.json({
      success: true,
      stats: {
        total_citizens:          parseInt(citizens.rows[0].count),
        total_registered_voters: parseInt(voters.rows[0].count),
        total_candidates:        parseInt(candidates.rows[0].count),
        total_elections:         parseInt(elections.rows[0].count),
        total_votes_cast:        parseInt(votes.rows[0].count),
        total_parties:           parseInt(parties.rows[0].count),
        pending_candidates:      parseInt(pendingCandidates.rows[0].count),
        unverified_voters:       parseInt(unverifiedVoters.rows[0].count),
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// GET ALL ELECTIONS
const getAllElections = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT e.*, c.first_name || ' ' || c.last_name AS created_by_name
       FROM elections e
       LEFT JOIN citizens c ON e.created_by = c.id
       ORDER BY e.created_at DESC`
    );
    res.json({ success: true, total: result.rows.length, elections: result.rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// CREATE ELECTION
const createElection = async (req, res) => {
  const { title, description, election_type, start_date, end_date } = req.body;
  try {
    const result = await pool.query(
      `INSERT INTO elections 
        (title, description, election_type, start_date, end_date, created_by)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [title, description, election_type, start_date, end_date, req.user.id]
    );

    await pool.query(
      `INSERT INTO audit_logs (citizen_id, action, description, ip_address) 
       VALUES ($1,$2,$3,$4)`,
      [req.user.id, 'create_election', `Created election: ${title}`, req.ip]
    );

    res.status(201).json({ 
      success: true, 
      message: 'Election created.', 
      election: result.rows[0] 
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// UPDATE ELECTION STATUS
const updateElectionStatus = async (req, res) => {
  const { status } = req.body;
  const validStatuses = ['upcoming', 'ongoing', 'completed', 'cancelled'];
  if (!validStatuses.includes(status)) {
    return res.status(400).json({ success: false, message: 'Invalid status.' });
  }

  try {
    const result = await pool.query(
      'UPDATE elections SET status = $1 WHERE id = $2 RETURNING *',
      [status, req.params.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ 
        success: false, 
        message: 'Election not found.' 
      });
    }

    await pool.query(
      `INSERT INTO audit_logs (citizen_id, action, description, ip_address) 
       VALUES ($1,$2,$3,$4)`,
      [req.user.id, 'update_election_status', 
       `Election ${req.params.id} → ${status}`, req.ip]
    );

    res.json({ 
      success: true, 
      message: `Election status updated to ${status}.`, 
      election: result.rows[0] 
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// GET ALL PARTIES
const getAllParties = async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM political_parties ORDER BY name'
    );
    res.json({ success: true, parties: result.rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// CREATE PARTY
const createParty = async (req, res) => {
  const { name, abbreviation, logo_url, founded_date } = req.body;
  try {
    const result = await pool.query(
      `INSERT INTO political_parties 
        (name, abbreviation, logo_url, founded_date) 
       VALUES ($1,$2,$3,$4) RETURNING *`,
      [name, abbreviation, logo_url, founded_date]
    );
    res.status(201).json({ 
      success: true, 
      message: 'Party created.', 
      party: result.rows[0] 
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// GET AUDIT LOGS
const getAuditLogs = async (req, res) => {
  const { limit = 100 } = req.query;
  try {
    const result = await pool.query(
      `SELECT al.*, 
              c.first_name || ' ' || c.last_name AS citizen_name, 
              c.national_id
       FROM audit_logs al
       LEFT JOIN citizens c ON al.citizen_id = c.id
       ORDER BY al.performed_at DESC
       LIMIT $1`,
      [limit]
    );
    res.json({ success: true, total: result.rows.length, logs: result.rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// CREATE REGION
const createRegion = async (req, res) => {
  const { name, code } = req.body;
  try {
    const result = await pool.query(
      'INSERT INTO regions (name, code) VALUES ($1,$2) RETURNING *',
      [name, code]
    );
    res.status(201).json({ success: true, region: result.rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// CREATE CONSTITUENCY
const createConstituency = async (req, res) => {
  const { name, region_id } = req.body;
  try {
    const result = await pool.query(
      'INSERT INTO constituencies (name, region_id) VALUES ($1,$2) RETURNING *',
      [name, region_id]
    );
    res.status(201).json({ success: true, constituency: result.rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// GET ELECTION POSITIONS
const getElectionPositions = async (req, res) => {
  const { election_id } = req.query;
  try {
    let query = `
      SELECT ep.id, ep.election_id, ep.government_position_id,
             gp.title AS position_title, gp.level, gp.description,
             e.title AS election_title
      FROM election_positions ep
      JOIN government_positions gp ON ep.government_position_id = gp.id
      JOIN elections e ON ep.election_id = e.id
    `;
    const params = [];
    if (election_id) {
      query += ' WHERE ep.election_id = $1';
      params.push(election_id);
    }
    query += ' ORDER BY gp.title';
    const result = await pool.query(query, params);
    res.json({ success: true, positions: result.rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// CREATE ELECTION POSITION
const createElectionPosition = async (req, res) => {
  const { election_id, government_position_id, constituency_id } = req.body;
  try {
    const existing = await pool.query(
      'SELECT id FROM election_positions WHERE election_id = $1 AND government_position_id = $2',
      [election_id, government_position_id]
    );
    if (existing.rows.length > 0) {
      return res.status(409).json({ 
        success: false, 
        message: 'This position already exists for this election.' 
      });
    }
    const result = await pool.query(
      `INSERT INTO election_positions (election_id, government_position_id, constituency_id)
       VALUES ($1, $2, $3) RETURNING *`,
      [election_id, government_position_id, constituency_id || null]
    );
    res.status(201).json({ success: true, position: result.rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

module.exports = {
  getDashboardStats, getAllElections, createElection,
  updateElectionStatus, getAllParties, createParty,
  getAuditLogs, createRegion, createConstituency,
  getElectionPositions, createElectionPosition
};