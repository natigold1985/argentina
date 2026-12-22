"use strict";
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
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null, session = 0;
const micOf = l => (l === "he" ? $("micHe") : $("micEs"));
function stopMic() {
  session++;
  if (rec) { const r = rec; rec = null; try { r.abort(); } catch {} }
  $("micHe").classList.remove("on"); $("micEs").classList.remove("on");
  $("live").hidden = true;
}
function micTap(l) {
  if (micOf(l).classList.contains("on")) {
    // Second tap: finish the sentence and translate what was heard
    if (rec) { rec.userStop = true; try { rec.stop(); } catch {} } else stopMic();
    return;
  }
  stopMic(); hush(); status("");
  if (!SR) return status("הדפדפן הזה לא תומך בזיהוי דיבור. צריך לפתוח ב-Chrome, או לכתוב למטה.", true);
  if (!navigator.onLine) return status("אין אינטרנט, אז המיקרופון לא זמין. המשפטים המוכנים עובדים גם עכשיו.", true);
  listen(l, session);
}
function listen(l, my) {
  const r = (rec = new SR());
  r.lang = l === "he" ? "he-IL" : "es-AR";
  r.interimResults = true;
  r.continuous = false;
  let heard = "", failed = "";
  micOf(l).classList.add("on");
  $("live").hidden = false;
  $("liveLabel").textContent = l === "he" ? "מקשיב לך בעברית. נגיעה נוספת מסיימת." : "מקשיב לספרדית. נגיעה נוספת מסיימת.";
  $("liveText").textContent = "";
  $("liveText").lang = l;
  $("talk").scrollTop = 0;
  r.onresult = e => {
    // Not continuous, so there is one utterance; Android repeats it across results
    heard = e.results[e.results.length - 1][0].transcript.trim() || heard;
    $("liveText").textContent = heard;
  };
  r.onerror = e => { failed = e.error; };
  r.onend = async () => {
    if (my !== session) return;
    rec = null;
    const again = S.loop && !r.userStop;
    if (heard) {
      $("liveLabel").textContent = "מתרגם";
      const ok = await run(heard, l, () => my === session);
      if (my !== session) return;
      if (ok && again) return listen(l, my);
    } else if (failed === "not-allowed" || failed === "service-not-allowed") {
      status("המיקרופון חסום. נוגעים בסמל שליד הכתובת בדפדפן, הרשאות, ומאשרים מיקרופון.", true);
    } else if (failed === "network") {
      status("אין חיבור לזיהוי הדיבור. אפשר לכתוב, או להשתמש במשפטים המוכנים.", true);
    } else if (failed === "language-not-supported") {
      status("זיהוי הדיבור לא תומך בשפה הזאת בטלפון. אפשר לכתוב במקום.", true);
    } else if (!r.userStop) {
      status("לא שמעתי כלום. נוגעים שוב ומדברים קרוב לטלפון.");
    }
    stopMic();
  };
  try { r.start(); } catch { stopMic(); status("המיקרופון לא נפתח. נסה שוב.", true); }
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
    acts.append(el("a", { href: googleLink(t.text, t.from), target: "_blank", rel: "noopener noreferrer", textContent: "בדיקה ב-Google" }));
    box.append(el("article", { className: "card" }, el("div", { className: "src", lang: t.from, textContent: t.text }), el("div", { className: "out", lang: l, textContent: t.out }), acts));
  });
}
function showBig(t) { $("big").textContent = t; $("big").hidden = false; $("big").focus(); }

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
  stopMic(); hush();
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
  stopMic();
  $("txt").value = ""; $("txt").blur();
  status("מתרגם");
  run(t, /[\u05d0-\u05ea]/.test(t) ? "he" : "es");
};
$("q").oninput = drawBook;
$("big").onclick = () => ($("big").hidden = true);
$("clear").onclick = () => { turns = []; store.set("turns", turns); for (const k in cache) delete cache[k]; store.set("cache", cache); drawTurns(); $("clear").textContent = "נמחק"; };
$("testVoice").onclick = () => speak("Hola, ¿cómo andás? Mucho gusto.", "es");
for (const [id, k, prop] of [["sYo", "yo", "value"], ["sElla", "ella", "value"], ["sAuto", "auto", "checked"], ["sLoop", "loop", "checked"], ["sRate", "rate", "value"]]) {
  $(id)[prop] = S[k];
  $(id).oninput = () => { S[k] = k === "rate" ? +$(id).value : prop === "value" ? $(id).value.trim() : $(id).checked; store.set("settings", S); };
}
document.addEventListener("visibilitychange", () => { if (document.hidden) { stopMic(); hush(); } });
if (synth) synth.onvoiceschanged = loadVoices;
loadVoices();
drawTurns();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
