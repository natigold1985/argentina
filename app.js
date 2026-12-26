"use strict";
const VERSION = "3";
const $ = id => document.getElementById(id);
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem("arg_" + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem("arg_" + k, JSON.stringify(v)); } catch {} },
};
const S = Object.assign({ yo: "", ella: "", auto: true, loop: false, rate: 0.9 }, store.get("settings", {}));
let turns = store.get("turns", []);
let favs = new Set(store.get("favs", []));
const cache = store.get("cache", {});

function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k in n && k !== "lang" ? (n[k] = v) : n.setAttribute(k, v);
  n.append(...kids);
  return n;
}
function status(msg, err) {
  $("status").hidden = !msg;
  $("status").textContent = msg || "";
  $("status").classList.toggle("err", !!err);
}

/* ---------- Argentine wording: voseo and local words on top of neutral Spanish ---------- */
const AR = {
  "tú eres": "vos sos", eres: "sos", tú: "vos", contigo: "con vos", "para ti": "para vos", "a ti": "a vos", "de ti": "de vos",
  tienes: "tenés", quieres: "querés", puedes: "podés", sabes: "sabés", haces: "hacés", vienes: "venís", dices: "decís",
  vives: "vivís", hablas: "hablás", piensas: "pensás", necesitas: "necesitás", comes: "comés", bebes: "tomás", entiendes: "entendés",
  prefieres: "preferís", conoces: "conocés", trabajas: "trabajás", "te llamas": "te llamás", "te sientes": "te sentís", dime: "decime",
  aquí: "acá", allí: "allá", autobús: "colectivo", coche: "auto", móvil: "celular", ordenador: "computadora", zumo: "jugo",
  patata: "papa", patatas: "papas", aguacate: "palta", fresa: "frutilla", fresas: "frutillas", piña: "ananá", camarero: "mozo",
  gafas: "anteojos", gasolina: "nafta", nevera: "heladera", piscina: "pileta", dinero: "plata",
  // "coger" is vulgar in Argentina
  coger: "agarrar", cojo: "agarro", coges: "agarrás", coge: "agarra", cogemos: "agarramos", cogen: "agarran", cogí: "agarré", cogido: "agarrado", cogiendo: "agarrando",
};
const arRe = new RegExp("(?<!\\p{L})(" + Object.keys(AR).sort((a, b) => b.length - a.length).join("|") + ")(?!\\p{L})", "giu");
const toArgentine = t => t.replace(arRe, m => {
  const r = AR[m.toLowerCase()];
  return m[0] !== m[0].toLowerCase() ? r[0].toUpperCase() + r.slice(1) : r;
});

