(() => {
const CFG = window.COURT_CONFIG || {};
const $ = (id) => document.getElementById(id);
const ROLE_VERBS = {
  prosecutor: ["обвинение","давление","экспертиза","дожать","допрос","возражение","пропустить","улика","противоречие","заключение","настаиваю"],
  lawyer: ["защита","оспорить","апелляция","экспертиза","допрос","возражение","пропустить","улика","противоречие","заключение","снисхождение"],
  defendant: ["оправдываюсь","признаю","отказаться","защита"],
  w_pros: ["принять","отказаться","показание","ответ"], w_def: ["принять","отказаться","показание","ответ"],
};
const ROLE_NAMES = { prosecutor:"Прокурор", lawyer:"Адвокат", defendant:"Подсудимый", w_pros:"Свидетель обвинения", w_def:"Свидетель защиты", leader_obv:"Лидер обвинения", leader_def:"Лидер оправдания" };
const FREE = ["улика","противоречие"];
const JUROR_VERBS = ["лидер","убедить","сомнение","объединить","порядок","голос","завершить"];
const ANIM = { "возражение": ["OBJECTION!","#c01020","shout"], "допрос": ["HOLD IT!","#1a50c0","pointing"],
  "противоречие": ["TAKE THAT!","#c01020","pointing"], "улика": ["EVIDENCE","#a07a10","desk"] };
const PHASES = { recruit:"Набор ролей", trial:"Заседание", jury_call:"Набор присяжных", deliberation:"Совещание", voting:"Голосование", done:"Завершено" };

const hash = location.hash.replace(/^#/, "");
const m = hash.match(/^\/court\/([^?]+)(?:\?k=(.+))?$/);
const courtId = m && m[1];
const q = new URLSearchParams(location.search);
let token = (m && m[2]) || q.get("k") || (courtId && localStorage.getItem("ct_" + courtId)) || "";
if (courtId && token) { try { localStorage.setItem("ct_" + courtId, token); } catch (e) {} history.replaceState(null, "", location.pathname + "#/court/" + courtId); }

let CH = {}, sb, me = null, roster = {}, events = [], seen = new Set(), lastId = 0, caseRow = null;
let queue = [], playing = false, soundOn = true, actx, typing = null, onTap = null;

if (!courtId) { $("home").classList.remove("hide"); return; }
$("court").classList.remove("hide");

// ── персонажи: спрайт из папки или простой силуэт ──
const emo = () => CH.emotions || {};
function silhouette(color) {
  return `<svg viewBox="0 0 60 100" xmlns="http://www.w3.org/2000/svg"><circle cx="30" cy="22" r="14" fill="${color}"/><path d="M6 100V62q0-16 24-16t24 16v38z" fill="${color}"/><path d="M6 100V62q0-16 24-16t24 16v38z" fill="#0003"/></svg>`;
}
function charEl(key, emotion, label) {
  const c = CH[key] || CH.narrator || { color: "#555", dir: "" };
  const d = document.createElement("div"); d.className = "ch"; d.dataset.key = key;
  const img = new Image(); img.alt = label || c.name;
  const file = emo()[emotion] || emo().normal || "normal.gif";
  img.src = c.dir + file;
  img.onerror = () => { if (img.src.endsWith(emo().normal || "normal.gif")) { d.innerHTML = silhouette(c.color); } else { img.src = c.dir + (emo().normal || "normal.gif"); } };
  d.appendChild(img); return d;
}

// ── сцена ──
const SCENE = { judge:"judge", court:"judge", narrator:"judge", w_pros:"witness", w_def:"witness", defendant:"witness" };
function setScene(role, emotion) {
  const key = role === "court" || !role ? "judge" : (role.startsWith("juror") ? "juror" : role);
  const scene = SCENE[key] || "wide";
  $("bg").src = `assets/bg/${scene}.png`;
  $("deskL").classList.add("hide"); $("deskR").classList.add("hide");
  const box = $("chars"); box.innerHTML = "";
  if (scene === "wide") {
    const l = charEl("lawyer", key === "lawyer" ? emotion : "normal"), r = charEl("prosecutor", key === "prosecutor" ? emotion : "normal");
    l.style.left = "28%"; r.style.left = "72%"; l.style.height = r.style.height = "44%"; l.style.bottom = r.style.bottom = "20%";
    (key === "lawyer" ? r : l).classList.add("dim"); box.append(l, r);
  } else {
    const c = charEl(key === "narrator" ? "judge" : key, emotion); c.style.left = "50%"; c.style.height = scene === "judge" ? "52%" : "66%";
    c.style.bottom = scene === "judge" ? "26%" : "18%"; box.append(c);
  }
}
function sound(freq = 520, ms = 35) {
  if (!soundOn) return; try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain(); o.type = "square"; o.frequency.value = freq + Math.random() * 40;
    g.gain.value = 0.03; o.connect(g); g.connect(actx.destination); o.start(); o.stop(actx.currentTime + ms / 1000);
  } catch (e) {}
}
function banner(text, color) {
  const b = $("banner"), f = $("flash"); b.textContent = text; b.style.setProperty("--c", color);
  b.classList.remove("hide"); f.classList.remove("hide");
  b.style.animation = "none"; f.style.animation = "none"; void b.offsetWidth; b.style.animation = ""; f.style.animation = "";
  $("stage").classList.add("shake"); sound(180, 250); sound(120, 300);
  setTimeout(() => { b.classList.add("hide"); f.classList.add("hide"); $("stage").classList.remove("shake"); }, 950);
}
const who = (e) => e.kind === "roll" ? "Бросок" : e.kind === "say" ? (e.name || (CH[e.role] || {}).name || "") : (e.kind === "verdict" ? "Вердикт" : "Суд");
function typeText(full, instant) {
  const el = $("text"); clearInterval(typing);
  if (instant) { el.textContent = full; return Promise.resolve(); }
  el.textContent = ""; let i = 0;
  return new Promise((res) => {
    typing = setInterval(() => { el.textContent = full.slice(0, ++i); if (i % 2 === 0) sound(); if (i >= full.length) { clearInterval(typing); typing = null; res(); } }, 28);
    onTap = () => { clearInterval(typing); typing = null; el.textContent = full; res(); };
  });
}
const waitTap = (ms) => new Promise((res) => { const t = setTimeout(res, ms); onTap = () => { clearTimeout(t); res(); }; });

const BAND = { crit_ok: ["Критический успех!", "crit"], strong: ["Уверенный успех", "good"], ok: ["Успех", "good"], fail: ["Провал", "bad"], crit_fail: ["Критический провал!", "bad"] };
async function showRoll(r) {
  const d = $("die"), n = $("dn"), t = $("dt"); d.className = "spin"; t.textContent = "порог " + r.dc; sound(300, 60);
  for (let i = 0; i < 14; i++) { n.textContent = 1 + Math.floor(Math.random() * 20); if (i % 3 === 0) sound(260 + i * 15, 40); await new Promise((x) => setTimeout(x, 60)); }
  const b = BAND[r.band] || ["", ""]; n.textContent = r.n; d.className = b[1];
  const why = (r.parts || []).map((p) => (p[0] >= 0 ? "+" : "") + p[0] + " " + p[1]).join(", ");
  t.textContent = `${r.n} ${r.mod >= 0 ? "+" : ""}${r.mod} = ${r.total} против ${r.dc} · ${b[0]}${why ? " (" + why + ")" : ""}`;
  sound(r.band === "fail" || r.band === "crit_fail" ? 140 : 700, 200); await new Promise((x) => setTimeout(x, 2200)); d.className = "hide";
}
async function show(e, instant) {
  if (e.kind === "roll") { if (!instant) await showRoll(e.payload); return; }
  if (e.kind === "phase") { $("phase").textContent = PHASES[e.text] || e.text; return; }
  const verb = e.payload && e.payload.verb, a = ANIM[verb];
  const role = e.kind === "say" ? e.role : "judge";
  setScene(role, a ? a[2] : (e.kind === "verdict" ? "confident" : "normal"));
  $("nameTag").textContent = who(e);
  if (a && !instant) banner(a[0], a[1]);
  const text = e.text || (a ? a[0] : ""); if (!text) return;
  $("next").classList.add("hide");
  await typeText(text.slice(0, 700), instant);
  if (!instant) { $("next").classList.remove("hide"); await waitTap(Math.min(6000, 1500 + text.length * 40)); }
}
async function pump() {
  if (playing) return; playing = true;
  while (queue.length) { await show(queue.shift(), queue.length > 6); }
  playing = false;
}
$("stage").addEventListener("click", () => { if (onTap) { const f = onTap; onTap = null; f(); } if (actx && actx.state === "suspended") actx.resume(); });

// ── данные ──
function addEvent(e, live) {
  if (seen.has(e.id)) return; seen.add(e.id); events.push(e); events.sort((a, b) => a.id - b.id); lastId = Math.max(lastId, e.id);
  if (live) { queue.push(e); pump(); }
}
async function loadEvents(initial) {
  const { data, error } = await sb.from("court_events").select("*").eq("court_id", courtId).gt("id", lastId).order("id").limit(1000);
  if (error) return;
  data.forEach((e) => addEvent(e, !initial));
  if (initial && data.length) { const last = [...data].reverse().find((e) => e.kind !== "phase"); if (last) show(last, true); }
}
async function loadCase() {
  const { data } = await sb.from("court_cases").select("*").eq("id", courtId).maybeSingle();
  if (data) applyCase(data);
  const r = await sb.from("court_roster").select("*").eq("court_id", courtId);
  (r.data || []).forEach((p) => (roster[p.role] = p.name));
}
function drawPts(c) {
  const t = (c.state && c.state.total) || { pros: 0, def: 0 }; const all = t.pros + t.def || 1;
  $("pb").style.width = (t.pros / all * 100) + "%"; $("pv").textContent = `${t.def}:${t.pros}`;
}
function applyCase(c) {
  caseRow = c; drawPts(c); $("title").textContent = `Дело № ${c.number || ""} ${c.title || ""}`.trim();
  $("phase").textContent = PHASES[c.phase] || c.phase; checkBot(); renderAct();
}
function checkBot() {
  if (!caseRow) return; const stale = Date.now() - new Date(caseRow.bot_seen_at).getTime() > 60000 && caseRow.phase !== "done";
  $("bot").classList.toggle("hide", !stale);
}
setInterval(checkBot, 10000);

function conn(ok) { const c = $("conn"); c.textContent = ok ? "онлайн" : "нет связи"; c.classList.toggle("off", !ok); }
async function start() {
  CH = await (await fetch("characters.json")).json();
  if (!CFG.SUPABASE_URL) { $("title").textContent = "Не заполнен config.js"; return; }
  sb = supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, { realtime: { params: { eventsPerSecond: 20 } } });
  await loadCase(); await loadEvents(true);
  let wasOn = false;
  sb.channel("court-" + courtId)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "court_events", filter: `court_id=eq.${courtId}` }, (p) => addEvent(p.new, true))
    .on("postgres_changes", { event: "*", schema: "public", table: "court_cases", filter: `id=eq.${courtId}` }, (p) => applyCase(p.new))
    .subscribe(async (st) => {
      const ok = st === "SUBSCRIBED"; conn(ok);
      if (ok && wasOn) { await loadEvents(false); await loadCase(); }   // догоняем пропущенное после обрыва
      if (ok) wasOn = true;
    });
  setInterval(() => loadEvents(false), 8000);   // страховка, если Realtime молчит
  if (token) await identify(); else $("spec").classList.remove("hide");
}

