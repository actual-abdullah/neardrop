// server/src/app.js

const express = require('express');
const http = require('http');
const cors = require('cors');
const { Server } = require('socket.io');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
require('dotenv').config();

const app = express();
const server = http.createServer(app);

// REPLACE WITH THIS
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
    credentials: false
  },
  transports: ['websocket', 'polling']
})

app.use(cors());
app.use(express.json());

// This creates an "uploads" folder if it doesn't exist
// Like creating a storage room to keep received files
const uploadsDir = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir);
}

// Multer setup — controls how uploaded files are saved
// Like setting rules for your storage room
const storage = multer.diskStorage({

  // Where to save the file
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },

  // What name to give the file
  // We add a timestamp to avoid duplicate names
  filename: (req, file, cb) => {
    const uniqueName = Date.now() + '-' + file.originalname;
    cb(null, uniqueName);
  }
});

const upload = multer({ storage });

// Attendance register for devices
const devices = {};

// ============================================
// SOCKET.IO EVENTS
// ============================================

io.on('connection', (socket) => {
  console.log(`✅ New device connected: ${socket.id}`);

  // Device registers its name
  socket.on('register-device', (deviceName) => {
    devices[socket.id] = {
      id: socket.id,
      name: deviceName,
    };
    console.log(`📱 Device registered: ${deviceName}`);
    io.emit('device-list', Object.values(devices));
  });

  // Sender requests to send a file to receiver
  // Like knocking on someone's door before entering
  socket.on('file-request', ({ targetId, fileName, fileSize, senderId, senderName }) => {
    console.log(`📤 ${senderName} wants to send "${fileName}" to ${devices[targetId]?.name}`);

    // Send the request ONLY to the target device
    // Like knocking on one specific door
    io.to(targetId).emit('incoming-file-request', {
      fileName,
      fileSize,
      senderId,
      senderName
    });
  });

  // Receiver responded (accepted or rejected)
  socket.on('file-response', ({ senderId, accepted, fileName }) => {
    // Tell the sender what the receiver decided
    io.to(senderId).emit('file-response-result', {
      accepted,
      fileName,
      receiverId: socket.id
    });
  });

  // Device disconnects
  socket.on('disconnect', () => {
    console.log(`❌ Device disconnected: ${devices[socket.id]?.name}`);
    delete devices[socket.id];
    io.emit('device-list', Object.values(devices));
  });
});

// ============================================
// REST API ROUTES
// ============================================

// File upload route
// Sender calls this after receiver accepts
app.post('/upload', upload.single('file'), (req, res) => {
  const { receiverId } = req.body;
  const file = req.file;

  if (!file) {
    return res.status(400).json({ error: 'No file uploaded' });
  }

  console.log(`📁 File uploaded: ${file.originalname}`);

  // Tell receiver to download the file
  io.to(receiverId).emit('file-ready', {
    fileName: file.originalname,
    downloadUrl: `/download/${file.filename}`
  });

  res.json({ success: true, fileName: file.filename });
});

// File download route
// Receiver calls this to download the file
app.get('/download/:filename', (req, res) => {
  const filePath = path.join(uploadsDir, req.params.filename);
  res.download(filePath);
});

// Test route
app.get('/', (req, res) => {
  res.json({ message: 'LocalSend Clone Server is Running ✅' });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`✅ Server running on http://localhost:${PORT}`);
});