/* ---------- Free translation: Google first, MyMemory when Google refuses ---------- */
async function getJson(url) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 7000);
  try {
    const r = await fetch(url, { signal: c.signal, referrerPolicy: "no-referrer", credentials: "omit" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}
async function viaGoogle(text, from, to) {
  const d = await getJson("https://translate.googleapis.com/translate_a/single?client=gtx&dt=t&sl=" + from + "&tl=" + to + "&q=" + encodeURIComponent(text));
  const out = (d[0] || []).map(x => x[0] || "").join("").trim();
  if (!out) throw new Error("empty");
  return out;
}
// MyMemory takes up to 500 bytes per request
function split(text) {
  const size = s => new TextEncoder().encode(s).length, parts = [];
  let cur = "";
  for (const w of text.split(/\s+/)) {
    if (cur && size(cur + " " + w) > 450) { parts.push(cur); cur = w; } else cur = cur ? cur + " " + w : w;
  }
  return cur ? [...parts, cur] : parts;
}
async function viaMyMemory(text, from, to) {
  const code = l => (l === "es" ? "es-AR" : "he-IL"), out = [];
  for (const part of split(text)) {
    const d = await getJson("https://api.mymemory.translated.net/get?langpair=" + code(from) + "|" + code(to) + "&q=" + encodeURIComponent(part));
    if (+d.responseStatus !== 200 || d.quotaFinished) throw new Error("quota");
    // Machine translation is safer than crowd-sourced near matches
    const mt = (d.matches || []).find(m => m["created-by"] === "MT!");
    const t = (mt ? mt.translation : d.responseData.translatedText || "").trim();
    if (!t || /MYMEMORY WARNING/i.test(t)) throw new Error("quota");
    out.push(t);
  }
  return out.join(" ");
}
const norm = s => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f\u0591-\u05c7]/g, "").replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
let googleOffUntil = 0;
async function translate(text, from) {
  const to = from === "he" ? "es" : "he", key = from + ":" + norm(text);
  if (cache[key]) return cache[key];
  // An exact phrasebook hit is hand-checked and works offline
  const hit = PHRASES.find(p => !p.priv && !/\[/.test(p.es) && norm(from === "he" ? p.he.replace(/\(.*?\)/g, "") : p.es) === norm(text));
  if (hit) return from === "he" ? hit.es : hit.he;
  let out;
  if (Date.now() > googleOffUntil) {
    try { out = await viaGoogle(text, from === "he" ? "iw" : "es", to === "he" ? "iw" : "es"); }
    catch { googleOffUntil = Date.now() + 10 * 60e3; }
  }
  if (!out) out = await viaMyMemory(text, from, to);
  if (to === "es") out = toArgentine(out);
  cache[key] = out;
  const keys = Object.keys(cache);
  if (keys.length > 300) delete cache[keys[0]];
  store.set("cache", cache);
  return out;
}
const googleLink = (text, from) => "https://translate.google.com/?sl=" + (from === "he" ? "iw" : "es") + "&tl=" + (from === "he" ? "es" : "iw") + "&op=translate&text=" + encodeURIComponent(text);

/* ---------- Voice out ---------- */
const synth = window.speechSynthesis;
let voices = [];
function loadVoices() {
  voices = synth ? synth.getVoices() : [];
  const v = pickVoice("es");
  $("voiceInfo").textContent = !v ? "לא נמצא עדיין קול ספרדי בטלפון. אפשר להוריד בהגדרות Android, תחת המרת טקסט לדיבור: Español (Argentina) או Español (Estados Unidos)."
    : /AR/i.test(v.lang) ? "הקול בטלפון: ספרדית ארגנטינאית." : "הקול בטלפון: ספרדית (" + v.lang + "). המשפטים המוכנים מוקלטים בקול ארגנטינאי.";
}
function pickVoice(l) {
  const c = s => s.lang.replace("_", "-").toLowerCase();
  const order = l === "es" ? ["es-ar", "es-uy", "es-419", "es-us", "es-mx", "es"] : ["he", "iw"];
  for (const o of order) { const v = voices.find(x => c(x).startsWith(o)); if (v) return v; }
  return null;
}
let player = null, stopWait = null;
function hush() {
  if (player) { player.pause(); player = null; }
  if (synth) synth.cancel();
  if (stopWait) { stopWait(); stopWait = null; }
}
function speak(text, l, rate = S.rate) {
  hush();
  if (!synth) return Promise.resolve();
  return new Promise(res => {
    const u = new SpeechSynthesisUtterance(text.replace(/\s*\/\s*/g, ". "));
    const v = pickVoice(l);
    if (v) u.voice = v;
    u.lang = v ? v.lang.replace("_", "-") : l === "es" ? "es-AR" : "he-IL";
    u.rate = rate;
    // Some phones never fire "end"
    const guard = setTimeout(res, 3000 + text.length * 130);
    stopWait = u.onend = u.onerror = () => { clearTimeout(guard); res(); };
    synth.speak(u);
  });
}
const named = (t, l) => t.replaceAll("[yo]", S.yo || "___").replaceAll("[ella]", S.ella || "___");
const needsName = p => (p.es.includes("[yo]") && S.yo) || (p.es.includes("[ella]") && S.ella);
async function playPhrase(p, slow) {
  // The recording has no names in it, so the phone voice reads those once a name is set
  if (needsName(p)) return speak(named(p.es), "es", slow ? 0.6 : S.rate);
  hush();
  try {
    const r = await fetch("audio/" + p.id + ".mp3");
    if (!r.ok) throw 0;
    const url = URL.createObjectURL(await r.blob());
    const a = (player = new Audio(url));
    a.playbackRate = slow ? 0.7 : 1;
    a.onended = () => URL.revokeObjectURL(url);
    await a.play();
  } catch (e) {
    if (e && e.name === "AbortError") return;
    speak(named(p.es).replaceAll("___", ""), "es", slow ? 0.6 : S.rate);
  }
}

/* ---------- Voice in ---------- */
let SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const UA = navigator.userAgent, isAndroid = /Android/i.test(UA);
const sleep = ms => new Promise(r => setTimeout(r, ms));
// Android recognizers differ in which code they accept
const LANGS = { he: ["he-IL", "iw-IL"], es: ["es-AR", "es-US", "es-ES"] };
const langAt = store.get("langAt", { he: 0, es: 0 });
let rec = null, session = 0, asking = false, lastErr = store.get("lastErr", "");
const micOf = l => (l === "he" ? $("micHe") : $("micEs"));

function badBrowser() {
  if (/; wv\)|FBAN|FBAV|Instagram|WhatsApp/i.test(UA)) return "האפליקציה נפתחה בתוך אפליקציה אחרת, ושם אין זיהוי דיבור.";
  if (/SamsungBrowser/i.test(UA)) return "זה הדפדפן של Samsung, ושם זיהוי הדיבור לא אמין.";
  if (/Firefox|FxiOS/i.test(UA)) return "Firefox לא תומך בזיהוי דיבור.";
  return "";
}
const WHY = {
  "no-api": () => badBrowser() || "לדפדפן הזה אין זיהוי דיבור. צריך Chrome.",
  "site-denied": () => "המיקרופון חסום לאתר הזה. ב-Chrome: סמל ההגדרות שליד הכתובת, הרשאות, מיקרופון, אישור. באפליקציה המותקנת: לחיצה ארוכה על הסמל, פרטי האפליקציה, הרשאות, מיקרופון.",
  dismissed: () => "חלון ההרשאה נסגר בלי אישור. נוגעים שוב ובוחרים לאשר מיקרופון.",
  "system-denied": () => "Android חוסם את המיקרופון ל-Chrome. הגדרות הטלפון, אפליקציות, Chrome, הרשאות, מיקרופון, אישור. לבדוק גם שהמיקרופון לא כבוי בתפריט המהיר.",
  "not-allowed": () => badBrowser() || "האתר קיבל הרשאה, אבל זיהוי הדיבור של Google חסום. הגדרות הטלפון, אפליקציות, Google, הרשאות, מיקרופון, אישור. לעשות אותו דבר גם ב-Chrome.",
  "service-not-allowed": () => badBrowser() || "שירות הדיבור של Google כבוי או חסום. לוודא שאפליקציית Google מותקנת, מופעלת ומעודכנת, ושיש לה הרשאת מיקרופון.",
  "no-mic": () => "לא נמצא מיקרופון. אם מחוברות אוזניות, לנתק אותן ולנסות שוב.",
  busy: () => "אפליקציה אחרת משתמשת במיקרופון, למשל שיחה או הקלטה. לסגור אותה ולנסות שוב.",
  "audio-capture": () => "Chrome לא הצליח לקבל קול. לסגור אפליקציות שמשתמשות במיקרופון, לנתק אוזניות Bluetooth ולנסות שוב.",
  network: () => badBrowser() || "אין חיבור לשירות זיהוי הדיבור. לבדוק אינטרנט, או לכבות VPN אם פועל.",
  "language-not-supported": () => "זיהוי הדיבור בטלפון לא תומך בשפה הזאת. באפליקציית Google: הגדרות, קול, שפות, ולהוסיף אותה.",
  "no-start": () => badBrowser() || "זיהוי הדיבור לא נפתח. לעדכן את Chrome ואת אפליקציית Google בחנות, ולהפעיל מחדש.",
  aborted: () => "זיהוי הדיבור נקטע. לנסות שוב, ולוודא שאין עוזר קולי פתוח.",
  "no-speech": () => "המיקרופון נפתח, אבל לא זוהה דיבור. לדבר קרוב לטלפון, מיד אחרי הצליל.",
  insecure: () => "המיקרופון עובד רק בכתובת שמתחילה ב-https.",
};
const why = c => (WHY[c] || (() => "זיהוי הדיבור נכשל."))();
function note(code) { lastErr = code; store.set("lastErr", code); }

