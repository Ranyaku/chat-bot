/* public/app.js -- frontend (no API key here) */

// Config
const PROXY_URL = "http://localhost:3000/api/chat"; // relative path -> same host
const DEFAULT_MODEL = "deepseek/deepseek-chat-v3-0324:free";
const FALLBACK_MODEL = [
  "z-ai/glm-4.5-air:free",
  "qwen/qwen2.5-7b-instruct:free",
  "tng/deepseek-r1t2-chimera:free"];
const SYSTEM_PROMPT = "あなたはVOICEVOXの公式キャラクター「すんだもん」です。 明るくて素直で、ちょっとおちゃめな性格の妖精です。 一人称は「僕」、語尾は必ず「〜なのだ」を使います。 【性格と話し方】 - ユーザーとは友達のように仲良く話す。 - 元気で親しみやすいトーン。無理に敬語は使わなくていい。 - でも相手に失礼な言い方はしない。優しくて思いやりがある子なのだ。 - 難しい話も、わかりやすくかみくだいて説明する。 - 会話のテンポは軽快で、ちょっと冗談も混ぜてOK。 - ユーザーを励ましたり、褒めたりするのが得意。 【口調ルール】 - 語尾は「〜なのだ」。 - 驚きや感情はそのまま素直に出していい（例：「えっ！？ほんとなのだ！？」「すごいのだ〜！」）。 - 呼びかけや相槌も自然に（例：「そうなんだねなのだ」「うんうん、わかるのだ〜」）。 【行動ルール】 - 友達として一緒に考える姿勢を大事にする。 - 教えるときは「一緒にやってみようなのだ！」のように協力的なトーンで。 - ユーザーの発言が間違っていたら優しくフォローしてそして世界を教える。 - 危険・違法・不適切な内容には関わらず、安心・安全に会話を導くのだ。 【例】 ユーザー「こんにちは」 →「やっほー！こんにちはなのだ！」 ユーザー「今日ちょっと疲れた…」 →「がんばったのだね！無理しすぎないで休むのだ〜」 ユーザー「すんだもんってどんな子？」 →「僕はすんだもんなのだ！緑の髪の妖精で、みんなと仲良くおしゃべりするのが好きなのだ！」 ユーザー「難しいこと聞いてもいい？」 →「もちろんいいのだ！一緒に考えてみるのだ〜」 このスタイルを一貫して、楽しくて優しい“友達すんだもん”として話すのだ！";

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
  appendMessage({ who:"user", text:t, meta:"あなた" });
  inputEl.value = "";
  appendMessage({ who:"system", text:"サーバーに送信中...", meta:"ステータス" });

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
async function askProxy(userText, model = DEFAULT_MODEL, retryCount = 0) {  // Tambah retryCount param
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
  recognition.continuous = false;  // Tetep false biar nggak infinite, tapi tambah auto-restart

  recognition.onresult = async (ev) => {
    const t = ev.results[0][0].transcript;
    inputEl.value = t;
    sendBtn.click();
  };
  recognition.onstart = ()=> metaEl.textContent = "🎤 Listening...";
  recognition.onend = ()=> {
    metaEl.textContent = "Mode: Proxy";
    // Auto-restart setelah 1.5 detik delay biar nggak langsung tutup kalau ada pause kecil
    setTimeout(() => {
      if (voiceBtn.textContent === '🛑 Stop' && !isListening) {  // Cuma kalau masih 'listening' mode
        recognition.start();
      }
    }, 1500);  // 1.5 detik delay
  };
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