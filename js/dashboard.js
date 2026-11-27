(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  if (!localStorage.getItem("itf_token")) { location.replace("index.html"); return; }
  document.querySelectorAll(".yr").forEach(e => (e.textContent = new Date().getFullYear()));

  function toast(msg) {
    const t = $("toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2600);
  }

  /* ---------- load user ---------- */
  (async function () {
    const c = await api("check");
    if (!c.ok) { $("welcomeSub").textContent = c.error || "Could not connect to the server."; return; }
    const name = String(c.name || "");
    const first = name.split(" ")[0] || "there";
    $("welcome").textContent = `Welcome, ${first} 👋`;
    $("welcomeSub").textContent = "Start a meeting, share the link, and manage your active meetings.";
    $("uName").textContent = name;
    $("uEmail").textContent = c.email;
    $("profileBtn").textContent = (name.trim()[0] || "?").toUpperCase();
  })();

  /* ---------- meetings ---------- */
  const base = () => location.origin + location.pathname.replace(/[^/]*$/, "") + "meet.html?c=";
  const CODE_RE = /[a-z]{3}-[a-z]{4}-[a-z]{3}/;
  let lastCode = "";

  async function load() {
    const r = await api("meet_list");
    if (!r.ok) { $("meetings").innerHTML = '<p class="muted small">' + esc(r.error || "Could not load meetings.") + "</p>"; return; }
    $("stCount").textContent = r.list.length;
    if (!r.list.length) { $("meetings").innerHTML = '<p class="muted small">No meetings yet. Create one above.</p>'; return; }
    $("meetings").innerHTML = r.list.map(m => {
      const left = Math.max(0, m.last + r.ttl - Date.now()), d = Math.floor(left / 864e5), h = Math.floor(left % 864e5 / 36e5);
      return `<article class="meet">
        <div class="meet-time">${d}d ${h}h<small>until expiry</small></div>
        <div class="meet-info"><b>${esc(m.code)}</b><span class="muted small">${m.mode === "ask" ? "Host admits each person" : "Anyone with link"} · created ${new Date(m.created).toLocaleDateString()}</span></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <a class="btn sm" href="meet.html?c=${esc(m.code)}">Start</a>
          <button class="btn o sm" data-copy="${esc(m.code)}">Copy</button>
          <button class="btn o sm danger-o" data-del="${esc(m.code)}">Delete</button>
        </div></article>`;
    }).join("");
  }
  load();

  $("meetings").addEventListener("click", async e => {
    const c = e.target.closest("[data-copy]"), d = e.target.closest("[data-del]");
    if (c) copy(base() + c.dataset.copy);
    if (d && confirm("Delete this meeting link?")) {
      const r = await api("meet_end", { code: d.dataset.del });
      toast(r.ok ? "Meeting deleted" : (r.error || "Could not delete")); load();
    }
  });

  async function copy(t) {
    try { await navigator.clipboard.writeText(t); toast("Link copied"); }
    catch (e) { toast("Copy failed. Select the link manually."); }
  }

  $("newBtn").addEventListener("click", async () => {
    const b = $("newBtn"); b.disabled = true; b.classList.add("loading");
    const r = await api("meet_create", { mode: $("modeSel").value });
    b.disabled = false; b.classList.remove("loading");
    if (!r.ok) { toast(r.error || "Could not create the meeting"); return; }
    lastCode = r.code;
    $("meetLink").textContent = base() + r.code;
    $("startBtn").href = "meet.html?c=" + r.code;
    $("ready").classList.remove("hidden");
    toast("Meeting created"); load();
  });
  $("copyBtn").addEventListener("click", () => copy(base() + lastCode));
  $("shareBtn").addEventListener("click", async () => {
    const url = base() + lastCode;
    if (navigator.share) { try { await navigator.share({ title: "Join my " + CONFIG.APP_NAME + " meeting", url }); } catch (e) {} }
    else copy(url);
  });

  function join() {
    const m = $("joinCode").value.trim().toLowerCase().match(CODE_RE);
    if (!m) { toast("Enter a valid code like abc-defg-hij"); $("joinCode").focus(); return; }
    location.href = "meet.html?c=" + m[0];
  }
  $("joinBtn").addEventListener("click", join);
  $("joinCode").addEventListener("keydown", e => { if (e.key === "Enter") join(); });

  /* ---------- profile menu + logout ---------- */
  $("profileBtn").addEventListener("click", e => { e.stopPropagation(); $("profileMenu").classList.toggle("hidden"); });
  document.addEventListener("click", e => { if (!e.target.closest(".profile")) $("profileMenu").classList.add("hidden"); });
  $("logoutBtn").addEventListener("click", async () => {
    await api("logout");
    localStorage.removeItem("itf_token");
    location.replace("index.html");
  });
})();