/* Microphone permission: asked for directly, so Android shows its own dialog */
async function permState() {
  try { return (await navigator.permissions.query({ name: "microphone" })).state; } catch { return "unknown"; }
}
async function openMic() {
  if (!window.isSecureContext) throw "insecure";
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw "no-api";
  asking = true;
  try { return await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch (e) {
    if (e.name === "NotFoundError") throw "no-mic";
    if (e.name === "NotReadableError" || e.name === "AbortError") throw "busy";
    if (/system/i.test(e.message)) throw "system-denied";
    throw /dismiss/i.test(e.message) ? "dismissed" : "site-denied";
  } finally { asking = false; }
}
const closeMic = s => s.getTracks().forEach(t => t.stop());

function stopMic() {
  session++;
  if (rec) { const r = rec; rec = null; try { r.abort(); } catch {} r.finish(); }
  $("micHe").classList.remove("on"); $("micEs").classList.remove("on");
  $("live").hidden = true;
}
function live(label, text = "") { $("live").hidden = false; $("liveLabel").textContent = label; $("liveText").textContent = text; }

async function micTap(l) {
  if (micOf(l).classList.contains("on")) {
    // Second tap: finish the sentence and translate what was heard
    if (!rec) return stopMic();
    const r = rec;
    r.out.userStop = true;
    try { r.stop(); } catch {}
    setTimeout(r.finish, 2500);
    return;
  }
  stopRecording(); stopMic(); hush(); status("");
  const my = session;
  micOf(l).classList.add("on");
  live("פותח מיקרופון");
  $("liveText").lang = l;
  $("talk").scrollTop = 0;
  const fail = code => { if (my !== session) return; stopMic(); note(code); trouble(code, l); };
  if (!window.isSecureContext) return fail("insecure");
  if (!SR) return fail("no-api");
  if ((await permState()) !== "granted") {
    try { closeMic(await openMic()); } catch (code) { if (code !== "no-api") return fail(code); }
    await sleep(350); // Android needs a moment to free the microphone
  }
  if (my === session) listen(l, my, fail);
}
/* One recognition attempt. Always resolves, also when the phone never answers. */
function recognize(code, l) {
  return new Promise(res => {
    const r = new SR(), out = (r.out = { text: "", error: "", userStop: false }), t0 = Date.now();
    let done = false, timer;
    r.finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (rec === r) rec = null;
      out.ms = Date.now() - t0;
      res(out);
    };
    const giveUp = (ms, err) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (err) out.error = err;
        try { err ? r.abort() : r.stop(); } catch {}
        setTimeout(r.finish, err ? 0 : 2000);
      }, ms);
    };
    rec = r;
    r.lang = code;
    r.interimResults = true;
    r.continuous = false;
    r.maxAlternatives = 1;
    r.onstart = () => { live(l === "he" ? "מקשיב לך בעברית. נגיעה נוספת מסיימת." : "מקשיב לספרדית. נגיעה נוספת מסיימת."); giveUp(12000); };
    r.onresult = e => {
      // One utterance per attempt; Android repeats it and may end with an empty result
      const t = e.results[e.results.length - 1][0].transcript.trim();
      if (t) { out.text = t; $("liveText").textContent = t; }
      giveUp(e.results[e.results.length - 1].isFinal ? 1500 : 5000);
    };
    r.onerror = e => { out.error = out.error || e.error || "aborted"; giveUp(1500); };
    r.onend = r.finish;
    giveUp(6000, "no-start");
    try { r.start(); } catch { out.error = "no-start"; r.finish(); }
  });
}
async function listen(l, my, fail) {
  const codes = LANGS[l];
  let i = langAt[l] % codes.length, tries = 0, skipped = 0, silent = 0;
  for (;;) {
    const o = await recognize(codes[i], l);
    if (my !== session) return;
    if (o.text) {
      note(""); tries = silent = 0;
      if (langAt[l] !== i) { langAt[l] = i; store.set("langAt", langAt); }
      live("מתרגם", o.text);
      const ok = await run(o.text, l, () => my === session);
      if (my !== session) return;
      if (ok && S.loop && !o.userStop) { live("ממשיך להקשיב"); await sleep(350); if (my !== session) return; continue; }
      return stopMic();
    }
    if (o.userStop) return stopMic();
    const err = o.error || "no-speech";
    if (err === "language-not-supported" && ++skipped < codes.length) { i = (i + 1) % codes.length; await sleep(300); }
    else if ((["aborted", "network", "audio-capture", "no-start"].includes(err) || (err === "no-speech" && o.ms < 1500)) && tries++ < 1) { live("מנסה שוב"); await sleep(600); }
    else if (err === "no-speech" && S.loop && ++silent < 4) await sleep(300);
    else return fail(err);
    if (my !== session) return;
  }
}

