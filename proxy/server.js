const express = require('express')
const axios = require('axios')
const cors = require('cors')
const qs = require('qs')
const fs = require('fs').promises
const path = require('path')

const app = express()
const PORT = 4000

app.use(cors({ origin: '*' }))
app.use(express.json())
app.use(express.urlencoded({ extended: true }))
app.use(express.text({ type: ['text/plain', 'text/*'] }))

const API_KEY = 'c58544bba9e867e1adea5743c418c5fa'
const CARDS_FILE = path.join(__dirname, 'doctor-cards.json')

// ======== Работа с файлом карточек (чтение/запись) ========
async function loadCards() {
  try {
    const data = await fs.readFile(CARDS_FILE, 'utf8')
    return JSON.parse(data)
  } catch (err) {
    return []
  }
}

async function saveCards(cards) {
  await fs.writeFile(CARDS_FILE, JSON.stringify(cards, null, 2), 'utf8')
}

// ======== CRUD операции с карточками врачей ========

// Получение всех карточек
app.get('/api/cards', async (req, res) => {
  try {
    const cards = await loadCards()
    res.json({ success: true, data: cards })
  } catch (err) {
    console.error('Ошибка чтения файла карточек:', err.message)
    res.status(500).json({ success: false, error: 'Ошибка при чтении карточек' })
  }
})

// Получение карточек по профессии
app.get('/api/cards/by-profession/:professionId', async (req, res) => {
  try {
    const cards = await loadCards()
    const filtered = cards.filter(c => 
      c.professions && c.professions.includes(parseInt(req.params.professionId))
    )
    res.json({ success: true, data: filtered })
  } catch (err) {
    console.error('Ошибка при получении карточек по профессии:', err.message)
    res.status(500).json({ success: false, error: 'Ошибка при получении карточек по профессии' })
  }
})

// Создание карточек
app.post('/api/cards', async (req, res) => {
  try {
    const normalizeArray = value => {
      if (Array.isArray(value)) return value
      if (typeof value === 'string') {
        return value
          .split(',')
          .map(v => v.trim())
          .filter(Boolean)
      }
      return []
    }

    let body = req.body
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body)
      } catch {
        body = {}
      }
    }

    const incoming = Array.isArray(body?.cards)
      ? body.cards
      : Array.isArray(body)
        ? body
        : body?.cards
          ? [body.cards]
          : [body]

    if (!incoming.length) {
      return res.status(400).json({ success: false, error: 'cards не должен быть пустым' })
    }

    const now = Date.now()
    const storedCards = await loadCards()
    const prepared = []

    incoming.forEach((raw, idx) => {
      const userId = raw?.userId || raw?.user_id || raw?.id
      const name = raw?.name || raw?.fullName || raw?.title

      if (!userId || !name) {
        return
      }

      prepared.push({
        id: (now + idx).toString(),
        userId: userId.toString(),
        name,
        professions: normalizeArray(raw?.professions),
        professionTitles: normalizeArray(raw?.professionTitles || raw?.profession_titles),
        ageRange: raw?.ageRange || raw?.patientAgeRange || '0+',
        experience: raw?.experience || raw?.workPeriod || '',
        internalNumber: raw?.internalNumber || raw?.internal_number || '',
        mobileNumber: raw?.mobileNumber || raw?.mobile_number || raw?.phone || '',
        profileUrl: raw?.profileUrl || raw?.profile_url || '',
        description: raw?.description || raw?.doctorInfo || '',
        notes: raw?.notes || '',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      })
    })

    if (!prepared.length) {
      return res.status(400).json({ success: false, error: 'Для каждой карточки нужны userId и name' })
    }

    storedCards.push(...prepared)
    await saveCards(storedCards)

    const responseData = prepared.length === 1 ? prepared[0] : prepared
    console.log('Сохранены карточки врачей:', prepared.map(c => c.id).join(', '))
    res.json({ success: true, data: responseData })
  } catch (err) {
    console.error('Ошибка создания карточки:', err.message)
    res.status(500).json({ success: false, error: 'Ошибка создания карточки' })
  }
})