// ── игрок ──
const FN = () => CFG.SUPABASE_URL + "/functions/v1/act";
async function call(body) {
  const r = await fetch(FN(), { method: "POST", headers: { "content-type": "application/json", apikey: CFG.SUPABASE_ANON_KEY, Authorization: "Bearer " + CFG.SUPABASE_ANON_KEY }, body: JSON.stringify({ court: courtId, token, ...body }) });
  return { ok: r.ok, data: await r.json().catch(() => ({})) };
}
async function identify() {
  const r = await call({ whoami: true });
  if (!r.ok) { $("spec").classList.remove("hide"); return; }
  me = r.data; $("act").classList.remove("hide");
  $("me").textContent = `Вы: ${me.name} (${ROLE_NAMES[me.role] || me.role})`;
  renderAct();
}
async function act(verb, arg) {
  $("err").textContent = ""; const r = await call({ verb, arg });
  if (!r.ok) $("err").textContent = r.data.error || "Ошибка"; else $("arg").value = "";
}
let sel = null;
const verbOf = (cmd) => cmd.replace(/^\//, "").split(/[ (@]/)[0];
function renderAct() {
  if (!me || !caseRow) return;
  const st = caseRow.state || {}, t = st.turn, done = caseRow.phase === "done";
  const mine = t && t.actor === me.role;
  $("turn").textContent = done ? "Заседание окончено" : t ? (mine ? "Ваш ход. " + (t.hint || "") : "Сейчас говорит: " + t.name) : (PHASES[caseRow.phase] || "");
  const p = st.points || {}; $("pts").textContent = Object.keys(p).length ? "Очки: " + Object.entries(p).map(([k, v]) => k + " " + (typeof v === "object" ? JSON.stringify(v) : v)).join(" · ") : "";
  const cmds = (st.commands || []).filter((c) => !/^\/(прокурор|адвокат|свидетель)/.test(c.cmd));
  $("cmds").innerHTML = cmds.map((c) => { const v = verbOf(c.cmd); return `<button data-v="${esc(v)}" data-ph="${esc((c.cmd.match(/\((.*)\)/) || [])[1] || "")}" class="${(!mine && t && !FREE.includes(v)) ? "dim" : ""} ${sel === v ? "sel" : ""}">${esc(c.cmd)}<small>${esc(c.desc)}</small></button>`; }).join("");
  document.querySelectorAll("#cmds button").forEach((b) => (b.onclick = () => {
    sel = b.dataset.v; $("arg").placeholder = b.dataset.ph ? "Ваша реплика: " + b.dataset.ph : "Текст не нужен"; $("arg").focus(); renderAct();
    if (!b.dataset.ph) { $("send").focus(); }
  }));
}
setInterval(() => { if (!caseRow) return; const d = caseRow.state && caseRow.state.deadline; let t = PHASES[caseRow.phase] || "";
  if (d && caseRow.phase !== "done") { const s = Math.max(0, Math.round(d - Date.now() / 1000)); if (s < 36000) t += ` · ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; } $("phase").textContent = t; }, 1000);
$("send").onclick = () => { if (!sel) { $("err").textContent = "Сначала выберите команду выше"; return; } act(sel, $("arg").value); };
$("arg").onkeydown = (e) => { if (e.key === "Enter") $("send").click(); };
$("btnSnd").onclick = () => { soundOn = !soundOn; $("btnSnd").textContent = soundOn ? "🔊" : "🔈"; };

// ── панели ──
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function panel(html) { $("panelBody").innerHTML = html; $("panel").classList.remove("hide"); }
$("close").onclick = () => $("panel").classList.add("hide");
$("btnLog").onclick = () => panel(events.filter((e) => e.kind !== "phase").map((e) => `<div class="ev"><b>${esc(who(e))}</b> ${esc(e.text)}</div>`).join("") || "Пока пусто");
$("btnJury").onclick = () => {
  const st = (caseRow && caseRow.state) || {}, lead = st.leaders || {};
  const jury = (st.jury || []).map((x) => `<span class="jc">№${x.num}: ${x.conf != null ? "уверенность " + x.conf : "—"}</span>`).join("");
  panel(`<div class="ev"><b>Лидер обвинения</b> ${esc(lead.obv || "бот")}</div><div class="ev"><b>Лидер оправдания</b> ${esc(lead.def || "бот")}</div>` + (jury || "Присяжные ещё не набраны"));
};
$("btnRoster").onclick = () => {
  const rows = Object.entries(roster).map(([r, n]) => `<div class="ev"><b>${esc(ROLE_NAMES[r] || r)}</b> ${esc(n)}</div>`);
  const ev = (caseRow && caseRow.state && caseRow.state.evidence) || [];
  panel(rows.join("") + (ev.length ? "<h3>Улики</h3>" + ev.map((x) => `<div class="ev">${esc(typeof x === "string" ? x : x.text || x.title || JSON.stringify(x))}</div>`).join("") : ""));
};
start();
})();