/* ---------- When speech recognition fails: say why, then record, dictate or paste ---------- */
const btn = (textContent, onclick) => el("button", { textContent, onclick });
function trouble(code, l) {
  const box = $("status");
  status(why(code), true);
  const acts = el("div", { className: "acts" }, btn("לנסות שוב", () => micTap(l)), btn("להקליט", () => startRecording(l)), btn("להכתיב במקלדת", () => dictate(l)), btn("להדביק טקסט", paste));
  if (isAndroid && (badBrowser() || !SR)) acts.prepend(el("a", { textContent: "לפתוח ב-Chrome", href: "intent://" + location.host + location.pathname + "#Intent;scheme=https;package=com.android.chrome;end" }));
  box.append(acts, el("div", { className: "code", textContent: "קוד: " + code }));
  $("talk").scrollTop = 0;
}
function dictate(l) {
  status(l === "he" ? "נוגעים במיקרופון שבמקלדת, מדברים, ואז נוגעים ב״תרגום״." : "מעבירים את המקלדת לספרדית (Español), נוגעים במיקרופון שלה, ואז ב״תרגום״.");
  $("txt").lang = l;
  $("txt").focus();
}
async function paste() {
  try { $("txt").value = (await navigator.clipboard.readText()).trim().slice(0, 600); status("אפשר לתקן את הטקסט ואז לגעת ב״תרגום״."); }
  catch { status("הדפדפן לא מאפשר הדבקה בכפתור. לחיצה ארוכה בשורת הטקסט, ואז הדבקה."); }
  $("txt").focus();
}
let recorder = null, clipUrl = "";
function stopRecording() { if (recorder && recorder.state !== "inactive") recorder.stop(); recorder = null; }
async function startRecording(l) {
  stopMic(); hush(); status("פותח מיקרופון");
  if (!window.MediaRecorder) return status("הדפדפן הזה לא תומך בהקלטה. אפשר לכתוב למטה.", true);
  let stream;
  try { stream = await openMic(); } catch (code) { note(code); return trouble(code, l); }
  const type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find(t => MediaRecorder.isTypeSupported(t));
  const r = (recorder = new MediaRecorder(stream, type ? { mimeType: type } : {})), chunks = [];
  r.ondataavailable = e => e.data.size && chunks.push(e.data);
  r.onstop = () => {
    closeMic(stream);
    clearTimeout(limit);
    if (clipUrl) URL.revokeObjectURL(clipUrl);
    clipUrl = URL.createObjectURL(new Blob(chunks, { type: r.mimeType }));
    const a = el("audio", { src: clipUrl, controls: true });
    status("ההקלטה מוכנה ונשמרת רק עד שסוגרים. היא לא מתומללת לבד: מקשיבים, כותבים למטה מה נאמר ומתרגמים.");
    $("status").append(a, el("div", { className: "acts" },
      btn("לאט", () => { a.playbackRate = 0.65; a.currentTime = 0; a.play(); }), btn("להקליט שוב", () => startRecording(l)), btn("לכתוב", () => dictate(l))));
  };
  const limit = setTimeout(stopRecording, 60000);
  r.start();
  status("מקליט, עד דקה.");
  $("status").append(el("div", { className: "acts" }, btn("לעצור הקלטה", stopRecording)));
}