// Обновление карточки
app.put('/api/cards/:id', async (req, res) => {
  try {
    const cards = await loadCards()
    const index = cards.findIndex(c => c.id === req.params.id)
    
    if (index === -1) {
      return res.status(404).json({ success: false, error: 'Карточка не найдена' })
    }
    
    cards[index] = {
      ...cards[index],
      ...req.body,
      id: req.params.id,
      professions: Array.isArray(req.body.professions) ? req.body.professions : cards[index].professions,
      professionTitles: Array.isArray(req.body.professionTitles) ? req.body.professionTitles : cards[index].professionTitles,
      updatedAt: new Date().toISOString()
    }
    
    await saveCards(cards)
    console.log('Обновлена карточка:', req.params.id)
    res.json({ success: true, data: cards[index] })
  } catch (err) {
    console.error('Ошибка обновления карточки:', err.message)
    res.status(500).json({ success: false, error: 'Ошибка обновления карточки' })
  }
})

// Удаление карточки
app.delete('/api/cards/:id', async (req, res) => {
  try {
    let cards = await loadCards()
    const initialLength = cards.length
    cards = cards.filter(c => c.id !== req.params.id)
    
    if (cards.length === initialLength) {
      return res.status(404).json({ success: false, error: 'Карточка не найдена' })
    }
    
    await saveCards(cards)
    console.log('Удалена карточка:', req.params.id)
    res.json({ success: true, message: 'Карточка удалена' })
  } catch (err) {
    console.error('Ошибка удаления карточки:', err.message)
    res.status(500).json({ success: false, error: 'Ошибка удаления карточки' })
  }
})

