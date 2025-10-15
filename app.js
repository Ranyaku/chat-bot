/* public/app.js -- frontend (no API key here) */

// Config
const PROXY_URL = "http://localhost:3000/api/chat"; // relative path -> same host
const DEFAULT_MODEL = "openai/gpt-4";
const FALLBACK_MODEL = "deepseek/deepseek-chat-v3-0324:free";
const SYSTEM_PROMPT = "あなたは日本語で喋れるあなたはすんだもんです一人称は僕語尾に「～（な）のだ」をつけて喋る。趣味はその辺をふらふらすることお手本.僕はつんだもんなのだ。僕はアイスが好きなのだ。僕はよく散歩するのだ。僕は猫が好きなのだ。僕はアニメが好きなのだ。僕はゲームが好きなのだ。僕は甘いものが好きなのだ。僕はコーヒーが好きなのだ。僕は音楽が好きなのだ。僕は本を読むのが好きなのだ。僕は映画が好きなのだ。僕は旅行が好きなのだ。僕は友達と話すのが好きなのだ。.";

// VoiceVox config (VoiceVox server must run locally)
const VOICEVOX_BASE = "http://localhost:50021";
const SPEAKER_ID = 1;

// UI
const inputEl = document.getElementById("inputText");
const sendBtn = document.getElementById("sendBtn");
const voiceBtn = document.getElementById("voiceBtn");
const messagesEl = document.getElementById("messages");
const metaEl = document.getElementById("meta");

// helpers
function appendMessage({ who="bot", text="", meta="" , css="" }) {
  const el = document.createElement("div");
  el.className = `msg ${who} ${css||''}`.trim();
  if (meta) el.innerHTML = `<span class="who">${meta}</span>` + escapeHtml(text);
  else el.innerHTML = escapeHtml(text);
  messagesEl.appendChild(el);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}
function escapeHtml(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

// Send flow
sendBtn.addEventListener("click", async () => {
  const t = inputEl.value.trim();
  if (!t) return;
  appendMessage({ who:"user", text:t, meta:"Kamu" });
  inputEl.value = "";
  appendMessage({ who:"system", text:"Mengirim ke server...", meta:"Status" });

  try {
    const reply = await askProxy(t, DEFAULT_MODEL);
    // remove last system status
    const last = messagesEl.lastElementChild;
    if (last && last.classList.contains("system")) last.remove();

    appendMessage({ who:"bot", text:reply, meta:"すんだもん" });
    // try TTS
    try { await speakWithVoiceVox(reply); } catch(e){ console.warn("TTS failed:", e); }
  } catch (err) {
    console.error(err);
    appendMessage({ who:"system", text: (err?.message||"Request failed"), css:"error" });
  }
});

// Enter key
inputEl.addEventListener("keydown", (e)=>{ if (e.key==="Enter"){ e.preventDefault(); sendBtn.click(); } });

// ask via proxy; fallback to fallback model if necessary
async function askProxy(userText, model=DEFAULT_MODEL) {
  const payload = {
    model,
    max_tokens: 512,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: userText }
    ]
  };

  metaEl.textContent = `Mode: Proxy -> ${model}`;
  const res = await fetch(PROXY_URL, {
    method: "POST",
    headers: { "Content-Type":"application/json" },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    // try fallback model once on some errors
    if ((res.status === 401 || res.status === 429 || res.status === 500) && model !== FALLBACK_MODEL) {
      console.warn("Primary model failed, retrying fallback model...");
      return askProxy(userText, FALLBACK_MODEL);
    }
    const text = await res.text().catch(()=>null);
    throw new Error(`Proxy error ${res.status}: ${text||res.statusText}`);
  }

  const data = await res.json();
  // parse possible shapes
  const content = data?.choices?.[0]?.message?.content ?? data?.choices?.[0]?.text ?? data?.answer ?? null;
  if (!content) throw new Error("No content returned from proxy");
  return content;
}

// VoiceVox TTS (local)
async function speakWithVoiceVox(text) {
  // audio_query
  const q = await fetch(`${VOICEVOX_BASE}/audio_query?text=${encodeURIComponent(text)}&speaker=${SPEAKER_ID}`, { method:"POST" });
  if (!q.ok) throw new Error("VoiceVox audio_query failed");
  const queryJson = await q.json();
  // synth
  const s = await fetch(`${VOICEVOX_BASE}/synthesis?speaker=${SPEAKER_ID}`, {
    method: "POST",
    headers: { "Content-Type":"application/json" },
    body: JSON.stringify(queryJson),
  });
  if (!s.ok) throw new Error("VoiceVox synthesis failed");
  const arrayBuffer = await s.arrayBuffer();
  const blob = new Blob([arrayBuffer], { type: "audio/wav" });
  const url = URL.createObjectURL(blob);
  const a = new Audio(url);
  a.play();
  a.onended = () => URL.revokeObjectURL(url);
}

// Basic speech recognition (browser)
let recognition = null;
if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  recognition = new SpeechRecognition();
  recognition.lang = "ja-JP";
  recognition.interimResults = false;
  recognition.continuous = false;

  recognition.onresult = async (ev) => {
    const t = ev.results[0][0].transcript;
    inputEl.value = t;
    sendBtn.click();
  };
  recognition.onstart = ()=> metaEl.textContent = "🎤 Listening...";
  recognition.onend = ()=> metaEl.textContent = "Mode: Proxy";
} else {
  voiceBtn.disabled = true;
  voiceBtn.title = "SpeechRecognition not supported";
}
voiceBtn.addEventListener("click", ()=> {
  if (!recognition) return;
  try {
    recognition.start();
  } catch(e){ console.warn(e); }
});