/* ---------- Microphone self-test ---------- */
async function micTest() {
  const box = $("testOut"), lines = [];
  const add = (ok, t) => { lines.push((ok ? "✓ " : "✗ ") + t); box.textContent = lines.join("\n"); };
  stopMic(); hush();
  box.hidden = false; box.textContent = "";
  $("copyTest").hidden = true;
  add(!badBrowser(), badBrowser() || "דפדפן מתאים");
  add(!!SR, SR ? "זיהוי דיבור קיים בדפדפן" : why("no-api"));
  let mic = false;
  try {
    const s = await openMic();
    mic = true;
    add(true, "הרשאת מיקרופון ניתנה");
    lines.push("לומר משהו עכשיו"); box.textContent = lines.join("\n");
    const ctx = new AudioContext(), an = ctx.createAnalyser(), buf = new Uint8Array(an.fftSize);
    await ctx.resume();
    ctx.createMediaStreamSource(s).connect(an);
    let peak = 0;
    for (let i = 0; i < 30; i++) { await sleep(100); an.getByteTimeDomainData(buf); for (const v of buf) peak = Math.max(peak, Math.abs(v - 128)); }
    ctx.close(); closeMic(s);
    lines.pop();
    add(peak > 4, peak > 4 ? "המיקרופון קולט קול" : "המיקרופון פתוח אבל שקט. לבדוק שהוא לא כבוי בתפריט המהיר.");
  } catch (code) { add(false, why(code)); note(String(code)); }
  if (SR && mic) for (const l of ["he", "es"]) {
    await sleep(500);
    lines.push(l === "he" ? "לומר משפט בעברית" : "לומר בספרדית: Hola, buenas tardes"); box.textContent = lines.join("\n");
    const o = await recognize(LANGS[l][langAt[l]], l);
    $("live").hidden = true;
    lines.pop();
    const name = l === "he" ? "זיהוי עברית" : "זיהוי ספרדית";
    if (!o.text) note(o.error || "no-speech");
    add(!!o.text, name + ": " + (o.text || why(o.error || "no-speech") + " [" + (o.error || "no-speech") + "]"));
  }
  lines.push("", "גרסה " + VERSION + " | " + (matchMedia("(display-mode: standalone)").matches ? "מותקנת" : "דפדפן") + " | הרשאה: " + (await permState()) + " | שגיאה אחרונה: " + (lastErr || "אין"), UA);
  box.textContent = lines.join("\n");
  $("copyTest").hidden = false;
}

