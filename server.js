const express = require('express');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;
const DB_FILE = path.join(__dirname, 'events.db');
const ADMIN_PASSWORD = 'admin123';
const adminTokens = new Set();

const db = new sqlite3.Database(DB_FILE, (err) => {
  if (err) {
    console.error('Failed to open database', err);
    process.exit(1);
  }
});

function createTables() {
  db.serialize(() => {
    db.run(
      `CREATE TABLE IF NOT EXISTS events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        datetime TEXT NOT NULL,
        venue TEXT NOT NULL,
        description TEXT NOT NULL,
        category TEXT NOT NULL
      )`
    );

    db.run(
      `CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL
      )`
    );

    db.run(
      `CREATE TABLE IF NOT EXISTS bookings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        registerNumber TEXT NOT NULL,
        email TEXT NOT NULL,
        phone TEXT NOT NULL,
        eventId INTEGER NOT NULL,
        tickets INTEGER NOT NULL,
        createdAt TEXT NOT NULL,
        FOREIGN KEY (eventId) REFERENCES events(id)
      )`
    );

    db.run(
      `CREATE TABLE IF NOT EXISTS contacts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL,
        message TEXT NOT NULL,
        createdAt TEXT NOT NULL
      )`
    );

    db.get('SELECT COUNT(*) as count FROM events', (err, row) => {
      if (err) return console.error(err);
      if (row.count === 0) {
        const stmt = db.prepare(
          'INSERT INTO events (name, datetime, venue, description, category) VALUES (?, ?, ?, ?, ?)'
        );

        const sampleEvents = [
          [
            'Innovation Seminar: AI in Education',
            '2026-05-10 10:00 AM',
            'Auditorium 1',
            'Explore how AI is transforming teaching, research, and campus services.',
            'Seminar'
          ],
          [
            'Creative Coding Workshop',
            '2026-05-17 02:00 PM',
            'Lab 5',
            'Hands-on workshop for students to build interactive applications.',
            'Workshop'
          ],
          [
            'Culture Fest: Music & Dance',
            '2026-06-01 06:00 PM',
            'Open Grounds',
            'An evening of departmental performances celebrating our culture.',
            'Cultural'
          ]
        ];

        sampleEvents.forEach((event) => stmt.run(event));
        stmt.finalize();
      }
    });
  });
}

function sendError(res, message, code = 400) {
  return res.status(code).json({ success: false, message });
}

createTables();

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/events', (req, res) => {
  const search = req.query.search ? `%${req.query.search.toLowerCase()}%` : '%';
  const now = new Date().toISOString();
  db.all(
    'SELECT * FROM events WHERE datetime > ? AND (LOWER(name) LIKE ? OR LOWER(description) LIKE ? OR LOWER(category) LIKE ?) ORDER BY datetime ASC',
    [now, search, search, search],
    (err, rows) => {
      if (err) return sendError(res, 'Failed to load events');
      res.json({ success: true, events: rows });
    }
  );
});

app.post('/api/bookings', (req, res) => {
  const { name, registerNumber, email, phone, eventId, tickets } = req.body;

  if (!name || !registerNumber || !email || !phone || !eventId || !tickets) {
    return sendError(res, 'All booking fields are required.');
  }

  db.get('SELECT * FROM events WHERE id = ?', [eventId], (err, event) => {
    if (err || !event) {
      return sendError(res, 'Selected event not found.');
    }

    const eventDate = new Date(event.datetime);
    const now = new Date();
    if (eventDate <= now) {
      return sendError(res, 'Cannot book tickets for past events.');
    }

    const createdAt = new Date().toISOString();
    db.run(
      'INSERT INTO bookings (name, registerNumber, email, phone, eventId, tickets, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [name, registerNumber, email, phone, eventId, tickets, createdAt],
      function (err) {
        if (err) return sendError(res, 'Failed to save booking.');
        res.json({
          success: true,
          bookingId: this.lastID,
          message: `Booking confirmed for ${event.name}. Ticket ID: ${this.lastID}`
        });
      }
    );
  });
});

