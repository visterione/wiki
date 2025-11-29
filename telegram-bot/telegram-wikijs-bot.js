// telegram-calendar-bot.js
require('dotenv').config()
const TelegramBot = require('node-telegram-bot-api')
const { google } = require('googleapis')
const path = require('path')

// -------------------- Настройки --------------------
const TG_TOKEN = process.env.TG_TOKEN
if (!TG_TOKEN) {
  console.error('Не задан TG_TOKEN в .env')
  process.exit(1)
}

const bot = new TelegramBot(TG_TOKEN, { polling: true })
const subscribers = new Set() // подписчики

// ------------------- Google Calendar -------------------
const auth = new google.auth.GoogleAuth({
  keyFile: path.join(__dirname, 'service-account.json'),
  scopes: ['https://www.googleapis.com/auth/calendar.readonly']
})
const calendar = google.calendar('v3')
const CALENDAR_ID = 'da8f46a8321304b80ceef50afc5436ffcecd6cf69509c0b3d244e1e52c7142e0@group.calendar.google.com'

const sentReminders = new Set() // уже отправленные события

// Получение ближайших событий
async function fetchUpcomingEvents() {
  try {
    const authClient = await auth.getClient()
    const now = new Date().toISOString()
    const res = await calendar.events.list({
      auth: authClient,
      calendarId: CALENDAR_ID,
      timeMin: now,
      maxResults: 20,
      singleEvents: true,
      orderBy: 'startTime'
    })
    return res.data.items || []
  } catch (err) {
    console.error('Ошибка при получении событий:', err)
    return []
  }
}

// Отправка напоминаний
async function sendEventReminders() {
  const events = await fetchUpcomingEvents()
  const now = Date.now()

  for (const e of events) {
    const startTime = new Date(e.start.dateTime || e.start.date).getTime()
    const diff = startTime - now

    // Напоминание за 1 день (24*60*60*1000 ms)
    if (diff > 0 && diff < 24 * 60 * 60 * 1000 && !sentReminders.has(e.id)) {
      const startDate = new Date(e.start.dateTime || e.start.date)
      const formattedDate = startDate.toLocaleString('ru-RU', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      })

      const text = `📅 Напоминание: *${e.summary}*\n` +
                   `Дата и время: ${formattedDate}\n` +
                   `${e.description || ''}`

      for (const chatId of subscribers) {
        await bot.sendMessage(chatId, text, { parse_mode: 'Markdown' })
      }

      sentReminders.add(e.id)
    }
  }
}

// ------------------- Telegram Handlers -------------------
bot.onText(/\/start/, (msg) => {
  bot.sendMessage(msg.chat.id, 'Привет! Я бот напоминаний о событиях. /help для команд')
})

bot.onText(/\/help/, (msg) => {
  bot.sendMessage(msg.chat.id, '/subscribe — подписаться на напоминания\n/unsubscribe — отписаться\n/status — статус бота')
})

bot.onText(/\/subscribe/, (msg) => {
  subscribers.add(msg.chat.id)
  bot.sendMessage(msg.chat.id, 'Вы подписаны на напоминания о событиях календаря.')
})

bot.onText(/\/unsubscribe/, (msg) => {
  subscribers.delete(msg.chat.id)
  bot.sendMessage(msg.chat.id, 'Вы отписаны от напоминаний.')
})

bot.onText(/\/status/, (msg) => {
  bot.sendMessage(msg.chat.id, `Подписчиков: ${subscribers.size}`)
})

// ------------------- Инициализация -------------------
;(async () => {
  setInterval(sendEventReminders, 60 * 1000) // проверка каждую минуту
  console.log('Бот запущен. Напоминания о событиях календаря каждые 1 минуту.')
})()