/* ---------- Conversation ---------- */
async function run(text, from, alive = () => true) {
  status("");
  let out;
  try { out = await translate(text, from); }
  catch {
    if (!alive()) return false;
    showFallback(text, from);
    return false;
  }
  turns.unshift({ from, text, out });
  turns = turns.slice(0, 60);
  store.set("turns", turns);
  drawTurns();
  if (!alive()) return false;
  $("live").hidden = true;
  if (S.auto) await speak(out, from === "he" ? "es" : "he", from === "he" ? S.rate : 1);
  return true;
}
function showFallback(text, from) {
  status("");
  const box = $("status");
  box.hidden = false;
  box.append(navigator.onLine ? "התרגום החינמי לא ענה כרגע. " : "אין אינטרנט. ");
  const words = norm(text).split(" ").filter(w => w.length > 2);
  const near = PHRASES.filter(p => !p.priv).map(p => ({ p, n: words.filter(w => norm(from === "he" ? p.he : p.es).split(" ").includes(w)).length })).filter(x => x.n).sort((a, b) => b.n - a.n).slice(0, 3);
  box.append(el("div", { className: "acts" }, el("a", { href: googleLink(text, from), target: "_blank", rel: "noopener noreferrer", textContent: "לפתוח ב-Google Translate" })));
  if (near.length) box.append("משפטים מוכנים דומים:", ...near.map(x => phraseCard(x.p)));
}
function drawTurns() {
  const box = $("turns");
  box.replaceChildren();
  if (!turns.length) {
    box.append(el("div", { className: "empty" }, el("b", { textContent: "נוגעים, מדברים, שומעים" }), "הכפתור הכחול בשבילך, הצהוב בשביל מי שמדבר ספרדית."));
    return;
  }
  turns.forEach(t => {
    const l = t.from === "he" ? "es" : "he";
    const acts = el("div", { className: "acts" }, el("button", { textContent: "להשמיע", onclick: () => { stopMic(); speak(t.out, l); } }));
    if (l === "es") acts.append(
      el("button", { textContent: "לאט", onclick: () => { stopMic(); speak(t.out, l, 0.6); } }),
      el("button", { textContent: "להראות בגדול", onclick: () => showBig(t.out) }));
    acts.append(el("button", { textContent: "לתקן", onclick: () => { stopMic(); $("txt").value = t.text; $("txt").focus(); } }));
    acts.append(el("a", { href: googleLink(t.text, t.from), target: "_blank", rel: "noopener noreferrer", textContent: "בדיקה ב-Google" }));
    box.append(el("article", { className: "card" }, el("div", { className: "src", lang: t.from, textContent: t.text }), el("div", { className: "out", lang: l, textContent: t.out }), acts));
  });
}
function showBig(t) { $("big").textContent = t; $("big").hidden = false; $("big").focus(); }