app.post('/api/register', (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !email || !password) {
    return sendError(res, 'Name, email, and password are required.');
  }

  db.run(
    'INSERT INTO users (name, email, password) VALUES (?, ?, ?)',
    [name, email, password],
    function (err) {
      if (err) {
        if (err.message.includes('UNIQUE constraint failed')) {
          return sendError(res, 'Email already registered.');
        }
        return sendError(res, 'Failed to register user.');
      }
      res.json({ success: true, message: 'Registration successful. Please login.' });
    }
  );
});

app.post('/api/login', (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return sendError(res, 'Email and password are required.');
  }

  db.get('SELECT * FROM users WHERE email = ? AND password = ?', [email, password], (err, user) => {
    if (err) return sendError(res, 'Login failed.');
    if (!user) return sendError(res, 'Invalid email or password.', 401);
    res.json({ success: true, message: 'Login successful. Welcome back, ' + user.name + '!' });
  });
});

app.post('/api/contact', (req, res) => {
  const { name, email, message } = req.body;
  if (!name || !email || !message) {
    return sendError(res, 'Please fill all contact fields.');
  }

  const createdAt = new Date().toISOString();
  db.run(
    'INSERT INTO contacts (name, email, message, createdAt) VALUES (?, ?, ?, ?)',
    [name, email, message, createdAt],
    function (err) {
      if (err) return sendError(res, 'Unable to submit message.');
      res.json({ success: true, message: 'Message received. We will contact you soon.' });
    }
  );
});

function adminAuth(req, res, next) {
  const token = req.headers['x-admin-token'];
  if (!token || !adminTokens.has(token)) {
    return sendError(res, 'Unauthorized access.', 401);
  }
  next();
}

app.post('/api/admin/login', (req, res) => {
  const { password } = req.body;
  if (password !== ADMIN_PASSWORD) {
    return sendError(res, 'Invalid admin password.', 401);
  }

  const token = crypto.randomBytes(24).toString('hex');
  adminTokens.add(token);
  res.json({ success: true, token, message: 'Admin login successful.' });
});

app.get('/api/admin/events', adminAuth, (req, res) => {
  db.all('SELECT * FROM events ORDER BY datetime ASC', [], (err, rows) => {
    if (err) return sendError(res, 'Could not load events.');
    res.json({ success: true, events: rows });
  });
});

app.post('/api/admin/events', adminAuth, (req, res) => {
  const { name, datetime, venue, description, category } = req.body;
  if (!name || !datetime || !venue || !description || !category) {
    return sendError(res, 'All event fields are required.');
  }
  db.run(
    'INSERT INTO events (name, datetime, venue, description, category) VALUES (?, ?, ?, ?, ?)',
    [name, datetime, venue, description, category],
    function (err) {
      if (err) return sendError(res, 'Failed to add event.');
      res.json({ success: true, id: this.lastID, message: 'Event added.' });
    }
  );
});

app.put('/api/admin/events/:id', adminAuth, (req, res) => {
  const id = req.params.id;
  const { name, datetime, venue, description, category } = req.body;
  if (!name || !datetime || !venue || !description || !category) {
    return sendError(res, 'All event fields are required.');
  }

  db.run(
    'UPDATE events SET name = ?, datetime = ?, venue = ?, description = ?, category = ? WHERE id = ?',
    [name, datetime, venue, description, category, id],
    function (err) {
      if (err) return sendError(res, 'Failed to update event.');
      res.json({ success: true, message: 'Event updated.' });
    }
  );
});

app.delete('/api/admin/events/:id', adminAuth, (req, res) => {
  const id = req.params.id;
  db.run('DELETE FROM events WHERE id = ?', [id], function (err) {
    if (err) return sendError(res, 'Failed to delete event.');
    res.json({ success: true, message: 'Event deleted.' });
  });
});

app.get('/api/admin/bookings', adminAuth, (req, res) => {
  db.all(
    `SELECT bookings.*, events.name AS eventName, events.datetime AS eventDate
      FROM bookings
      JOIN events ON bookings.eventId = events.id
      ORDER BY bookings.createdAt DESC`,
    [],
    (err, rows) => {
      if (err) return sendError(res, 'Could not load bookings.');
      res.json({ success: true, bookings: rows });
    }
  );
});

app.get('/api/admin/contacts', adminAuth, (req, res) => {
  db.all('SELECT * FROM contacts ORDER BY createdAt DESC', [], (err, rows) => {
    if (err) return sendError(res, 'Could not load contact messages.');
    res.json({ success: true, contacts: rows });
  });
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
