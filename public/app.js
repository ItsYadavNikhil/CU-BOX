let socket = null;
let currentUser = null; // track the authenticated user name
const messagesEl = document.getElementById('messages');
const sendBtn = document.getElementById('send');
const textInput = document.getElementById('text');
const authorInput = document.getElementById('author');
const fileInput = document.getElementById('file');
const recordBtn = document.getElementById('record');
const startBtn = document.getElementById('startBtn');
const nameModal = document.getElementById('nameModal');

// GIF functionality
const gifBtn = document.getElementById('gifBtn');
const gifModal = document.getElementById('gifModal');
const gifSearch = document.getElementById('gifSearch');
const gifSearchBtn = document.getElementById('gifSearchBtn');
const gifResults = document.getElementById('gifResults');
const gifCloseBtn = document.getElementById('gifCloseBtn');

// Tenor API key - Replace with your own API key from https://developers.google.com/tenor
const TENOR_API_KEY = 'YOUR_TENOR_API_KEY';
const TENOR_CLIENT_KEY = 'studentChatBox';

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

function renderMessage(m, meName) {
  const item = el('div', 'msg');
  if ((meName && m.author === meName) || (!meName && m.me)) item.classList.add('me');
  const meta = el('div', 'meta', `${m.author} • ${new Date(m.timestamp * 1000).toLocaleTimeString()}`);
  item.appendChild(meta);
  if (m.type === 'text') {
    const c = el('div', 'content');
    c.innerText = m.content;
    item.appendChild(c);
  } else if (m.type === 'file') {
    const a = document.createElement('a');
    a.href = `/uploads/${m.filename}`;
    a.target = '_blank';
    a.className = 'content';
    a.textContent = m.content + ' (file)';
    item.appendChild(a);
  }
  messagesEl.appendChild(item);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

async function loadMessages(name) {
  try {
    const res = await fetch('/messages');
    const list = await res.json();
    messagesEl.innerHTML = '';
    list.forEach(m => renderMessage(m, name));
  } catch (e) {
    console.error('load messages failed', e);
  }
}

function connectSocket(name) {
  socket = io();
  socket.on('connect', () => console.log('socket connected'));
  socket.on('unauthorized', () => { alert('Not authorized. Please login.'); location.href = '/login.html'; });
  socket.on('message', (m) => renderMessage(m, name));
}

// Start flow: wait for user to provide name
startBtn.addEventListener('click', async () => {
  const name = (authorInput.value || '').trim();
  if (!name) return authorInput.focus();
  currentUser = name;
  // hide modal
  nameModal.style.display = 'none';
  localStorage.setItem('scb_name', name);
  await loadMessages(name);
  connectSocket(name);
});

// on page load: check if name exists in localStorage, else show modal
document.addEventListener('DOMContentLoaded', () => {
  const saved = localStorage.getItem('scb_name');
  if (saved) {
    currentUser = saved;
    authorInput.value = saved;
    nameModal.style.display = 'none';
    loadMessages(saved).then(() => connectSocket(saved));
  } else {
    nameModal.style.display = 'flex';
    nameModal.style.background = 'rgba(0,0,0,0.5)'; // ensure it's visible
  }
});

// send message
sendBtn.addEventListener('click', () => {
  const content = textInput.value.trim();
  const author = currentUser || 'Anonymous';
  if (!content || !socket) return;
  socket.emit('sendMessage', { author, content });
  textInput.value = '';
});

// Add Enter key handler to send messages
textInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    sendBtn.click();
  }
});

fileInput.addEventListener('change', async (e) => {
  const f = e.target.files[0];
  if (!f || !socket) return;
  const arr = await f.arrayBuffer();
  const author = currentUser || 'Anonymous';
  socket.emit('sendFile', { author, name: f.name, mime: f.type }, arr);
  fileInput.value = '';
});