// ======== Получение данных врача из API ========
const fetchDoctorInfo = async (req, res) => {
  try {
    let payload = req.body
    if (typeof payload === 'string') {
      try {
        payload = JSON.parse(payload)
      } catch {
        payload = {}
      }
    }

    const userId =
      payload?.userId ||
      payload?.user_id ||
      payload?.id ||
      req.query?.userId ||
      req.query?.user_id ||
      req.query?.id

    if (!userId) {
      return res.status(400).json({ success: false, error: 'userId обязателен' })
    }

    console.log('Запрос данных врача:', userId)

    const params = {
      api_key: API_KEY,
      user_id: userId,
      role: 'doctor',
      with_services: 1
    }

    const response = await axios.post(
      'https://rnova.medcentralfa.ru:3010/api/public/getUsers',
      qs.stringify(params),
      { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
    )

    const errorCode = Number(response.data?.error)
    const doctorsArray = Array.isArray(response.data?.data)
      ? response.data.data
      : response.data?.data
        ? [response.data.data]
        : []

    if (errorCode === 0 && doctorsArray.length > 0) {
      const doctor = doctorsArray[0]

      const normalizeList = value => {
        if (Array.isArray(value)) return value
        if (typeof value === 'string') {
          return value
            .split(',')
            .map(s => s.trim())
            .filter(Boolean)
        }
        return []
      }

      const doctorInfo = {
        userId: doctor.id?.toString() || userId.toString(),
        name: doctor.name,
        professions: normalizeList(doctor.profession),
        professionTitles: normalizeList(doctor.profession_titles),
        avgTime: doctor.avg_time,
        avgTimeCompany: doctor.avg_time_company,
        avgTimeRepeat: doctor.avg_time_repeat,
        avgTimeRepeatCompany: doctor.avg_time_repeat_company,
        phone: doctor.phone || doctor.contacts?.find(c => c.type === 'mobile')?.value || '',
        email: doctor.email || doctor.contacts?.find(c => c.type === 'email')?.value || '',
        isChildDoctor: doctor.is_child_doctor,
        isAdultDoctor: doctor.is_adult_doctor,
        patientAgeFrom: doctor.patient_age_from,
        patientAgeTo: doctor.patient_age_to,
        workPeriod: doctor.work_period,
        workDegree: doctor.work_degree,
        workRank: doctor.work_rank,
        doctorInfo: doctor.doctor_info,
        externalLink: doctor.external_link,
        education: doctor.education,
        services: doctor.services || []
      }

      console.log('Отправляем данные врача:', doctorInfo.name)
      res.json({ success: true, data: doctorInfo })
    } else {
      console.warn('Врач не найден или API вернул ошибку', response.data)
      res.status(404).json({ success: false, error: 'Врач не найден', details: response.data })
    }
  } catch (err) {
    const details = err.response?.data || err.message
    console.error('Ошибка при запросе врача:', details)
    res.status(500).json({ success: false, error: 'Ошибка при запросе врача', details })
  }
}

app.all('/api/doctor-info', fetchDoctorInfo)

// ======== Расписание ========
app.post('/api/schedule', async (req, res) => {
  try {
    const { user_ids, time_start, time_end } = req.body
    
    if (!user_ids || !Array.isArray(user_ids)) {
      return res.status(400).json({ error: 1, data: { code: 'INVALID_PARAMS', desc: 'user_ids должен быть массивом user_id' } })
    }

    const now = new Date()
    const start = time_start || now.toLocaleDateString('ru-RU') + ' 00:00'
    const end = time_end || now.toLocaleDateString('ru-RU') + ' 23:59'

    const params = {
      api_key: API_KEY,
      user_id: user_ids.join(','),
      time_start: start,
      time_end: end,
      step: 30,
      show_busy: true,
      show_past: false,
      all_clinics: true
    }

    console.log('Запрос расписания для врачей:', user_ids.join(','))

    const response = await axios.post(
      'https://rnova.medcentralfa.ru:3010/api/public/getSchedule',
      qs.stringify(params),
      { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
    )

    res.json(response.data)
  } catch (err) {
    console.error('Ошибка /api/schedule:', err.message)
    res.status(500).json({ error: 1, data: { code: 'SERVER_ERROR', desc: 'Ошибка при запросе расписания' } })
  }
})

// ======== Список врачей ========
app.post('/api/doctors', async (req, res) => {
  try {
    const { clinic_id, profession_id, show_all } = req.body

    const params = {
      api_key: API_KEY,
      role: 'doctor',
      with_services: 1,
      show_all: show_all || false
    }

    if (clinic_id) params.clinic_id = clinic_id
    if (profession_id) params.profession_id = profession_id

    const response = await axios.post(
      'https://rnova.medcentralfa.ru:3010/api/public/getUsers',
      qs.stringify(params),
      { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
    )

    res.json(response.data)
  } catch (err) {
    console.error('Ошибка /api/doctors:', err.message)
    res.status(500).json({ error: 1, data: { code: 'SERVER_ERROR', desc: 'Ошибка при запросе врачей' } })
  }
})

// ======== Список специальностей ========
app.post('/api/professions', async (req, res) => {
  try {
    const params = {
      api_key: API_KEY,
      without_doctors: false
    }

    const response = await axios.post(
      'https://rnova.medcentralfa.ru:3010/api/public/getProfessions',
      qs.stringify(params),
      { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
    )

    res.json(response.data)
  } catch (err) {
    console.error('Ошибка /api/professions:', err.message)
    res.status(500).json({ error: 1, data: { code: 'SERVER_ERROR', desc: 'Ошибка при запросе специальностей' } })
  }
})

// ======== Список услуг ========
app.post('/api/services', async (req, res) => {
  try {
    const { service_ids, user_id } = req.body
    const params = { api_key: API_KEY }

    if (service_ids && Array.isArray(service_ids) && service_ids.length > 0) {
      params.service_id = service_ids.join(',')
    }
    if (user_id) {
      params.user_id = user_id
    }

    const response = await axios.post(
      'https://rnova.medcentralfa.ru:3010/api/public/getServices',
      qs.stringify(params),
      { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
    )

    res.json(response.data)
  } catch (err) {
    console.error('Ошибка /api/services:', err.message)
    res.status(500).json({ error: 1, data: { code: 'SERVER_ERROR', desc: 'Ошибка при запросе услуг' } })
  }
})

app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() })
})

// Обработка 404
app.use((req, res) => {
  console.log('404 - маршрут не найден:', req.method, req.path)
  res.status(404).json({ 
    success: false, 
    error: 'Маршрут не найден',
    path: req.path,
    method: req.method
  })
})

app.listen(PORT, '0.0.0.0', () => {
  console.log(`OK: Proxy server запущен на http://0.0.0.0:${PORT}`)
  console.log('Доступные эндпоинты:')
  console.log('   GET  /api/cards')
  console.log('   GET  /api/cards/by-profession/:id')
  console.log('   POST /api/cards')
  console.log('   PUT  /api/cards/:id')
  console.log('   DELETE /api/cards/:id')
  console.log('   POST /api/doctor-info')
  console.log('   POST /api/schedule')
  console.log('   POST /api/doctors')
  console.log('   POST /api/professions')
  console.log('   POST /api/services')
  console.log('   GET  /health')
})
