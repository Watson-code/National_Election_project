const pool = require('../config/db');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
require('dotenv').config();

// REGISTER
const register = async (req, res) => {
  const {
    national_id, first_name, last_name, email,
    phone_number, password, date_of_birth,
    gender, occupation, region_id, constituency_id
  } = req.body;

  try {
    const existing = await pool.query(
      'SELECT id FROM citizens WHERE national_id = $1 OR email = $2',
      [national_id, email]
    );
    if (existing.rows.length > 0) {
      return res.status(409).json({ 
        success: false, 
        message: 'National ID or email already registered.' 
      });
    }

    const password_hash = await bcrypt.hash(password, 12);

    const result = await pool.query(
      `INSERT INTO citizens 
        (national_id, first_name, last_name, email, phone_number,
         password_hash, date_of_birth, gender, occupation, 
         region_id, constituency_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       RETURNING id, national_id, first_name, last_name, email`,
      [national_id, first_name, last_name, email, phone_number,
       password_hash, date_of_birth, gender, occupation, 
       region_id, constituency_id]
    );

    const roleResult = await pool.query(
      "SELECT id FROM roles WHERE name = 'voter'"
    );
    if (roleResult.rows.length > 0) {
      await pool.query(
        'INSERT INTO citizen_roles (citizen_id, role_id) VALUES ($1,$2)',
        [result.rows[0].id, roleResult.rows[0].id]
      );
    }

    await pool.query(
      `INSERT INTO audit_logs (citizen_id, action, description, ip_address) 
       VALUES ($1,$2,$3,$4)`,
      [result.rows[0].id, 'register', 'Citizen registered', req.ip]
    );

    res.status(201).json({
      success: true,
      message: 'Citizen registered successfully.',
      citizen: result.rows[0]
    });

  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ 
      success: false, 
      message: 'Server error during registration.' 
    });
  }
};

// LOGIN
const login = async (req, res) => {
  const { national_id, password } = req.body;

  try {
    const result = await pool.query(
      'SELECT * FROM citizens WHERE national_id = $1 AND is_active = true',
      [national_id]
    );
    if (result.rows.length === 0) {
      return res.status(401).json({ 
        success: false, 
        message: 'Invalid national ID or password.' 
      });
    }

    const citizen = result.rows[0];
    const validPassword = await bcrypt.compare(password, citizen.password_hash);
    if (!validPassword) {
      return res.status(401).json({ 
        success: false, 
        message: 'Invalid national ID or password.' 
      });
    }

    const roleResult = await pool.query(
      `SELECT r.name FROM roles r
       JOIN citizen_roles cr ON r.id = cr.role_id
       WHERE cr.citizen_id = $1 LIMIT 1`,
      [citizen.id]
    );
    const role = roleResult.rows.length > 0 ? roleResult.rows[0].name : 'voter';

    const token = jwt.sign(
      { id: citizen.id, national_id: citizen.national_id, role },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN }
    );

    await pool.query(
      `INSERT INTO audit_logs (citizen_id, action, description, ip_address) 
       VALUES ($1,$2,$3,$4)`,
      [citizen.id, 'login', 'Citizen logged in', req.ip]
    );

    res.json({
      success: true,
      message: 'Login successful.',
      token,
      citizen: {
        id: citizen.id,
        national_id: citizen.national_id,
        first_name: citizen.first_name,
        last_name: citizen.last_name,
        email: citizen.email,
        role
      }
    });

  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ 
      success: false, 
      message: 'Server error during login.' 
    });
  }
};

// GET MY PROFILE
const getMe = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT c.id, c.national_id, c.first_name, c.last_name, 
              c.email, c.phone_number, c.date_of_birth, 
              c.gender, c.occupation,
              r.name AS region, con.name AS constituency
       FROM citizens c
       LEFT JOIN regions r ON c.region_id = r.id
       LEFT JOIN constituencies con ON c.constituency_id = con.id
       WHERE c.id = $1`,
      [req.user.id]
    );
    res.json({ success: true, citizen: result.rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

module.exports = { register, login, getMe };