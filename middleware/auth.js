const jwt = require('jsonwebtoken');
require('dotenv').config();

const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ 
      success: false, 
      message: 'Access denied. No token provided.' 
    });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(403).json({ 
      success: false, 
      message: 'Invalid or expired token.' 
    });
  }
};

const requireAdmin = (req, res, next) => {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ 
      success: false, 
      message: 'Access denied. Admins only.' 
    });
  }
  next();
};

const requireCommissioner = (req, res, next) => {
  const allowed = ['admin', 'commissioner'];
  if (!req.user || !allowed.includes(req.user.role)) {
    return res.status(403).json({ 
      success: false, 
      message: 'Access denied. Commissioners only.' 
    });
  }
  next();
};

module.exports = { authenticateToken, requireAdmin, requireCommissioner };