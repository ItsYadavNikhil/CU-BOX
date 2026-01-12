const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const { Server } = require('socket.io');
// use a simple JSON file as storage to avoid native-build deps
const cookie = require('cookie');

const APP_PASSWORD = 'MCA512';
const UPLOAD_DIR = path.join(__dirname, 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR);

const DB_FILE = path.join(__dirname, 'chat.json');
let messages = [];
let nextId = 1;

function loadMessages() {
  try {
    if (fs.existsSync(DB_FILE)) {
      const txt = fs.readFileSync(DB_FILE, 'utf8') || '[]';
      messages = JSON.parse(txt || '[]');
      if (!Array.isArray(messages)) messages = [];
      nextId = messages.reduce((max, m) => Math.max(max, m.id || 0), 0) + 1;
    } else {
      messages = [];
      fs.writeFileSync(DB_FILE, JSON.stringify(messages, null, 2));
    }
  } catch (err) {
    console.error('loadMessages error', err);
    messages = [];
  }
}

function saveMessages() {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(messages, null, 2));
  } catch (err) {
    console.error('saveMessages error', err);
  }
}

// delete messages older than 1 hour and remove associated files
function cleanupOldMessages() {
  const cutoff = Math.floor(Date.now() / 1000) - 60 * 60; // seconds
  const old = messages.filter(m => m.timestamp < cutoff);
  if (old.length === 0) return;
  for (const m of old) {
    if (m.type === 'file' && m.filename) {
      const p = path.join(UPLOAD_DIR, m.filename);
      try { if (fs.existsSync(p)) fs.unlinkSync(p); } catch (e) { /* ignore */ }
    }
  }
  messages = messages.filter(m => m.timestamp >= cutoff);
  saveMessages();
}

// run cleanup every minute
setInterval(cleanupOldMessages, 60 * 1000);
loadMessages();

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// root route: serve login or chat based on auth
app.get('/', (req, res) => {
  const cookies = req.headers.cookie ? cookie.parse(req.headers.cookie) : {};
  if (cookies.auth === '1') {
    res.sendFile(path.join(__dirname, 'public', 'index.html'), (err) => {
      if (err) res.status(500).send('Error loading chat');
    });
  } else {
    res.sendFile(path.join(__dirname, 'public', 'login.html'), (err) => {
      if (err) res.status(500).send('Error loading login');
    });
  }
});

// static assets (CSS/JS/uploads)
app.use(express.static(path.join(__dirname, 'public')));

// serve components folder (for icons)
app.use('/components', express.static(path.join(__dirname, 'components')));

// Simple auth flow: POST /auth with { password } => set cookie
app.post('/auth', (req, res) => {
  const pw = req.body.password;
  if (pw === APP_PASSWORD) {
    res.cookie('auth', '1', { httpOnly: true });
    return res.json({ ok: true });
  }
  return res.status(401).json({ ok: false });
});

// route to check auth status
app.get('/auth-status', (req, res) => {
  const cookies = req.headers.cookie ? cookie.parse(req.headers.cookie) : {};
  if (cookies.auth === '1') return res.json({ ok: true });
  return res.json({ ok: false });
});

// serve uploaded files
app.use('/uploads', express.static(UPLOAD_DIR));

// get recent messages (last 200)
app.get('/messages', (req, res) => {
  const rows = messages.slice(-200);
  res.json(rows);
});

// Socket.io handling
io.on('connection', (socket) => {
  // check auth cookie in handshake
  const cookies = socket.handshake.headers.cookie ? cookie.parse(socket.handshake.headers.cookie) : {};
  if (cookies.auth !== '1') {
    // refuse connection
    socket.emit('unauthorized');
    socket.disconnect(true);
    return;
  }

  socket.on('sendMessage', (msg) => {
    const ts = Math.floor(Date.now() / 1000);
    const saved = {
      id: nextId++,
      author: msg.author || 'Anonymous',
      content: msg.content || '',
      type: msg.type || 'text',
      filename: null,
      timestamp: ts,
    };
    messages.push(saved);
    saveMessages();
    io.emit('message', saved);
  });

  // file message: { author, name, mime } with binary as next arg
  socket.on('sendFile', (meta, buffer) => {
    try {
      const author = meta.author || 'Anonymous';
      const originalName = meta.name || 'file';
      const mime = meta.mime || 'application/octet-stream';
      const ext = path.extname(originalName) || '';
      const tsms = Date.now();
      const filename = `${tsms}-${Math.random().toString(36).slice(2)}${ext}`;
      const savePath = path.join(UPLOAD_DIR, filename);
      fs.writeFileSync(savePath, Buffer.from(buffer));
      const ts = Math.floor(Date.now() / 1000);
      const saved = {
        id: nextId++,
        author,
        content: originalName,
        type: 'file',
        filename,
        timestamp: ts,
      };
      messages.push(saved);
      saveMessages();
      io.emit('message', saved);
    } catch (err) {
      console.error('sendFile error', err);
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));