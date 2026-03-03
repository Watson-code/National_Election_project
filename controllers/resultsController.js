const pool = require('../config/db');

// GET LIVE RESULTS
const getLiveResults = async (req, res) => {
  const { election_id } = req.params;

  try {
    const result = await pool.query(
      `SELECT
          gp.title AS position,
          c.first_name || ' ' || c.last_name AS candidate_name,
          c.national_id,
          pp.name AS party,
          pp.abbreviation AS party_abbr,
          COUNT(v.id) AS vote_count
       FROM election_positions ep
       JOIN government_positions gp ON ep.government_position_id = gp.id
       JOIN candidates ca ON ca.election_position_id = ep.id 
            AND ca.status = 'approved'
       JOIN citizens c ON ca.citizen_id = c.id
       LEFT JOIN political_parties pp ON ca.party_id = pp.id
       LEFT JOIN votes v ON v.candidate_id = ca.id
       WHERE ep.election_id = $1
       GROUP BY gp.title, c.first_name, c.last_name, 
                c.national_id, pp.name, pp.abbreviation
       ORDER BY gp.title, vote_count DESC`,
      [election_id]
    );

    // Group results by position
    const grouped = {};
    result.rows.forEach(row => {
      if (!grouped[row.position]) grouped[row.position] = [];
      grouped[row.position].push(row);
    });

    res.json({ success: true, election_id, results: grouped });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// DECLARE OFFICIAL RESULTS
const declareResults = async (req, res) => {
  const { election_position_id } = req.params;

  try {
    const tally = await pool.query(
      `SELECT ca.id AS candidate_id, COUNT(v.id) AS total_votes
       FROM candidates ca
       LEFT JOIN votes v ON v.candidate_id = ca.id
       WHERE ca.election_position_id = $1 AND ca.status = 'approved'
       GROUP BY ca.id
       ORDER BY total_votes DESC`,
      [election_position_id]
    );

    if (tally.rows.length === 0) {
      return res.status(404).json({ 
        success: false, 
        message: 'No candidates found for this position.' 
      });
    }

    for (let i = 0; i < tally.rows.length; i++) {
      const { candidate_id, total_votes } = tally.rows[i];
      const is_winner = i === 0;

      await pool.query(
        `INSERT INTO election_results
          (election_position_id, candidate_id, total_votes, is_winner, 
           declared_at, declared_by)
         VALUES ($1,$2,$3,$4,NOW(),$5)
         ON CONFLICT (election_position_id, candidate_id)
         DO UPDATE SET total_votes = $3, is_winner = $4, 
                       declared_at = NOW(), declared_by = $5`,
        [election_position_id, candidate_id, total_votes, is_winner, req.user.id]
      );
    }

    // Notify the winner
    const winner = tally.rows[0];
    const winnerCitizen = await pool.query(
      'SELECT citizen_id FROM candidates WHERE id = $1',
      [winner.candidate_id]
    );
    if (winnerCitizen.rows.length > 0) {
      await pool.query(
        'INSERT INTO notifications (citizen_id, message) VALUES ($1,$2)',
        [winnerCitizen.rows[0].citizen_id,
         '🎉 Congratulations! You have been declared the winner.']
      );
    }

    await pool.query(
      `INSERT INTO audit_logs (citizen_id, action, description, ip_address) 
       VALUES ($1,$2,$3,$4)`,
      [req.user.id, 'declare_results', 
       `Results declared for position ${election_position_id}`, req.ip]
    );

    res.json({ 
      success: true, 
      message: 'Results declared successfully.', 
      results: tally.rows 
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// GET OFFICIAL RESULTS
const getOfficialResults = async (req, res) => {
  const { election_id } = req.params;

  try {
    const result = await pool.query(
      `SELECT er.total_votes, er.is_winner, er.declared_at,
              gp.title AS position,
              c.first_name || ' ' || c.last_name AS candidate_name,
              pp.name AS party, pp.abbreviation,
              dec.first_name || ' ' || dec.last_name AS declared_by
       FROM election_results er
       JOIN candidates ca ON er.candidate_id = ca.id
       JOIN citizens c ON ca.citizen_id = c.id
       JOIN election_positions ep ON er.election_position_id = ep.id
       JOIN government_positions gp ON ep.government_position_id = gp.id
       LEFT JOIN political_parties pp ON ca.party_id = pp.id
       LEFT JOIN citizens dec ON er.declared_by = dec.id
       WHERE ep.election_id = $1
       ORDER BY gp.title, er.total_votes DESC`,
      [election_id]
    );

    const grouped = {};
    result.rows.forEach(row => {
      if (!grouped[row.position]) grouped[row.position] = [];
      grouped[row.position].push(row);
    });

    res.json({ success: true, election_id, official_results: grouped });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

module.exports = { getLiveResults, declareResults, getOfficialResults };