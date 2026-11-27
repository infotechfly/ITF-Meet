(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const clean = s => String(s || "").replace(/[<>]/g, "").trim().slice(0, 60) || "Guest";
  const ic = p => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
  const MIC = '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0M12 19v3"/>';
  const CAM = '<path d="M23 7l-7 5 7 5z"/><rect x="1" y="5" width="15" height="14" rx="2"/>';
  const OFF = '<path d="M2 2l20 20"/>';
  const ICON = {
    mic: ic(MIC), micOff: ic(MIC + OFF), cam: ic(CAM), camOff: ic(CAM + OFF),
    scr: ic('<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>'),
    chat: ic('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>'),
    ppl: ic('<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>')
  };

  const SVGI = (p, z) => `<svg viewBox="0 0 24 24" width="${z || 16}" height="${z || 16}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
  const PIN = SVGI('<path d="M12 17v5"/><path d="M9 3h6l-1 7 3 3v2H7v-2l3-3z"/>');
  const FS = SVGI('<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/>');
  const FSX = SVGI('<path d="M8 3v3a2 2 0 0 1-2 2H3M21 8h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3M16 21v-3a2 2 0 0 1 2-2h3"/>');

  const code = (new URLSearchParams(location.search).get("c") || "").trim().toLowerCase();
  const HOST_ID = "itf" + code.replace(/-/g, "") + "h";
  const me = { name: "", host: false, id: "" };
  let mode = "open", peer = null, hostConn = null, local = null, screen = null;
  let inRoom = false, left = false, micOn = true, camOn = true, panel = "chat", unread = 0, hb = null, retry = null;
  const conns = {}, calls = {}, members = {}, pend = {}, tiles = {}, asks = {};
  let pinned = null, ringT = null, AC = null;

  function view(v) {
    ["pre", "wait", "msg", "room"].forEach(x => $(x).classList.toggle("hidden", x !== v));
    document.body.classList.toggle("in-room", v === "room");
  }
  function toast(m) {
    const t = $("toast"); t.textContent = m; t.classList.add("show");
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2800);
  }
  function fatal(t, s) { $("msgT").textContent = t; $("msgS").textContent = s || ""; view("msg"); }
  const link = () => location.origin + location.pathname + "?c=" + code;

  /* ---------- 1. load meeting info ---------- */
  let info = null;
  (async function () {
    if (!/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(code)) return fatal("Invalid meeting link", "Please check the link and try again.");
    info = await api("meet_info", { code });
    if (!info.ok) return fatal("Meeting unavailable", info.error || "This meeting link has expired or does not exist.");
    me.host = !!info.isHost; mode = info.mode;
    $("preCode").textContent = code;
    $("preHost").textContent = me.host ? "You are the host" : "Hosted by " + info.hostName;
    $("joinBtn").textContent = me.host ? "Start meeting" : "Join meeting";
    if (info.name) { me.name = info.name; $("nameBox").classList.add("hidden"); $("asName").textContent = "Joining as " + info.name; }
    else { try { $("nameIn").value = localStorage.getItem("itf_guest") || ""; } catch (e) {} }
    view("pre");
  })();

  $("joinBtn").addEventListener("click", async () => {
    if (!me.name) {
      const n = $("nameIn").value.trim();
      if (n.length < 2) { $("preErr").textContent = "Please enter your full name."; return; }
      me.name = clean(n); try { localStorage.setItem("itf_guest", me.name); } catch (e) {}
    }
    micOn = $("tMic").checked; camOn = $("tCam").checked;
    audio(); try { if ("Notification" in window && Notification.permission === "default") Notification.requestPermission(); } catch (e) {}
    $("joinBtn").disabled = true;
    local = await getMedia();
    $("joinBtn").disabled = false;
    start();
  });
  $("waitCancel").addEventListener("click", () => leave("You left the waiting room."));
  $("rejoinBtn").addEventListener("click", () => location.reload());

  async function getMedia() {
    const tries = [{ audio: true, video: { width: { ideal: 1280 }, height: { ideal: 720 } } }, { audio: true }, { video: true }];
    for (const c of tries) { try { return await navigator.mediaDevices.getUserMedia(c); } catch (e) {} }
    try { const ac = new AudioContext(), d = ac.createMediaStreamDestination(); return d.stream; } catch (e) { return new MediaStream(); }
  }
  const hasA = () => local.getAudioTracks().length > 0, hasV = () => local.getVideoTracks().length > 0;

  /* ---------- 2. connect ---------- */
  function start() {
    view("wait"); $("waitT").textContent = me.host ? "Starting meeting…" : "Connecting…";
    peer = me.host ? new Peer(HOST_ID) : new Peer();
    peer.on("open", id => { me.id = id; me.host ? enter() : connectHost(); });
    peer.on("connection", setupConn);
    peer.on("call", c => { c.answer(c.metadata && c.metadata.screen ? undefined : local); wire(c); });
    peer.on("error", e => {
      if (e.type === "unavailable-id") return fatal("Meeting already open", "You are already hosting this meeting in another tab or device. Close it and try again.");
      if (e.type === "peer-unavailable") {
        if (!me.host && !inRoom && String(e.message).indexOf(HOST_ID) > -1) {
          $("waitT").textContent = "Waiting for the host to start the meeting…";
          clearTimeout(retry); retry = setTimeout(connectHost, 3500);
        }
        return;
      }
      if (["network", "server-error", "socket-error", "socket-closed"].indexOf(e.type) > -1) toast("Connection problem. Retrying…");
    });
    peer.on("disconnected", () => { if (!left) try { peer.reconnect(); } catch (e) {} });
  }

  function connectHost() {
    if (left || inRoom) return;
    const c = peer.connect(HOST_ID, { reliable: true });
    hostConn = c;
    c.on("open", () => {
      conns[HOST_ID] = c; c.send({ t: "join", name: me.name });
      $("waitT").textContent = mode === "open" ? "Joining…" : "Waiting for the host to let you in…";
    });
    c.on("data", d => onData(c, d));
    c.on("close", () => drop(HOST_ID));
  }

  const hello = () => ({ t: "hello", name: me.name, mic: micOn && hasA(), cam: camOn && hasV() });
  function setupConn(c) {
    c.on("open", () => { conns[c.peer] = c; if (inRoom) c.send(hello()); });
    c.on("data", d => onData(c, d));
    c.on("close", () => drop(c.peer));
    c.on("error", () => drop(c.peer));
  }
  const bcast = m => Object.values(conns).forEach(c => { try { c.open && c.send(m); } catch (e) {} });

  function connectPeer(id, name) {
    if (calls[id] || id === me.id) return;
    members[id] = Object.assign(members[id] || {}, { name: clean(name) });
    if (id !== HOST_ID) setupConn(peer.connect(id, { reliable: true }));
    const call = peer.call(id, local, { metadata: { name: me.name } });
    calls[id] = call; wire(call);
  }

  function wire(call) {
    const isS = call.metadata && call.metadata.screen, tid = isS ? call.peer + "~s" : call.peer;
    if (isS) calls["~" + call.peer] = call; else calls[call.peer] = call;
    call.on("stream", s => {
      const m = members[call.peer];
      addTile(tid, (m && m.name || (call.metadata && call.metadata.name) || "Guest") + (isS ? " (screen)" : ""), s, false);
    });
    call.on("close", () => removeTile(tid));
  }

  /* ---------- 3. messages ---------- */
  function onData(c, d) {
    if (!d || !d.t) return;
    const id = c.peer, fromHost = id === HOST_ID;
    switch (d.t) {
      case "join":
        if (!me.host || !inRoom) return;
        if (mode === "open") admit(c, d.name);
        else { const nm = clean(d.name); pend[id] = { c, name: nm }; renderPeople(); askCard(id, nm); sfx("ask"); sys(nm + " wants to join", true); osNote("Join request", nm + " wants to join"); ringOn(); }
        break;
      case "admit":
        if (inRoom || !fromHost) return;
        mode = d.mode; enter();
        members[HOST_ID] = { name: "", mic: true, cam: true };
        d.list.forEach(p => { if (p.id !== me.id) connectPeer(p.id, p.name); });
        bcast({ t: "state", mic: micOn && hasA(), cam: camOn && hasV() });
        break;
      case "deny": if (fromHost) fatal("Request declined", "The host did not let you in."); break;
      case "hello":
        if (!inRoom) return;
        members[id] = Object.assign(members[id] || {}, { name: clean(d.name), mic: d.mic, cam: d.cam });
        renderPeople(); updateTile(id); callScreen(id); break;
      case "state":
        if (!members[id]) return;
        members[id].mic = d.mic; members[id].cam = d.cam; updateTile(id); break;
      case "chat": if (members[id]) addChat(members[id].name, String(d.text || "").slice(0, 500), false); break;
      case "mute": if (fromHost) { setMic(false); toast("The host muted you"); } break;
      case "kick": if (fromHost) leave("You were removed by the host."); break;
      case "end": if (fromHost) leave("The host ended the meeting."); break;
      case "mode": if (fromHost) { mode = d.mode; renderMode(); } break;
      case "note": if (fromHost && inRoom && d.k === "join" && d.id !== me.id) joined(clean(d.name)); break;
      case "roster":
        if (!fromHost || !inRoom) return;
        const ids = d.list.map(p => p.id);
        d.list.forEach(p => { if (members[p.id]) { members[p.id].name = clean(p.name); updateTile(p.id); } });
        Object.keys(members).forEach(k => { if (ids.indexOf(k) < 0 && k !== me.id) drop(k, true); });
        renderPeople(); break;
    }
  }

  function admit(c, name) {
    name = clean(name); delete pend[c.peer]; clearAsk(c.peer);
    const list = [{ id: me.id, name: me.name }].concat(Object.keys(members).map(k => ({ id: k, name: members[k].name })));
    c.send({ t: "admit", mode, list });
    members[c.peer] = { name, mic: true, cam: true }; conns[c.peer] = c;
    renderPeople(); roster(); joined(name);
    Object.keys(conns).forEach(k => { if (k !== c.peer) try { conns[k].open && conns[k].send({ t: "note", k: "join", name, id: c.peer }); } catch (e) {} });
  }
  const roster = () => bcast({ t: "roster", list: [{ id: me.id, name: me.name }].concat(Object.keys(members).map(k => ({ id: k, name: members[k].name }))) });

  function drop(id, quiet) {
    if (!members[id] && !tiles[id] && !conns[id] && !pend[id]) return;
    const wasPend = !!pend[id] && !members[id];
    const nm = (members[id] && members[id].name) || (pend[id] && pend[id].name);
    try { conns[id] && conns[id].close(); } catch (e) {}
    [id, "~" + id, "o~" + id].forEach(k => { try { calls[k] && calls[k].close(); } catch (e) {} delete calls[k]; });
    delete conns[id]; delete members[id]; delete pend[id];
    removeTile(id); removeTile(id + "~s");
    if (wasPend) clearAsk(id);
    else if (!quiet && inRoom && nm) { sys(nm + " left", true); note(nm + " left the meeting", "leave"); sfx("leave"); if (me.host) roster(); }
    if (id === HOST_ID && inRoom && !me.host) toast("The host disconnected");
    renderPeople();
  }

  /* ---------- notifications: sound + popup + chat + badge ---------- */
  function audio() { try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === "suspended") AC.resume(); } catch (e) {} return AC; }
  function tone(f, t0, d, v) {
    const a = audio(); if (!a) return;
    const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + t0;
    o.type = "sine"; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v || 0.18, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + d + 0.05);
  }
  const SFX = {
    join: () => { tone(660, 0, .18); tone(880, .12, .28); },
    leave: () => { tone(740, 0, .15); tone(520, .12, .25); },
    chat: () => tone(990, 0, .14, .12),
    ask: () => { tone(784, 0, .16, .25); tone(988, .16, .16, .25); tone(1318, .32, .3, .25); }
  };
  const sfx = k => { try { SFX[k](); } catch (e) {} };
  function osNote(t, b) { try { if (document.hidden && "Notification" in window && Notification.permission === "granted") new Notification(t, { body: b, icon: CONFIG.LOGO }); } catch (e) {} }
  function note(text, kind) {
    const d = document.createElement("div"); d.className = "nt " + (kind || "");
    d.innerHTML = "<i></i><span>" + esc(text) + "</span>"; $("notes").appendChild(d);
    setTimeout(() => { d.classList.add("out"); setTimeout(() => d.remove(), 320); }, 4500);
  }
  function joined(name) { sys(name + " joined", true); note(name + " joined the meeting", "join"); sfx("join"); osNote("ITF Meet", name + " joined the meeting"); }
  function askCard(id, name) {
    clearAsk(id);
    const d = document.createElement("div"); d.className = "nt ask";
    d.innerHTML = "<i></i><span><b>" + esc(name) + "</b> wants to join</span><em><button class=\"ok\">Admit</button><button class=\"no\">Deny</button></em>";
    d.querySelector(".ok").onclick = () => decide(id, true); d.querySelector(".no").onclick = () => decide(id, false);
    $("notes").appendChild(d); asks[id] = d;
  }
  function clearAsk(id) { if (asks[id]) { asks[id].remove(); delete asks[id]; } }
  function decide(id, ok) {
    const p = pend[id]; if (!p) return clearAsk(id);
    if (ok) admit(p.c, p.name);
    else { try { p.c.send({ t: "deny" }); } catch (x) {} const c = p.c; delete pend[id]; setTimeout(() => c.close(), 400); }
    clearAsk(id); renderPeople();
  }
  function ringOn() {
    if (ringT) return;
    ringT = setInterval(() => { if (Object.keys(pend).length) sfx("ask"); else { clearInterval(ringT); ringT = null; } }, 7000);
  }
  function badges() {
    const b = $("cbBadge"); if (b) { b.textContent = unread > 9 ? "9+" : unread; b.classList.toggle("hidden", !unread); }
    const p = $("pbBadge"), n = Object.keys(pend).length; if (p) { p.textContent = n; p.classList.toggle("hidden", !n); }
  }

  /* ---------- 4. room ---------- */
  function enter() {
    inRoom = true; view("room");
    $("rCode").textContent = code;
    $("bMic").innerHTML = ICON.mic; $("bCam").innerHTML = ICON.cam; $("bScr").innerHTML = ICON.scr;
    $("bChat").innerHTML = ICON.chat + '<b class="badge-n hidden" id="cbBadge"></b>'; $("bPeople").innerHTML = ICON.ppl + '<b class="badge-n hidden" id="pbBadge"></b>';
    addTile("me", me.name + " (You)", local, true);
    setMic(micOn && hasA()); setCam(camOn && hasV());
    renderMode(); renderPeople();
    if (me.host) {
      document.querySelectorAll(".host-only").forEach(e => e.classList.remove("hidden"));
      $("modeTxt").classList.add("hidden");
      const beat = () => api("meet_touch", { code });
      beat(); hb = setInterval(beat, 60000);
    }
  }

  function initial(n) { return (String(n).trim()[0] || "?").toUpperCase(); }
  function addTile(id, name, stream, isMe) {
    let t = tiles[id];
    if (!t) {
      const el = document.createElement("div");
      el.className = "tile" + (isMe ? " me" : "") + (id.slice(-2) === "~s" ? " screen" : "");
      el.innerHTML = '<video autoplay playsinline></video><div class="av"><span></span></div><div class="nm"><span class="mi">' + ICON.micOff.replace(/width="22" height="22"/, 'width="14" height="14"') + '</span><b></b></div><div class="tc"><button class="tb pinb" type="button"></button><button class="tb fsb" type="button"></button></div>';
      const goFs = () => {
        const v = el.querySelector("video");
        if (document.fullscreenElement) document.exitFullscreen();
        else if (el.requestFullscreen) el.requestFullscreen();
        else if (v.webkitEnterFullscreen) v.webkitEnterFullscreen();
      };
      el.ondblclick = goFs;
      el.querySelector(".fsb").onclick = e => { e.stopPropagation(); goFs(); };
      el.querySelector(".pinb").onclick = e => { e.stopPropagation(); pinned = pinned === id ? null : id; layout(); };
      el.querySelector(".tc").ondblclick = e => e.stopPropagation();
      $("stage").appendChild(el);
      t = tiles[id] = { el, v: el.querySelector("video"), name: el.querySelector("b"), av: el.querySelector(".av span"), isMe, stream, pinBtn: el.querySelector(".pinb"), fsBtn: el.querySelector(".fsb") };
      if (id.slice(-2) === "~s" && !isMe && !pinned) pinned = id;   // auto-pin shared screens
      if (isMe || id.slice(-2) === "~s" && isMe) t.v.muted = true;
    }
    t.name.textContent = name; t.av.textContent = initial(name);
    if (t.v.srcObject !== stream) t.v.srcObject = stream;
    t.stream = stream; updateTile(id); layout();
  }
  function updateTile(id) {
    const t = tiles[id]; if (!t) return;
    const m = members[id], sc = id.slice(-2) === "~s";
    if (m && m.name && !sc) { t.name.textContent = m.name; t.av.textContent = initial(m.name); }
    let mic = true, cam = true;
    if (t.isMe) { mic = micOn && hasA(); cam = camOn && hasV(); }
    else if (m) { mic = m.mic !== false; cam = m.cam !== false && t.stream && t.stream.getVideoTracks().length > 0; }
    if (sc) { mic = true; cam = true; }
    t.el.classList.toggle("muted", !mic); t.el.classList.toggle("nocam", !cam);
  }
  function removeTile(id) {
    const t = tiles[id]; if (!t) return;
    t.el.remove(); delete tiles[id]; layout();
  }
  function layout() {
    if (pinned && !tiles[pinned]) pinned = null;
    const stg = $("stage"); stg.classList.toggle("pinned", !!pinned);
    Object.keys(tiles).forEach(k => {
      const t = tiles[k], p = k === pinned;
      t.el.classList.toggle("pin", p);
      t.pinBtn.innerHTML = PIN + "<span>" + (p ? "Unpin" : "Pin") + "</span>"; t.pinBtn.title = p ? "Unpin (minimize)" : "Pin (maximize)";
      t.fsBtn.innerHTML = document.fullscreenElement === t.el ? FSX : FS; t.fsBtn.title = "Full screen";
    });
    if (pinned) { const o = Math.max(1, Object.keys(tiles).length - 1); stg.style.setProperty("--n", o); stg.style.gridTemplateRows = "repeat(" + o + ",minmax(110px,1fr))"; return; }
    const all = Object.keys(tiles), sc = all.filter(k => k.slice(-2) === "~s").length, n = all.length - sc;
    const c = innerWidth < 700 ? (n <= 2 ? 1 : 2) : n <= 1 ? 1 : n <= 4 ? 2 : n <= 9 ? 3 : 4;
    const rows = sc + Math.max(1, Math.ceil(n / c));
    const s = $("stage"); s.style.setProperty("--c", c); s.style.gridTemplateRows = "repeat(" + rows + ",minmax(0,1fr))";
  }
  addEventListener("resize", layout);
  document.addEventListener("fullscreenchange", layout);

  /* controls */
  function setMic(on) {
    micOn = on && hasA(); local.getAudioTracks().forEach(t => (t.enabled = micOn));
    $("bMic").innerHTML = micOn ? ICON.mic : ICON.micOff; $("bMic").classList.toggle("off", !micOn);
    updateTile("me"); bcast({ t: "state", mic: micOn, cam: camOn && hasV() });
  }
  function setCam(on) {
    camOn = on && hasV(); local.getVideoTracks().forEach(t => (t.enabled = camOn));
    $("bCam").innerHTML = camOn ? ICON.cam : ICON.camOff; $("bCam").classList.toggle("off", !camOn);
    updateTile("me"); bcast({ t: "state", mic: micOn && hasA(), cam: camOn });
  }
  $("bMic").onclick = () => { if (!hasA()) return toast("No microphone found"); setMic(!micOn); };
  $("bCam").onclick = () => { if (!hasV()) return toast("No camera found"); setCam(!camOn); };

  async function toggleShare() {
    if (screen) return stopShare();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) return toast("Screen sharing is not supported on this device");
    try { screen = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false }); } catch (e) { return; }
    screen.getVideoTracks()[0].onended = stopShare;
    addTile("me~s", "Your screen", screen, true);
    Object.keys(conns).forEach(callScreen);
    $("bScr").classList.add("on");
  }
  function callScreen(id) {
    if (!screen || calls["o~" + id] || id === me.id) return;
    calls["o~" + id] = peer.call(id, screen, { metadata: { screen: true, name: me.name } });
  }
  function stopShare() {
    if (!screen) return;
    screen.getTracks().forEach(t => t.stop()); screen = null;
    Object.keys(calls).filter(k => k.slice(0, 2) === "o~").forEach(k => { try { calls[k].close(); } catch (e) {} delete calls[k]; });
    removeTile("me~s"); $("bScr").classList.remove("on");
  }
  $("bScr").onclick = toggleShare;

  /* side panel */
  function showPanel(p) {
    panel = p; $("side").classList.remove("hidden");
    $("paneChat").classList.toggle("hidden", p !== "chat"); $("panePeople").classList.toggle("hidden", p !== "people");
    document.querySelectorAll(".side-tabs [data-p]").forEach(b => b.classList.toggle("active", b.dataset.p === p));
    if (p === "chat") { unread = 0; $("unread").classList.add("hidden"); badges(); $("msgs").scrollTop = 1e9; }
  }
  const togglePanel = p => ($("side").classList.contains("hidden") || panel !== p) ? showPanel(p) : $("side").classList.add("hidden");
  $("bChat").onclick = () => togglePanel("chat");
  $("bPeople").onclick = () => togglePanel("people");
  $("sideX").onclick = () => $("side").classList.add("hidden");
  document.querySelectorAll(".side-tabs [data-p]").forEach(b => b.addEventListener("click", () => showPanel(b.dataset.p)));

  /* chat */
  function addChat(name, text, mine) {
    const d = document.createElement("div"); d.className = "m" + (mine ? " mine" : "");
    d.innerHTML = "<small>" + esc(mine ? "You" : name) + " · " + new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) + "</small>" + esc(text);
    $("msgs").appendChild(d); $("msgs").scrollTop = 1e9;
    if (!mine) { sfx("chat"); osNote(name, text); }
    if (!mine && ($("side").classList.contains("hidden") || panel !== "chat")) { unread++; $("unread").classList.remove("hidden"); badges(); }
  }
  function sys(text, count) {
    const d = document.createElement("div"); d.className = "m sys"; d.textContent = text; $("msgs").appendChild(d); $("msgs").scrollTop = 1e9;
    if (count && ($("side").classList.contains("hidden") || panel !== "chat")) { unread++; $("unread").classList.remove("hidden"); badges(); }
  }
  $("chatForm").addEventListener("submit", e => {
    e.preventDefault();
    const v = $("chatIn").value.trim(); if (!v) return;
    bcast({ t: "chat", text: v }); addChat(me.name, v, true); $("chatIn").value = "";
  });

  /* people + host controls */
  function renderPeople() {
    if (!inRoom) return;
    const ids = Object.keys(members);
    $("pCount").textContent = "(" + (ids.length + 1) + ")";
    let h = "";
    const pk = Object.keys(pend);
    if (me.host && pk.length) {
      h += '<div class="ph">Waiting to join</div>' + pk.map(k => '<div class="pr"><b>' + esc(pend[k].name) + '</b><span class="acts"><button class="ok" data-a="ok" data-id="' + esc(k) + '">Admit</button><button class="no" data-a="no" data-id="' + esc(k) + '">Deny</button></span></div>').join("");
    }
    h += '<div class="ph">In meeting</div><div class="pr"><b>' + esc(me.name) + ' (You)</b>' + (me.host ? '<span class="tg">Host</span>' : "") + "</div>";
    h += ids.map(k => '<div class="pr"><span><b>' + esc(members[k].name) + "</b>" + (k === HOST_ID ? '<span class="tg">Host</span>' : "") + "</span>" +
      (me.host ? '<span class="acts"><button data-a="mute" data-id="' + esc(k) + '">Mute</button><button class="no" data-a="kick" data-id="' + esc(k) + '">Remove</button></span>' : "") + "</div>").join("");
    $("plist").innerHTML = h; badges();
  }
  $("plist").addEventListener("click", e => {
    const b = e.target.closest("[data-a]"); if (!b || !me.host) return;
    const id = b.dataset.id, a = b.dataset.a;
    if (a === "ok" || a === "no") decide(id, a === "ok");
    else if (a === "mute" && conns[id]) { conns[id].send({ t: "mute" }); toast("Muted " + members[id].name); }
    else if (a === "kick" && conns[id]) { const c = conns[id]; c.send({ t: "kick" }); setTimeout(() => drop(id), 300); }
  });

  function renderMode() {
    $("modeSel").value = mode;
    $("modeTxt").textContent = mode === "ask" ? "Host admits each person" : "Open to anyone with link";
  }
  $("modeSel").addEventListener("change", () => {
    mode = $("modeSel").value; bcast({ t: "mode", mode }); api("meet_touch", { code, mode }); toast("Updated: " + (mode === "ask" ? "you will admit each person" : "anyone with the link can join"));
  });

  $("copyLink").onclick = async () => {
    try {
      if (navigator.share && /Mobi|Android/i.test(navigator.userAgent)) await navigator.share({ title: "Join my ITF Meet meeting", url: link() });
      else { await navigator.clipboard.writeText(link()); toast("Meeting link copied"); }
    } catch (e) { toast(link()); }
  };

  /* leave / end */
  function leave(text) {
    if (left) return; left = true; clearInterval(hb); clearTimeout(retry);
    try { stopShare(); } catch (e) {}
    try { local && local.getTracks().forEach(t => t.stop()); } catch (e) {}
    try { peer && peer.destroy(); } catch (e) {}
    fatal(text || "You left the meeting", me.host ? "The link stays active for 3 days after you were last in the meeting." : "You can rejoin using the same link.");
  }
  $("bLeave").onclick = () => leave("You left the meeting");
  $("bEnd").onclick = () => {
    if (!confirm("End this meeting for everyone? The link will stop working.")) return;
    bcast({ t: "end" }); api("meet_end", { code }); setTimeout(() => leave("Meeting ended"), 300);
  };
  addEventListener("pagehide", () => { try { peer && peer.destroy(); } catch (e) {} });
})();
