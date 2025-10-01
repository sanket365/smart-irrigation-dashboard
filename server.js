const path = require('path');
const fs = require('fs');
const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
const DB_PATH = path.join(__dirname, 'data.sqlite');

// Ensure DB exists
const db = new sqlite3.Database(DB_PATH);
db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    name TEXT NOT NULL,
    address TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`);
});

const app = express();
app.use(express.json());

// Serve static files
app.use(express.static(__dirname));

function signToken(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '7d' });
}

function authMiddleware(req, res, next) {
  const auth = req.headers.authorization || '';
  const parts = auth.split(' ');
  if (parts.length === 2 && parts[0] === 'Bearer') {
    try {
      req.user = jwt.verify(parts[1], JWT_SECRET);
      return next();
    } catch (e) {
      return res.status(401).json({ error: 'Invalid token' });
    }
  }
  return res.status(401).json({ error: 'Unauthorized' });
}

app.post('/api/register', (req, res) => {
  const { name, address, email, password } = req.body || {};
  if (!name || !address || !email || !password) return res.status(400).json({ error: 'Missing fields' });
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(email))) return res.status(400).json({ error: 'Invalid email' });
  if (String(password).length < 6) return res.status(400).json({ error: 'Password too short' });
  const password_hash = bcrypt.hashSync(String(password), 10);
  const created_at = new Date().toISOString();
  const stmt = db.prepare('INSERT INTO users (email, password_hash, name, address, created_at) VALUES (?, ?, ?, ?, ?)');
  stmt.run(String(email).toLowerCase(), password_hash, name, address, created_at, function(err) {
    if (err) {
      if (err && err.message && err.message.includes('UNIQUE')) return res.status(409).json({ error: 'Email already registered' });
      return res.status(500).json({ error: 'Failed to register' });
    }
    const token = signToken({ id: this.lastID, email: String(email).toLowerCase() });
    res.json({ token, user: { id: this.lastID, email: String(email).toLowerCase(), name, address } });
  });
});

app.post('/api/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'Missing credentials' });
  db.get('SELECT * FROM users WHERE email = ?', [String(email).toLowerCase()], (err, row) => {
    if (err) return res.status(500).json({ error: 'Server error' });
    if (!row) return res.status(401).json({ error: 'Invalid credentials' });
    const ok = bcrypt.compareSync(String(password), row.password_hash);
    if (!ok) return res.status(401).json({ error: 'Invalid credentials' });
    const token = signToken({ id: row.id, email: row.email });
    res.json({ token, user: { id: row.id, email: row.email, name: row.name, address: row.address } });
  });
});

app.get('/api/me', authMiddleware, (req, res) => {
  db.get('SELECT id, email, name, address FROM users WHERE id = ?', [req.user.id], (err, row) => {
    if (err) return res.status(500).json({ error: 'Server error' });
    if (!row) return res.status(404).json({ error: 'Not found' });
    res.json({ user: row });
  });
});

app.put('/api/me', authMiddleware, (req, res) => {
  const { name, address } = req.body || {};
  if (!name || !address) return res.status(400).json({ error: 'Missing fields' });
  db.run('UPDATE users SET name = ?, address = ? WHERE id = ?', [name, address, req.user.id], function(err) {
    if (err) return res.status(500).json({ error: 'Server error' });
    if (this.changes === 0) return res.status(404).json({ error: 'Not found' });
    res.json({ ok: true });
  });
});

app.put('/api/me/password', authMiddleware, (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!currentPassword || !newPassword) return res.status(400).json({ error: 'Missing fields' });
  if (String(newPassword).length < 6) return res.status(400).json({ error: 'Password too short' });
  db.get('SELECT * FROM users WHERE id = ?', [req.user.id], (err, row) => {
    if (err) return res.status(500).json({ error: 'Server error' });
    if (!row) return res.status(404).json({ error: 'Not found' });
    const ok = bcrypt.compareSync(String(currentPassword), row.password_hash);
    if (!ok) return res.status(401).json({ error: 'Current password incorrect' });
    const password_hash = bcrypt.hashSync(String(newPassword), 10);
    db.run('UPDATE users SET password_hash = ? WHERE id = ?', [password_hash, req.user.id], function(updateErr) {
      if (updateErr) return res.status(500).json({ error: 'Server error' });
      res.json({ ok: true });
    });
  });
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});