// voice recorder
let recorder = null;
let chunks = [];
recordBtn.addEventListener('click', async () => {
  if (!socket) return alert('Join chat first');
  if (!recorder) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return alert('No microphone support');
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = (ev) => chunks.push(ev.data);
    recorder.onstop = async () => {
      const blob = new Blob(chunks, { type: 'audio/webm' });
      chunks = [];
      const arr = await blob.arrayBuffer();
      const author = currentUser || 'Anonymous';
      socket.emit('sendFile', { author, name: `voice-${Date.now()}.mp3`, mime: blob.type }, arr);
      recordBtn.innerHTML = '<img src="/components/rec.png" alt="Record" width="50" height="30">';
      recorder = null;
    };
    recorder.start();
    recordBtn.innerHTML = '<img src="/components/rec.png" alt="Stop" width="50" height="30">';
  } else {
    recorder.stop();
  }
});

// GIF Button Event Listeners
gifBtn.addEventListener('click', () => {
  if (!socket) return alert('Join chat first');
  gifModal.style.display = 'flex';
  gifModal.style.background = 'rgba(0,0,0,0.5)';
  gifSearch.value = '';
  gifResults.innerHTML = '';
});

gifCloseBtn.addEventListener('click', () => {
  gifModal.style.display = 'none';
});

gifSearchBtn.addEventListener('click', async () => {
  const query = gifSearch.value.trim();
  if (!query) return;
  await searchGifs(query);
});

gifSearch.addEventListener('keypress', async (e) => {
  if (e.key === 'Enter') {
    const query = gifSearch.value.trim();
    if (!query) return;
    await searchGifs(query);
  }
});

// Search GIFs using Tenor API
async function searchGifs(query) {
  gifResults.innerHTML = '<p style="text-align:center;padding:20px;">Searching...</p>';
  
  try {
    const limit = 12;
    const url = `https://tenor.googleapis.com/v2/search?q=${encodeURIComponent(query)}&key=${TENOR_API_KEY}&client_key=${TENOR_CLIENT_KEY}&limit=${limit}`;
    
    const res = await fetch(url);
    const data = await res.json();
    
    if (data.error) {
      gifResults.innerHTML = `<p style="text-align:center;color:red;padding:20px;">Error: ${data.error.message}</p>`;
      return;
    }
    
    const gifs = data.results;
    if (gifs.length === 0) {
      gifResults.innerHTML = '<p style="text-align:center;padding:20px;">No GIFs found. Try a different search.</p>';
      return;
    }
    
    gifResults.innerHTML = '<div class="gif-grid">';
    gifs.forEach(gif => {
      const media = gif.media_formats.gif || gif.media_formats.tinygif || gif.media_formats.mediumgif;
      if (media) {
        const img = document.createElement('img');
        img.src = media.url;
        img.alt = gif.content_description || 'GIF';
        img.title = 'Click to send';
        img.addEventListener('click', () => sendGif(media.url, gif.id));
        gifResults.appendChild(img);
      }
    });
    gifResults.innerHTML += '</div>';
    
  } catch (err) {
    console.error('GIF search error', err);
    gifResults.innerHTML = '<p style="text-align:center;color:red;padding:20px;">Failed to search GIFs. Check your API key.</p>';
  }
}

// Send GIF to chat
function sendGif(gifUrl, gifId) {
  const author = currentUser || 'Anonymous';
  socket.emit('sendMessage', { author, content: gifUrl, type: 'gif', gifId });
  gifModal.style.display = 'none';
}

// Override renderMessage to handle GIF type
const originalRenderMessage = renderMessage;
renderMessage = function(m, meName) {
  if (m.type === 'gif') {
    const item = el('div', 'msg');
    if ((meName && m.author === meName) || (!meName && m.me)) item.classList.add('me');
    const meta = el('div', 'meta', `${m.author} • ${new Date(m.timestamp * 1000).toLocaleTimeString()}`);
    item.appendChild(meta);
    const img = document.createElement('img');
    img.src = m.content;
    img.alt = 'GIF';
    img.style.maxWidth = '200px';
    img.style.borderRadius = '8px';
    item.appendChild(img);
    messagesEl.appendChild(item);
    messagesEl.scrollTop = messagesEl.scrollHeight;
    return;
  }
  originalRenderMessage(m, meName);
};
