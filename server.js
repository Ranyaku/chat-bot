// server.js
require('dotenv').config();
const express = require('express');
const axios = require('axios');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

const PORT = process.env.PORT || 3000;
const OPENROUTER_KEY = process.env.OPENROUTER_KEY;
if (!OPENROUTER_KEY) {
  console.error("Set OPENROUTER_KEY in .env (sk-or-...)");
  process.exit(1);
}

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

app.post('/api/chat', async (req, res) => {
  try {
    const { model, messages, max_tokens } = req.body;
    if (!messages) return res.status(400).json({ error: "missing messages" });

    const payload = {
      model: model || "deepseek/deepseek-chat-v3-0324:free",
      messages,
      max_tokens: max_tokens || 512
    };

    const r = await axios.post(OPENROUTER_URL, payload, {
      headers: {
        Authorization: `Bearer ${OPENROUTER_KEY}`,
        'Content-Type': 'application/json'
      },
      timeout: 60000
    });

    // forward response body as-is
    res.status(r.status).json(r.data);
  } catch (err) {
    console.error("Proxy error:", err.response?.status, err.response?.data || err.message);
    const status = err.response?.status || 500;
    const data = err.response?.data || { error: err.message };
    res.status(status).json(data);
  }
});

app.use(express.static('public')); // serve static spa
app.listen(PORT, ()=> console.log(`Proxy running at http://localhost:${PORT}`));
