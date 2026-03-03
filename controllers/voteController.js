const pool = require('../config/db');

// CAST A VOTE
const castVote = async (req, res) => {
  const { candidate_id, election_position_id } = req.body;
  const citizen_id = req.user.id;

  try {
    // Check citizen is a verified registered voter
    const voterCheck = await pool.query(
      `SELECT id, polling_station_id FROM registered_voters 
       WHERE citizen_id = $1 AND is_verified = true`,
      [citizen_id]
    );
    if (voterCheck.rows.length === 0) {
      return res.status(403).json({
        success: false,
        message: 'You must be a verified registered voter to cast a vote.'
      });
    }
    const voter = voterCheck.rows[0];

    // Check election is currently ongoing
    const electionCheck = await pool.query(
      `SELECT e.status FROM elections e
       JOIN election_positions ep ON e.id = ep.election_id
       WHERE ep.id = $1`,
      [election_position_id]
    );
    if (electionCheck.rows.length === 0 || 
        electionCheck.rows[0].status !== 'ongoing') {
      return res.status(400).json({ 
        success: false, 
        message: 'This election is not currently active.' 
      });
    }

    // Check candidate is approved
    const candidateCheck = await pool.query(
      "SELECT id FROM candidates WHERE id = $1 AND status = 'approved'",
      [candidate_id]
    );
    if (candidateCheck.rows.length === 0) {
      return res.status(400).json({ 
        success: false, 
        message: 'Invalid or unapproved candidate.' 
      });
    }

    // Check voter hasn't already voted for this position
    const duplicateVote = await pool.query(
      `SELECT id FROM votes 
       WHERE registered_voter_id = $1 AND election_position_id = $2`,
      [voter.id, election_position_id]
    );
    if (duplicateVote.rows.length > 0) {
      return res.status(409).json({ 
        success: false, 
        message: 'You have already voted for this position.' 
      });
    }

    // Cast the vote
    const result = await pool.query(
      `INSERT INTO votes 
        (registered_voter_id, candidate_id, election_position_id, polling_station_id)
       VALUES ($1,$2,$3,$4)
       RETURNING id, voted_at`,
      [voter.id, candidate_id, election_position_id, voter.polling_station_id]
    );

    await pool.query(
      `INSERT INTO audit_logs (citizen_id, action, description, ip_address) 
       VALUES ($1,$2,$3,$4)`,
      [citizen_id, 'vote_cast', 
       `Vote cast for position ${election_position_id}`, req.ip]
    );

    res.status(201).json({
      success: true,
      message: '✅ Your vote has been cast successfully.',
      vote: result.rows[0]
    });

  } catch (err) {
    console.error('Vote error:', err);
    res.status(500).json({ 
      success: false, 
      message: 'Server error while casting vote.' 
    });
  }
};

// GET MY VOTES
const getMyVotes = async (req, res) => {
  try {
    const voter = await pool.query(
      'SELECT id FROM registered_voters WHERE citizen_id = $1',
      [req.user.id]
    );
    if (voter.rows.length === 0) {
      return res.json({ 
        success: true, 
        votes: [], 
        message: 'Not registered as a voter.' 
      });
    }

    const result = await pool.query(
      `SELECT v.id, v.voted_at,
              gp.title AS position,
              e.title AS election
       FROM votes v
       JOIN election_positions ep ON v.election_position_id = ep.id
       JOIN government_positions gp ON ep.government_position_id = gp.id
       JOIN elections e ON ep.election_id = e.id
       WHERE v.registered_voter_id = $1`,
      [voter.rows[0].id]
    );

    res.json({ 
      success: true, 
      total_votes: result.rows.length, 
      votes: result.rows 
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

module.exports = { castVote, getMyVotes };