/* ---------- Camera: read Spanish text in a photo (menu, label, sign), then translate each line ---------- */
const TESS = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
let ocr;
function getOcr() {
  if (!ocr) ocr = (async () => {
    if (!window.Tesseract) await new Promise((ok, bad) => document.head.append(el("script", { src: TESS, onload: ok, onerror: () => bad(new Error("ocr")) })));
    return Tesseract.createWorker("spa");
  })().catch(e => { ocr = null; throw e; });
  return ocr;
}
async function shrink(file) {
  // Phone photos are huge, and smaller ones read faster with the same accuracy
  const img = await createImageBitmap(file), k = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = el("canvas", { width: Math.round(img.width * k), height: Math.round(img.height * k) });
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  return c;
}
async function photo(file) {
  if (!file) return;
  stopMic(); stopRecording(); hush();
  status("");
  live("📷 קורא את התמונה…");
  let lines;
  try {
    const w = await getOcr();
    const { data } = await w.recognize(await shrink(file));
    lines = data.lines.map(l => l.text.replace(/\s+/g, " ").trim()).filter(t => /\p{L}{2}/u.test(t)).slice(0, 25);
  } catch {
    $("live").hidden = true;
    status("לא הצלחתי לקרוא את התמונה. צלם יותר קרוב, באור טוב, בלי הבזק.", true);
    return;
  }
  $("live").hidden = true;
  if (!lines.length) { status("לא זוהה טקסט בתמונה. נסה לצלם את התפריט או השלט מקרוב.", true); return; }
  const rows = await Promise.all(lines.map(async es => {
    try { return { es, he: await translate(es, "es") }; } catch { return { es, he: null }; }
  }));
  const card = el("article", { className: "card" }, el("div", { className: "src", textContent: "מה שכתוב בתמונה, עם תרגום:" }));
  for (const r of rows) card.append(el("div", { className: "photoRow" },
    el("div", { className: "src", lang: "es", textContent: r.es }),
    r.he ? el("div", { className: "out", textContent: r.he })
      : el("a", { href: googleLink(r.es, "es"), target: "_blank", rel: "noopener noreferrer", textContent: "לתרגם ב-Google" })));
  const all = rows.map(r => r.es).join(". "), heb = rows.filter(r => r.he).map(r => r.he).join("\n");
  card.append(el("div", { className: "acts" },
    el("button", { textContent: "להשמיע בספרדית", onclick: () => { stopMic(); speak(all, "es", 0.8); } }),
    el("button", { textContent: "להראות בגדול", onclick: () => showBig(heb) })));
  $("turns").prepend(card);
  $("talk").scrollTop = 0;
}

