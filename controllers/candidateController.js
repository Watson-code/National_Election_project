const pool = require('../config/db');

// APPLY AS CANDIDATE (self-apply)
const applyAsCandidate = async (req, res) => {
  const { election_position_id, party_id, platform, photo_url, running_mate_id } = req.body;
  const citizen_id = req.user.id;

  try {
    const existing = await pool.query(
      'SELECT id FROM candidates WHERE citizen_id = $1 AND election_position_id = $2',
      [citizen_id, election_position_id]
    );
    if (existing.rows.length > 0) {
      return res.status(409).json({
        success: false,
        message: 'You have already applied for this position.'
      });
    }

    const result = await pool.query(
      `INSERT INTO candidates 
        (citizen_id, election_position_id, party_id, platform, photo_url, running_mate_id)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [citizen_id, election_position_id, party_id, platform, photo_url, running_mate_id]
    );

    const roleResult = await pool.query(
      "SELECT id FROM roles WHERE name = 'candidate'"
    );
    if (roleResult.rows.length > 0) {
      await pool.query(
        `INSERT INTO citizen_roles (citizen_id, role_id) 
         VALUES ($1,$2) ON CONFLICT DO NOTHING`,
        [citizen_id, roleResult.rows[0].id]
      );
    }

    await pool.query(
      `INSERT INTO audit_logs (citizen_id, action, description, ip_address) 
       VALUES ($1,$2,$3,$4)`,
      [citizen_id, 'candidate_application',
       `Applied for election position ${election_position_id}`, req.ip]
    );

    res.status(201).json({
      success: true,
      message: 'Candidacy application submitted. Awaiting approval.',
      candidate: result.rows[0]
    });

  } catch (err) {
    console.error('Candidate apply error:', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// ADMIN REGISTER CANDIDATE (auto-approved)
const adminRegisterCandidate = async (req, res) => {
  const { citizen_id, election_position_id, party_id, platform, photo_url, running_mate_id } = req.body;

  try {
    const existing = await pool.query(
      'SELECT id FROM candidates WHERE citizen_id = $1 AND election_position_id = $2',
      [citizen_id, election_position_id]
    );
    if (existing.rows.length > 0) {
      return res.status(409).json({
        success: false,
        message: 'This citizen is already a candidate for this position.'
      });
    }

    const result = await pool.query(
      `INSERT INTO candidates 
        (citizen_id, election_position_id, party_id, platform, photo_url, running_mate_id, status)
       VALUES ($1,$2,$3,$4,$5,$6,'approved') RETURNING *`,
      [citizen_id, election_position_id, party_id, platform, photo_url, running_mate_id]
    );

    await pool.query(
      `INSERT INTO audit_logs (citizen_id, action, description, ip_address) 
       VALUES ($1,$2,$3,$4)`,
      [req.user.id, 'admin_register_candidate',
       `Admin registered candidate citizen_id ${citizen_id} for position ${election_position_id}`, req.ip]
    );

    res.status(201).json({
      success: true,
      message: 'Candidate registered and approved.',
      candidate: result.rows[0]
    });

  } catch (err) {
    console.error('Admin register candidate error:', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// GET ALL CANDIDATES
const getAllCandidates = async (req, res) => {
  const { election_id } = req.query;

  try {
    let query = `
      SELECT ca.id, ca.election_position_id, ca.platform, ca.photo_url,
             ca.status, ca.submitted_at,
             c.first_name, c.last_name, c.national_id,
             gp.title AS position,
             pp.name AS party, pp.abbreviation AS party_abbr,
             e.title AS election,
             rm.first_name AS running_mate_first,
             rm.last_name AS running_mate_last
      FROM candidates ca
      JOIN citizens c ON ca.citizen_id = c.id
      JOIN election_positions ep ON ca.election_position_id = ep.id
      JOIN government_positions gp ON ep.government_position_id = gp.id
      JOIN elections e ON ep.election_id = e.id
      LEFT JOIN political_parties pp ON ca.party_id = pp.id
      LEFT JOIN citizens rm ON ca.running_mate_id = rm.id
    `;
    const params = [];

    if (election_id) {
      query += ' WHERE ep.election_id = $1';
      params.push(election_id);
    }

    query += ' ORDER BY ca.submitted_at DESC';

    const result = await pool.query(query, params);
    res.json({
      success: true,
      total: result.rows.length,
      candidates: result.rows
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// GET SINGLE CANDIDATE
const getCandidateById = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT ca.*, c.first_name, c.last_name, c.national_id, c.email,
              gp.title AS position, pp.name AS party,
              e.title AS election
       FROM candidates ca
       JOIN citizens c ON ca.citizen_id = c.id
       JOIN election_positions ep ON ca.election_position_id = ep.id
       JOIN government_positions gp ON ep.government_position_id = gp.id
       JOIN elections e ON ep.election_id = e.id
       LEFT JOIN political_parties pp ON ca.party_id = pp.id
       WHERE ca.id = $1`,
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Candidate not found.'
      });
    }

    res.json({ success: true, candidate: result.rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// APPROVE / REJECT CANDIDATE - Admin
const updateCandidateStatus = async (req, res) => {
  const { status } = req.body;
  const validStatuses = ['approved', 'rejected', 'disqualified', 'withdrawn'];

  if (!validStatuses.includes(status)) {
    return res.status(400).json({
      success: false,
      message: `Status must be one of: ${validStatuses.join(', ')}`
    });
  }

  try {
    const result = await pool.query(
      'UPDATE candidates SET status = $1 WHERE id = $2 RETURNING *',
      [status, req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Candidate not found.'
      });
    }

    await pool.query(
      `INSERT INTO audit_logs (citizen_id, action, description, ip_address) 
       VALUES ($1,$2,$3,$4)`,
      [req.user.id, 'update_candidate_status',
       `Candidate ${req.params.id} status → ${status}`, req.ip]
    );

    await pool.query(
      "INSERT INTO notifications (citizen_id, message) VALUES ($1,$2)",
      [result.rows[0].citizen_id,
       `Your candidacy application has been ${status}.`]
    );

    res.json({
      success: true,
      message: `Candidate ${status} successfully.`,
      candidate: result.rows[0]
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

module.exports = {
  applyAsCandidate,
  adminRegisterCandidate,
  getAllCandidates,
  getCandidateById,
  updateCandidateStatus
};