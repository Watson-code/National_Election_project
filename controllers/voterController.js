const pool = require('../config/db');

// REGISTER AS VOTER
const registerVoter = async (req, res) => {
  const { polling_station_id } = req.body;
  const citizen_id = req.user.id;

  try {
    const existing = await pool.query(
      'SELECT id FROM registered_voters WHERE citizen_id = $1',
      [citizen_id]
    );
    if (existing.rows.length > 0) {
      return res.status(409).json({ 
        success: false, 
        message: 'You are already registered as a voter.' 
      });
    }

    const citizen = await pool.query(
      'SELECT date_of_birth FROM citizens WHERE id = $1',
      [citizen_id]
    );
    const dob = new Date(citizen.rows[0].date_of_birth);
    const age = Math.floor((Date.now() - dob) / (365.25 * 24 * 60 * 60 * 1000));
    if (age < 18) {
      return res.status(400).json({ 
        success: false, 
        message: 'You must be 18 or older to register as a voter.' 
      });
    }

    const voter_registration_number = 'VRN-' + Date.now() + '-' + citizen_id;

    const result = await pool.query(
      `INSERT INTO registered_voters 
        (citizen_id, polling_station_id, voter_registration_number)
       VALUES ($1,$2,$3) RETURNING *`,
      [citizen_id, polling_station_id, voter_registration_number]
    );

    await pool.query(
      `INSERT INTO audit_logs (citizen_id, action, description, ip_address) 
       VALUES ($1,$2,$3,$4)`,
      [citizen_id, 'voter_registration', 'Registered as voter', req.ip]
    );

    res.status(201).json({
      success: true,
      message: 'Voter registration submitted. Awaiting verification.',
      voter: result.rows[0]
    });

  } catch (err) {
    console.error('Voter registration error:', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// GET MY VOTER STATUS
const getVoterStatus = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT rv.*, ps.name AS polling_station, ps.location_address
       FROM registered_voters rv
       LEFT JOIN polling_stations ps ON rv.polling_station_id = ps.id
       WHERE rv.citizen_id = $1`,
      [req.user.id]
    );

    if (result.rows.length === 0) {
      return res.json({ 
        success: true, 
        registered: false, 
        message: 'Not registered as a voter yet.' 
      });
    }

    res.json({ success: true, registered: true, voter: result.rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// GET ALL VOTERS - Admin
const getAllVoters = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT rv.id, rv.voter_registration_number, rv.registration_date,
              rv.is_verified, rv.verified_at,
              c.first_name, c.last_name, c.national_id, c.email,
              ps.name AS polling_station,
              con.name AS constituency
       FROM registered_voters rv
       JOIN citizens c ON rv.citizen_id = c.id
       LEFT JOIN polling_stations ps ON rv.polling_station_id = ps.id
       LEFT JOIN constituencies con ON c.constituency_id = con.id
       ORDER BY rv.registration_date DESC`
    );
    res.json({ success: true, total: result.rows.length, voters: result.rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

// VERIFY A VOTER - Admin/Commissioner
const verifyVoter = async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query(
      `UPDATE registered_voters
       SET is_verified = true, verified_by = $1, verified_at = NOW()
       WHERE id = $2 RETURNING *`,
      [req.user.id, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ 
        success: false, 
        message: 'Voter not found.' 
      });
    }

    await pool.query(
      `INSERT INTO audit_logs (citizen_id, action, description, ip_address) 
       VALUES ($1,$2,$3,$4)`,
      [req.user.id, 'verify_voter', `Verified voter ID ${id}`, req.ip]
    );

    res.json({ 
      success: true, 
      message: 'Voter verified successfully.', 
      voter: result.rows[0] 
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

module.exports = { registerVoter, getVoterStatus, getAllVoters, verifyVoter };