const express = require('express');
const cors = require('cors');
require('dotenv').config();

const app = express();
const routes = require('./routes/index');

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use('/api', routes);

app.get('/', (req, res) => {
  res.json({
    success: true,
    message: 'National Election Management System API',
    version: '1.0.0',
    status: 'running',
    endpoints: {
      auth: '/api/auth',
      voters: '/api/voters',
      candidates: '/api/candidates',
      votes: '/api/votes',
      results: '/api/results',
      admin: '/api/admin'
    }
  });
});

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: 'Route ' + req.originalUrl + ' not found.'
  });
});

app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ success: false, message: 'Internal server error.' });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, function() {
  console.log('');
  console.log('National Election Management System');
  console.log('=====================================');
  console.log('Server running at http://localhost:' + PORT);
  console.log('Database: ' + process.env.DB_NAME + ' @ ' + process.env.DB_HOST);
  console.log('=====================================');
  console.log('');
});

module.exports = app;