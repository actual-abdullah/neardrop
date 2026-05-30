import { useEffect, useState, useRef } from 'react'
import { io } from 'socket.io-client'
import { motion, AnimatePresence } from 'framer-motion'

// Converts bytes to readable format
const formatFileSize = (bytes) => {
  if (!bytes) return 'Unknown size'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`
}

// All colors in one place
const theme = {
  bg: '#030712',
  border: 'rgba(255,255,255,0.08)',
  primary: '#6366f1',
  primaryGrad: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)',
  successGrad: 'linear-gradient(135deg, #22c55e 0%, #16a34a 100%)',
  errorGrad: 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)',
  text: '#f9fafb',
  textMuted: '#6b7280',
  green: '#22c55e',
}

function App() {

  // ============================================
  // ALL STATES
  // ============================================
  const socketRef = useRef(null)
  const fileInputRef = useRef(null)
  const [devices, setDevices] = useState([])
  const [myName, setMyName] = useState('')
  const [joined, setJoined] = useState(false)
  const [incomingRequest, setIncomingRequest] = useState(null)
  const [toasts, setToasts] = useState([])
  const [selectedDevice, setSelectedDevice] = useState(null)
  const [uploadProgress, setUploadProgress] = useState(0)

  // ============================================
  // TOAST FUNCTION
  // Creates a toast and auto removes after 3s
  // ============================================
  const addToast = (message, type) => {
    const id = Date.now()
    setToasts(prev => [...prev, { id, message, type }])
    setTimeout(() => {
      setToasts(prev => prev.filter(toast => toast.id !== id))
    }, 3000)
  }

  // ============================================
  // SOCKET CONNECTION
  // ============================================
  useEffect(() => {
    socketRef.current = io('http://localhost:5000', {
      transports: ['polling', 'websocket'],
      withCredentials: false,
    })

    // Server sends updated device list
    socketRef.current.on('device-list', (deviceList) => {
      setDevices(deviceList)
    })

    // Someone wants to send us a file
    socketRef.current.on('incoming-file-request', (data) => {
      setIncomingRequest(data)
    })

    // Receiver accepted or rejected our file
    socketRef.current.on('file-response-result', ({ accepted, fileName, receiverId }) => {
      if (accepted) {
        addToast(`Uploading "${fileName}"...`, 'info')
        setUploadProgress(0)

        const file = fileInputRef.current.files[0]
        const formData = new FormData()
        formData.append('file', file)
        formData.append('receiverId', receiverId)

        // XMLHttpRequest gives us progress updates
        const xhr = new XMLHttpRequest()

        // Runs every time upload progress changes
        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable) {
            const percent = Math.round((event.loaded / event.total) * 100)
            setUploadProgress(percent)
          }
        }

        // Runs when upload finishes
        xhr.onload = () => {
          if (xhr.status === 200) {
            addToast(`"${fileName}" sent successfully!`, 'success')
            setTimeout(() => setUploadProgress(0), 1000)
          } else {
            addToast('Upload failed. Try again.', 'error')
            setTimeout(() => setUploadProgress(0), 1000)
          }
        }

        // Runs if upload fails completely
        xhr.onerror = () => {
          addToast('Upload failed. Try again.', 'error')
          setUploadProgress(0)
        }

        xhr.open('POST', 'http://localhost:5000/upload')
        xhr.send(formData)

      } else {
        addToast(`"${fileName}" was rejected.`, 'error')
      }
    })

    // File is ready to download
 socketRef.current.on('file-ready', ({ fileName, downloadUrl }) => {
  addToast(`Downloading "${fileName}"...`, 'info')

  const link = document.createElement('a')
  link.href = 'http://localhost:5000' + downloadUrl
  link.download = fileName
  link.click()

  addToast(`"${fileName}" downloaded successfully!`, 'success')
})

    return () => { socketRef.current.disconnect() }
  }, [])

  // ============================================
  // HANDLERS
  // ============================================

  // Join the network
  const handleJoin = () => {
    if (myName.trim() === '') return
    socketRef.current.emit('register-device', myName)
    setJoined(true)
  }

  // Click on a device to send file
  const handleSelectDevice = (device) => {
    if (device.id === socketRef.current.id) return
    setSelectedDevice(device)
    fileInputRef.current.click()
  }

  // After file is selected
  const handleFileSelected = () => {
    const file = fileInputRef.current.files[0]
    if (!file || !selectedDevice) return
    addToast(`Asking ${selectedDevice.name} to accept "${file.name}"...`, 'info')
    socketRef.current.emit('file-request', {
      targetId: selectedDevice.id,
      fileName: file.name,
      fileSize: file.size,
      senderId: socketRef.current.id,
      senderName: myName
    })
  }

  // Receiver clicks Accept
  const handleAccept = () => {
    socketRef.current.emit('file-response', {
      senderId: incomingRequest.senderId,
      accepted: true,
      fileName: incomingRequest.fileName
    })
    addToast('Accepted! Waiting for file...', 'info')
    setIncomingRequest(null)
  }

  // Receiver clicks Reject
  const handleReject = () => {
    socketRef.current.emit('file-response', {
      senderId: incomingRequest.senderId,
      accepted: false,
      fileName: incomingRequest.fileName
    })
    setIncomingRequest(null)
    addToast('You rejected the file.', 'error')
  }

  // Toast colors based on type
  const toastColors = {
    success: {
      border: '1px solid rgba(34,197,94,0.4)',
      background: 'rgba(34,197,94,0.08)',
      color: '#4ade80',
      icon: '✅',
    },
    error: {
      border: '1px solid rgba(239,68,68,0.4)',
      background: 'rgba(239,68,68,0.08)',
      color: '#f87171',
      icon: '❌',
    },
    info: {
      border: '1px solid rgba(99,102,241,0.4)',
      background: 'rgba(99,102,241,0.08)',
      color: '#a5b4fc',
      icon: '⏳',
    },
  }

  // ============================================
  // UI
  // ============================================
  return (
    <div style={{
      minHeight: '100vh',
      background: theme.bg,
      color: theme.text,
      fontFamily: "'Inter', 'Segoe UI', sans-serif",
      position: 'relative',
      overflow: 'hidden',
    }}>

      {/* Background glow blobs */}
      <div style={{
        position: 'fixed', top: '10%', left: '15%',
        width: 500, height: 500, borderRadius: '50%',
        background: 'radial-gradient(circle, rgba(99,102,241,0.15) 0%, transparent 70%)',
        pointerEvents: 'none',
      }} />
      <div style={{
        position: 'fixed', bottom: '10%', right: '10%',
        width: 400, height: 400, borderRadius: '50%',
        background: 'radial-gradient(circle, rgba(139,92,246,0.12) 0%, transparent 70%)',
        pointerEvents: 'none',
      }} />

      {/* Main container */}
      <div style={{
        maxWidth: 560,
        margin: '0 auto',
        padding: '48px 24px',
        position: 'relative',
        zIndex: 1,
      }}>

        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          style={{ textAlign: 'center', marginBottom: 48 }}
        >
          <motion.div
            animate={{ rotate: [0, 15, -15, 0], scale: [1, 1.1, 1] }}
            transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
            style={{ fontSize: 56, marginBottom: 16, display: 'inline-block' }}
          >
            📡
          </motion.div>

          <h1 style={{
            fontSize: 36,
            fontWeight: 800,
            letterSpacing: '-0.5px',
            background: 'linear-gradient(135deg, #818cf8 0%, #c084fc 50%, #818cf8 100%)',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            margin: '0 0 8px 0',
          }}>
            NearDrop
          </h1>

          <p style={{ color: theme.textMuted, fontSize: 14, margin: 0 }}>
            ⚡ Instant file sharing on your local network
          </p>
        </motion.div>

        {/* JOIN SCREEN */}
        <AnimatePresence>
          {!joined && (
            <motion.div
              initial={{ opacity: 0, y: 30, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -30, scale: 0.95 }}
              transition={{ duration: 0.5, type: 'spring', stiffness: 200 }}
              style={{
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.08)',
                borderRadius: 20,
                padding: 32,
                backdropFilter: 'blur(20px)',
              }}
            >
              <div style={{
                height: 2,
                background: theme.primaryGrad,
                borderRadius: '20px 20px 0 0',
                marginTop: -32,
                marginLeft: -32,
                marginRight: -32,
                marginBottom: 32,
              }} />

              <h2 style={{
                fontSize: 18,
                fontWeight: 600,
                textAlign: 'center',
                marginBottom: 24,
                color: '#e5e7eb',
              }}>
                👋 What should we call your device?
              </h2>

              <div style={{ display: 'flex', gap: 12 }}>
                <input
                  type="text"
                  placeholder="e.g. Abdullah's Phone"
                  value={myName}
                  onChange={(e) => setMyName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleJoin()}
                  style={{
                    flex: 1,
                    padding: '14px 16px',
                    borderRadius: 12,
                    border: '1px solid rgba(255,255,255,0.1)',
                    background: 'rgba(255,255,255,0.05)',
                    color: '#f9fafb',
                    fontSize: 15,
                    outline: 'none',
                  }}
                  onFocus={(e) => e.target.style.border = '1px solid rgba(99,102,241,0.6)'}
                  onBlur={(e) => e.target.style.border = '1px solid rgba(255,255,255,0.1)'}
                />
                <motion.button
                  whileHover={{ scale: 1.05, boxShadow: '0 0 20px rgba(99,102,241,0.4)' }}
                  whileTap={{ scale: 0.95 }}
                  onClick={handleJoin}
                  style={{
                    padding: '14px 28px',
                    borderRadius: 12,
                    border: 'none',
                    background: theme.primaryGrad,
                    color: 'white',
                    fontSize: 15,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Join →
                </motion.button>
              </div>

              <p style={{
                textAlign: 'center',
                color: theme.textMuted,
                fontSize: 12,
                marginTop: 16,
                marginBottom: 0,
              }}>
                Your name is only visible to devices on the same network
              </p>
            </motion.div>
          )}
        </AnimatePresence>

        {/* MAIN DASHBOARD */}
        <AnimatePresence>
          {joined && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
            >
              {/* Connected badge */}
              <div style={{
                display: 'flex',
                justifyContent: 'center',
                marginBottom: 32,
              }}>
                <div style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 16px',
                  borderRadius: 100,
                  border: '1px solid rgba(99,102,241,0.3)',
                  background: 'rgba(99,102,241,0.08)',
                }}>
                  <span style={{
                    width: 8, height: 8,
                    borderRadius: '50%',
                    background: theme.green,
                    display: 'inline-block',
                    boxShadow: `0 0 8px ${theme.green}`,
                    animation: 'pulse 2s infinite',
                  }} />
                  <span style={{ fontSize: 13, color: '#d1d5db' }}>
                    Connected as{' '}
                    <strong style={{ color: '#818cf8' }}>{myName}</strong>
                  </span>
                </div>
              </div>

              {/* Hidden file input */}
              <input
                type="file"
                ref={fileInputRef}
                style={{ display: 'none' }}
                onChange={handleFileSelected}
              />

              {/* Section label */}
              <p style={{
                fontSize: 11,
                fontWeight: 600,
                letterSpacing: 2,
                color: theme.textMuted,
                textTransform: 'uppercase',
                marginBottom: 12,
              }}>
                Devices on Network
              </p>

              {/* Device list */}
              {devices.length === 0 ? (
                <motion.div
                  animate={{ opacity: [0.5, 1, 0.5] }}
                  transition={{ duration: 2, repeat: Infinity }}
                  style={{
                    textAlign: 'center',
                    padding: '48px 0',
                    color: theme.textMuted,
                  }}
                >
                  <div style={{ fontSize: 40, marginBottom: 12 }}>🔍</div>
                  <p style={{ margin: '0 0 4px 0', fontSize: 15 }}>
                    Scanning for devices...
                  </p>
                  <p style={{ margin: 0, fontSize: 12, color: '#4b5563' }}>
                    Open another tab and join the network!
                  </p>
                </motion.div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {devices.map((device, index) => {
                    const isMe = device.id === socketRef.current?.id
                    return (
                      <motion.div
                        key={device.id}
                        initial={{ opacity: 0, x: -20 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: index * 0.08 }}
                        whileHover={!isMe ? {
                          scale: 1.02,
                          boxShadow: '0 0 30px rgba(99,102,241,0.15)',
                        } : {}}
                        onClick={() => handleSelectDevice(device)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '16px 20px',
                          borderRadius: 16,
                          border: isMe
                            ? '1px solid rgba(99,102,241,0.4)'
                            : '1px solid rgba(255,255,255,0.06)',
                          background: isMe
                            ? 'rgba(99,102,241,0.08)'
                            : 'rgba(255,255,255,0.02)',
                          cursor: isMe ? 'default' : 'pointer',
                          transition: 'all 0.2s ease',
                        }}
                      >
                        {/* Left side */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                          <div style={{ position: 'relative' }}>
                            <div style={{
                              width: 44, height: 44,
                              borderRadius: 12,
                              background: isMe
                                ? 'rgba(99,102,241,0.2)'
                                : 'rgba(255,255,255,0.05)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: 20,
                              border: '1px solid rgba(255,255,255,0.08)',
                            }}>
                              📱
                            </div>
                            <span style={{
                              position: 'absolute',
                              bottom: -2, right: -2,
                              width: 12, height: 12,
                              borderRadius: '50%',
                              background: theme.green,
                              border: '2px solid #030712',
                              boxShadow: `0 0 6px ${theme.green}`,
                            }} />
                          </div>

                          <div>
                            <p style={{
                              margin: 0,
                              fontWeight: 600,
                              fontSize: 15,
                              color: isMe ? '#a5b4fc' : '#f3f4f6',
                            }}>
                              {device.name}
                            </p>
                            <p style={{
                              margin: 0,
                              fontSize: 12,
                              color: theme.textMuted,
                              marginTop: 2,
                            }}>
                              {isMe ? '✦ This is you' : '↗ Click to send a file'}
                            </p>
                          </div>
                        </div>

                        {/* Right side */}
                        {isMe ? (
                          <span style={{
                            fontSize: 11,
                            padding: '4px 10px',
                            borderRadius: 100,
                            border: '1px solid rgba(99,102,241,0.3)',
                            color: '#818cf8',
                            background: 'rgba(99,102,241,0.08)',
                          }}>
                            You
                          </span>
                        ) : (
                          <motion.div
                            whileHover={{ x: 4 }}
                            style={{
                              width: 36, height: 36,
                              borderRadius: 10,
                              background: 'rgba(99,102,241,0.15)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: 16,
                              border: '1px solid rgba(99,102,241,0.2)',
                            }}
                          >
                            📤
                          </motion.div>
                        )}
                      </motion.div>
                    )
                  })}
                </div>
              )}

              {/* Progress bar */}
              {uploadProgress > 0 && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  style={{ marginTop: 16, marginBottom: 8 }}
                >
                  <div style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 8,
                  }}>
                    <span style={{ fontSize: 12, color: '#9ca3af' }}>
                      Uploading file...
                    </span>
                    <span style={{ fontSize: 12, color: '#818cf8', fontWeight: 700 }}>
                      {uploadProgress}%
                    </span>
                  </div>
                  <div style={{
                    width: '100%', height: 6,
                    borderRadius: 100,
                    background: 'rgba(255,255,255,0.08)',
                    overflow: 'hidden',
                  }}>
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${uploadProgress}%` }}
                      transition={{ duration: 0.3, ease: 'easeOut' }}
                      style={{
                        height: '100%',
                        borderRadius: 100,
                        background: 'linear-gradient(90deg, #6366f1, #8b5cf6, #c084fc)',
                        boxShadow: '0 0 10px rgba(99,102,241,0.6)',
                      }}
                    />
                  </div>
                </motion.div>
              )}

            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ===================== */}
      {/* TOAST NOTIFICATIONS   */}
      {/* ===================== */}
      <div style={{
        position: 'fixed',
        bottom: 24,
        right: 24,
        zIndex: 100,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}>
        <AnimatePresence>
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, x: 100, scale: 0.8 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 100, scale: 0.8 }}
              transition={{ type: 'spring', stiffness: 300, damping: 25 }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '14px 16px',
                borderRadius: 14,
                minWidth: 280,
                maxWidth: 360,
                backdropFilter: 'blur(20px)',
                ...toastColors[toast.type],
              }}
            >
              {/* Left colored border */}
              <div style={{
                width: 4,
                height: 36,
                borderRadius: 4,
                background: toast.type === 'success'
                  ? '#22c55e'
                  : toast.type === 'error'
                    ? '#ef4444'
                    : '#6366f1',
                flexShrink: 0,
              }} />

              {/* Icon */}
              <span style={{ fontSize: 18, flexShrink: 0 }}>
                {toastColors[toast.type].icon}
              </span>

              {/* Message */}
              <p style={{
                margin: 0,
                fontSize: 13,
                fontWeight: 500,
                flex: 1,
                color: toastColors[toast.type].color,
              }}>
                {toast.message}
              </p>

              {/* Close button */}
              <button
                onClick={() => setToasts(prev =>
                  prev.filter(t => t.id !== toast.id)
                )}
                style={{
                  background: 'none',
                  border: 'none',
                  color: toastColors[toast.type].color,
                  cursor: 'pointer',
                  fontSize: 16,
                  padding: 4,
                  opacity: 0.7,
                  flexShrink: 0,
                }}
              >
                ✕
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* INCOMING FILE POPUP */}
      <AnimatePresence>
        {incomingRequest && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              style={{
                position: 'fixed', inset: 0, zIndex: 40,
                background: 'rgba(0,0,0,0.8)',
                backdropFilter: 'blur(12px)',
              }}
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.85, y: 30 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.85, y: 30 }}
              transition={{ type: 'spring', stiffness: 280, damping: 22 }}
              style={{
                position: 'fixed',
                top: 0, left: 0, right: 0, bottom: 0,
                margin: 'auto',
                height: 'fit-content',
                zIndex: 50,
                width: '90%', maxWidth: 380,
                background: '#0f0f1a',
                border: '1px solid rgba(99,102,241,0.3)',
                borderRadius: 24,
                padding: 32,
                textAlign: 'center',
                boxShadow: '0 0 60px rgba(99,102,241,0.2)',
              }}
            >
              <div style={{
                height: 2,
                background: theme.primaryGrad,
                borderRadius: '24px 24px 0 0',
                position: 'absolute',
                top: 0, left: 0, right: 0,
              }} />

              <motion.div
                animate={{ y: [0, -8, 0] }}
                transition={{ duration: 2, repeat: Infinity }}
                style={{ fontSize: 48, marginBottom: 16 }}
              >
                📥
              </motion.div>

              <h2 style={{
                fontSize: 20, fontWeight: 700,
                margin: '0 0 8px 0', color: '#f9fafb',
              }}>
                Incoming File
              </h2>

              <p style={{ color: theme.textMuted, fontSize: 14, margin: '0 0 16px 0' }}>
                <span style={{ color: '#818cf8', fontWeight: 600 }}>
                  {incomingRequest.senderName}
                </span>{' '}
                wants to send you:
              </p>

              <div style={{
                padding: '12px 16px',
                borderRadius: 12,
                border: '1px solid rgba(255,255,255,0.08)',
                background: 'rgba(255,255,255,0.04)',
                marginBottom: 24,
              }}>
                <p style={{
                  margin: 0, fontWeight: 600,
                  fontSize: 15, color: '#e5e7eb',
                }}>
                  📄 {incomingRequest.fileName}
                </p>
                <p style={{
                  margin: '6px 0 0 0',
                  fontSize: 12,
                  color: '#6b7280',
                }}>
                  📦 Size: {formatFileSize(incomingRequest.fileSize)}
                </p>
              </div>

              <div style={{ display: 'flex', gap: 10 }}>
                <motion.button
                  whileHover={{ scale: 1.04, boxShadow: '0 0 20px rgba(34,197,94,0.3)' }}
                  whileTap={{ scale: 0.96 }}
                  onClick={handleAccept}
                  style={{
                    flex: 1, padding: '13px 0',
                    borderRadius: 12, border: 'none',
                    background: theme.successGrad,
                    color: 'white', fontSize: 15,
                    fontWeight: 600, cursor: 'pointer',
                  }}
                >
                  ✅ Accept
                </motion.button>
                <motion.button
                  whileHover={{ scale: 1.04, boxShadow: '0 0 20px rgba(239,68,68,0.3)' }}
                  whileTap={{ scale: 0.96 }}
                  onClick={handleReject}
                  style={{
                    flex: 1, padding: '13px 0',
                    borderRadius: 12, border: 'none',
                    background: theme.errorGrad,
                    color: 'white', fontSize: 15,
                    fontWeight: 600, cursor: 'pointer',
                  }}
                >
                  ❌ Reject
                </motion.button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Pulse animation */}
      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 1; transform: scale(1); }
          50% { opacity: 0.6; transform: scale(0.85); }
        }
      `}</style>

    </div>
  )
}

export default App