/* ---------- Phrasebook ---------- */
let cat = "all";
function phraseCard(p) {
  const star = el("button", { className: "star", textContent: favs.has(p.id) ? "★" : "☆", "aria-label": "מועדף", "aria-pressed": String(favs.has(p.id)) });
  star.onclick = () => {
    favs.has(p.id) ? favs.delete(p.id) : favs.add(p.id);
    store.set("favs", [...favs]);
    star.textContent = favs.has(p.id) ? "★" : "☆";
    star.setAttribute("aria-pressed", String(favs.has(p.id)));
  };
  return el("article", { className: "card" },
    el("div", { className: "src", textContent: named(p.he) }),
    el("div", { className: "out", lang: "es", textContent: named(p.es) }),
    el("div", { className: "pr", textContent: named(p.pr) }),
    el("div", { className: "acts" },
      el("button", { textContent: "להשמיע", onclick: () => { stopMic(); playPhrase(p); } }),
      el("button", { textContent: "לאט", onclick: () => { stopMic(); playPhrase(p, true); } }),
      el("button", { textContent: "בגדול", onclick: () => showBig(named(p.es)) }), star));
}
function drawBook() {
  const chips = [{ id: "all", label: "הכל" }, { id: "fav", label: "★ מועדפים" }, ...CATS];
  $("chips").replaceChildren(...chips.map(c => el("button", { textContent: c.label, "aria-pressed": String(cat === c.id), onclick: () => { cat = c.id; drawBook(); } })));
  const q = norm($("q").value);
  // Private phrases show only in their own category
  const items = PHRASES.filter(p => (cat === "all" ? !p.priv : cat === "fav" ? favs.has(p.id) && !p.priv : p.cat === cat) && (!q || norm(p.he + " " + p.es + " " + p.pr).includes(q)));
  $("list").replaceChildren(...(items.length ? items.map(phraseCard) : [el("div", { className: "empty", textContent: cat === "fav" && !q ? "נוגעים בכוכב ליד משפט, והוא יופיע כאן." : "לא נמצא משפט כזה. אפשר לתרגם אותו במסך השיחה." })]));
}

/* ---------- Wiring ---------- */
document.querySelectorAll("nav button").forEach(b => (b.onclick = () => {
  stopMic(); stopRecording(); hush();
  document.querySelectorAll("nav button").forEach(x => x.setAttribute("aria-selected", String(x === b)));
  for (const t of ["talk", "book", "set"]) $(t).hidden = t !== b.dataset.tab;
  $("foot").hidden = b.dataset.tab !== "talk";
  if (b.dataset.tab === "book") { cat = "all"; $("q").value = ""; drawBook(); }
}));
$("micHe").onclick = () => micTap("he");
$("micEs").onclick = () => micTap("es");
$("form").onsubmit = e => {
  e.preventDefault();
  const t = $("txt").value.trim();
  if (!t) return;
  stopMic(); stopRecording();
  $("txt").value = ""; $("txt").blur();
  status("מתרגם");
  run(t, /[\u05d0-\u05ea]/.test(t) ? "he" : "es");
};
$("q").oninput = drawBook;
$("micTest").onclick = async () => { $("micTest").disabled = true; try { await micTest(); } finally { $("micTest").disabled = false; } };
$("copyTest").onclick = async () => { try { await navigator.clipboard.writeText($("testOut").textContent); $("copyTest").textContent = "הועתק"; } catch { $("copyTest").textContent = "לא הועתק. אפשר לצלם מסך."; } };
$("ver").textContent = "גרסה " + VERSION;
$("big").onclick = () => ($("big").hidden = true);
$("cam").onchange = e => { const f = e.target.files[0]; e.target.value = ""; photo(f); };
$("clear").onclick = () => { turns = []; store.set("turns", turns); for (const k in cache) delete cache[k]; store.set("cache", cache); drawTurns(); $("clear").textContent = "נמחק"; };
$("testVoice").onclick = () => speak("Hola, ¿cómo andás? Mucho gusto.", "es");
for (const [id, k, prop] of [["sYo", "yo", "value"], ["sElla", "ella", "value"], ["sAuto", "auto", "checked"], ["sLoop", "loop", "checked"], ["sRate", "rate", "value"]]) {
  $(id)[prop] = S[k];
  $(id).oninput = () => { S[k] = k === "rate" ? +$(id).value : prop === "value" ? $(id).value.trim() : $(id).checked; store.set("settings", S); };
}
// The permission dialog can hide the page for a moment, so only a real switch away stops the microphone
document.addEventListener("visibilitychange", () => setTimeout(() => { if (document.hidden && !asking) { stopMic(); stopRecording(); hush(); } }, 1200));
if (synth) synth.onvoiceschanged = loadVoices;
loadVoices();
drawTurns();
if ("serviceWorker" in navigator) {
  const had = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    // Load a new version at once, unless something is in progress
    if (had && !reloaded && !rec && !asking && !recorder && !$("txt").value) { reloaded = true; location.reload(); }
  });
  navigator.serviceWorker.register("sw.js").then(r => r.update()).catch(() => {});
}
