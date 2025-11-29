import OpenAI from 'openai'

const openai = new OpenAI({
  apiKey: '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'
})

const response = openai.responses.create({
  model: 'gpt-5-nano',
  input: 'write a haiku about ai',
  store: true
})

response.then((result) => console.log(result.output_text))
