// ===== server.js =====
const express = require('express')
const cors = require('cors')
const multer = require('multer')
const { Pool } = require('pg')
const path = require('path')
const fs = require('fs')

const app = express()
const port = 3002

app.use(cors())
app.use(express.json())

// --- PostgreSQL ---
const pool = new Pool({
  host: 'db',
  port: 5432,
  user: 'wikijs',
  password: 'wikijsrocks',
  database: 'wiki'
})

// --- Upload setup ---
const uploadDir = path.join(__dirname, 'uploads')
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir)

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const unique = Date.now().toString(16) + Math.random().toString(16).slice(2)
    cb(null, unique + path.extname(file.originalname))
  }
})

const upload = multer({ storage })

// --- Serve uploaded files (with video support) ---
app.get('/uploads/:filename', (req, res) => {
  const filePath = path.join(uploadDir, req.params.filename)

  fs.stat(filePath, (err, stats) => {
    if (err) {
      console.error('Ошибка доступа к файлу:', err)
      return res.status(404).end('File not found')
    }

    const ext = path.extname(filePath).toLowerCase()
    const isVideo = ['.mp4', '.webm', '.ogg'].includes(ext)

    // --- Если это не видео — просто отправляем файл ---
    if (!isVideo) {
      return res.sendFile(filePath)
    }

    // --- Если это видео — включаем поддержку Range ---
    const range = req.headers.range
    if (!range) {
      res.writeHead(200, {
        'Content-Length': stats.size,
        'Content-Type': 'video/' + ext.slice(1)
      })
      fs.createReadStream(filePath).pipe(res)
      return
    }

    const CHUNK_SIZE = 10 ** 6 // ~1MB
    const start = Number(range.replace(/\D/g, ''))
    const end = Math.min(start + CHUNK_SIZE, stats.size - 1)

    const contentLength = end - start + 1
    const headers = {
      'Content-Range': `bytes ${start}-${end}/${stats.size}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': contentLength,
      'Content-Type': 'video/' + ext.slice(1)
    }

    res.writeHead(206, headers)
    fs.createReadStream(filePath, { start, end }).pipe(res)
  })
})

// Остальные файлы (например изображения) отдаются express.static
app.use('/uploads', express.static(uploadDir))

// --- Upload endpoint ---
app.post('/upload', upload.array('files'), (req, res) => {
  const files = req.files.map(f => `/uploads/${f.filename}`)
  res.json({ files })
})

// --- Get all markers ---
app.get('/markers', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM map_markers ORDER BY id DESC')
    console.log('Загружено меток:', result.rows.length)
    if (result.rows.length > 0) {
      console.log('Пример метки:', JSON.stringify(result.rows[0], null, 2))
    }
    res.json(result.rows)
  } catch (err) {
    console.error('Ошибка при загрузке меток:', err)
    res.status(500).send('Error fetching markers')
  }
})

// --- Create marker ---
app.post('/markers', async (req, res) => {
  try {
    console.log('\n=== СОЗДАНИЕ НОВОЙ МЕТКИ ===')
    console.log('Полное тело запроса:', JSON.stringify(req.body, null, 2))

    const { lat, lng, title, description, media, color } = req.body

    console.log('Извлечённые данные:')
    console.log('  lat:', lat)
    console.log('  lng:', lng)
    console.log('  title:', title)
    console.log('  description:', description)
    console.log('  media:', media)
    console.log('  color (RAW):', color, 'тип:', typeof color)

    let colorValue = '#4a90e2'
    if (color) {
      colorValue = String(color).trim()
      console.log('  color (после trim):', colorValue)
      if (!/^#[0-9A-Fa-f]{6}$/.test(colorValue)) {
        console.warn('  ⚠️ Неверный формат цвета, использую дефолт')
        colorValue = '#4a90e2'
      }
    }
    console.log('  color (FINAL):', colorValue)

    const q = `
      INSERT INTO map_markers (lat, lng, title, description, media, color)
      VALUES ($1, $2, $3, $4, $5::jsonb, $6)
      RETURNING *`
    const vals = [
      lat,
      lng,
      title,
      description || null,
      JSON.stringify(media || []),
      colorValue
    ]
    console.log('SQL параметры:', vals)

    const result = await pool.query(q, vals)
    console.log('Результат из БД:', JSON.stringify(result.rows[0], null, 2))
    console.log('=== КОНЕЦ СОЗДАНИЯ МЕТКИ ===\n')
    res.json(result.rows[0])
  } catch (err) {
    console.error('❌ Ошибка при создании метки:', err)
    console.error('Stack:', err.stack)
    res.status(500).json({
      error: 'Error creating marker',
      message: err.message
    })
  }
})

// --- Update marker ---
app.put('/markers/:id', async (req, res) => {
  try {
    const { id } = req.params
    const { lat, lng, title, description, media, color } = req.body

    console.log('Обновление метки:', id, 'новый цвет:', color)
    const colorValue = (color && String(color).trim()) || '#4a90e2'

    const q = `
      UPDATE map_markers
      SET lat=$1, lng=$2, title=$3, description=$4, media=$5::jsonb, color=$6
      WHERE id=$7
      RETURNING *`
    const vals = [
      lat,
      lng,
      title,
      description || null,
      JSON.stringify(media || []),
      colorValue,
      id
    ]

    const result = await pool.query(q, vals)
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Marker not found' })
    }
    res.json(result.rows[0])
  } catch (err) {
    console.error('Ошибка при обновлении метки:', err)
    res.status(500).json({ error: 'Error updating marker' })
  }
})

// --- Delete marker ---
app.delete('/markers/:id', async (req, res) => {
  try {
    const { id } = req.params
    const result = await pool.query('DELETE FROM map_markers WHERE id=$1 RETURNING *', [id])
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Marker not found' })
    }
    res.json({ deleted: true, marker: result.rows[0] })
  } catch (err) {
    console.error('Ошибка при удалении метки:', err)
    res.status(500).json({ error: 'Error deleting marker' })
  }
})

app.listen(port, () => {
  console.log(`Map API listening on port ${port}`)
  console.log('Проверка подключения к БД...')

  pool.query('SELECT NOW()', (err, res) => {
    if (err) {
      console.error('❌ Ошибка подключения к БД:', err)
    } else {
      console.log('✅ Подключение к БД успешно:', res.rows[0].now)
    }
  })
})
