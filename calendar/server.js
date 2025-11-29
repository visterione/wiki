const express = require('express')
const { google } = require('googleapis')
const path = require('path')
const cors = require('cors')

const app = express()
app.use(express.json())
app.use(cors()) // разрешаем все источники, можно ограничить по домену Wiki.js

// Авторизация через Service Account
const auth = new google.auth.GoogleAuth({
  scopes: ['https://www.googleapis.com/auth/calendar'],
  keyFile: path.join(__dirname, 'service-account.json')
})

const calendar = google.calendar('v3')

// ID календаря, куда будут добавляться события
const CALENDAR_ID = 'da8f46a8321304b80ceef50afc5436ffcecd6cf69509c0b3d244e1e52c7142e0@group.calendar.google.com'

// Эндпоинт для добавления события
app.post('/add-event', async (req, res) => {
  console.log('POST /add-event received:', req.body)

  try {
    const { title, start, end, description } = req.body
    const authClient = await auth.getClient()

    await calendar.events.insert({
      auth: authClient,
      calendarId: CALENDAR_ID,
      requestBody: {
        summary: title,
        description,
        start: { dateTime: new Date(start).toISOString() },
        end: { dateTime: new Date(end).toISOString() }
      }
    })

    console.log('Событие успешно создано в календаре:', title)
    res.json({ message: 'Событие успешно создано!' })
  } catch (err) {
    console.error('Ошибка при добавлении события:', err)
    res.status(500).json({ message: 'Ошибка при создании события' })
  }
})

// Минимальный GET для проверки работы сервера
app.get('/', (req, res) => res.send('Calendar server работает!'))

// Запуск сервера на 0.0.0.0, чтобы доступ был из других контейнеров
const PORT = 3002
app.listen(PORT, '0.0.0.0', () => console.log(`Calendar server running on port ${PORT}`))
