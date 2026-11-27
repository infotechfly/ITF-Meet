(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const OTP_SECONDS = 300, RESEND_SECONDS = 30;
  const EYE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const EYE_OFF = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.9 17.9A10.9 10.9 0 0 1 12 20C5 20 1 12 1 12a18.6 18.6 0 0 1 5.1-5.9"/><path d="M9.9 4.2A10.7 10.7 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.2 3.2"/><path d="M14.1 14.1A3 3 0 1 1 9.9 9.9"/><path d="M1 1l22 22"/></svg>';

  if (!localStorage.getItem("itf_token")) { location.replace("index.html"); return; }
  document.querySelectorAll(".yr").forEach(e => (e.textContent = new Date().getFullYear()));

  let me = null;       // { name, email, created }
  let rtoken = "";     // reset token (after the forgot-password code is verified)

  /* ---------- helpers ---------- */
  const loading = (btn, on) => { btn.disabled = on; btn.classList.toggle("loading", on); };
  function setMsg(id, text, ok) {
    const el = $(id);
    el.textContent = text || "";
    el.className = (ok ? "form-ok" : "form-error") + (id === "mErr" ? " center" : "");
  }
  function toast(msg) {
    const t = $("toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2800);
  }

  document.querySelectorAll(".pass-toggle").forEach(btn => {
    btn.innerHTML = EYE;
    btn.addEventListener("click", () => {
      const input = $(btn.dataset.target);
      const reveal = input.type === "password";
      input.type = reveal ? "text" : "password";
      btn.innerHTML = reveal ? EYE_OFF : EYE;
      btn.setAttribute("aria-label", reveal ? "Hide password" : "Show password");
      input.focus();
    });
  });
  function resetEyes(scope) {
    (scope || document).querySelectorAll(".pass-toggle").forEach(btn => {
      $(btn.dataset.target).type = "password";
      btn.innerHTML = EYE;
    });
  }

  function bindStrength(inputId, barId, txtId) {
    $(inputId).addEventListener("input", () => {
      const v = $(inputId).value;
      let s = 0;
      if (v.length >= 8) s++;
      if (/[a-z]/.test(v) && /[A-Z]/.test(v)) s++;
      if (/\d/.test(v)) s++;
      if (/[^A-Za-z0-9]/.test(v) || v.length >= 14) s++;
      if (!v) s = 0;
      $(barId).dataset.s = s;
      [...$(barId).children].forEach((el, i) => el.classList.toggle("on", i < s));
      $(txtId).textContent = !v ? "Use 8+ characters with letters, numbers & symbols." : ["Too weak", "Weak", "Okay", "Good", "Strong"][s];
    });
  }
  bindStrength("ppNew", "strengthP", "strengthTxtP");
  bindStrength("mPass", "strengthM", "strengthTxtM");

  /* ---------- load + paint ---------- */
  function paint() {
    const letter = (me.name.trim()[0] || "?").toUpperCase();
    $("pName").textContent = me.name;
    $("pEmail").textContent = me.email;
    $("pAvatar").textContent = letter;
    $("profileBtn").textContent = letter;
    $("uName").textContent = me.name;
    $("uEmail").textContent = me.email;
    $("peCur").value = me.email;
    const d = new Date(me.created);
    $("pSince").textContent = isNaN(d) ? "" : "Member since " + d.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  }

  (async function () {
    const c = await api("check");
    if (!c.ok) { $("pName").textContent = c.error || "Could not connect to the server."; return; }
    me = { name: String(c.name || ""), email: String(c.email || ""), created: c.created };
    paint();
    $("pnName").value = me.name;
  })();

  /* ---------- Full name ---------- */
  $("nameForm").addEventListener("submit", async e => {
    e.preventDefault();
    setMsg("errName", "");
    if (!me) return;
    const name = $("pnName").value.trim();
    if (name.length < 2) { setMsg("errName", "Please enter your full name."); return; }
    if (name === me.name) { setMsg("errName", "That is already your name."); return; }
    loading($("nameBtn"), true);
    const r = await api("update_name", { name });
    loading($("nameBtn"), false);
    if (!r.ok) { setMsg("errName", r.error || "Could not update name."); return; }
    me.name = r.name;
    $("pnName").value = r.name;
    paint();
    toast("Name updated");
  });

  /* ---------- Email change (OTP goes to the NEW email) ---------- */
  $("emailForm").addEventListener("submit", async e => {
    e.preventDefault();
    setMsg("errEmail", "");
    if (!me) return;
    const newEmail = $("peNew").value.trim(), password = $("pePass").value;
    if (!EMAIL_RE.test(newEmail)) { setMsg("errEmail", "Enter a valid email address."); return; }
    if (newEmail.toLowerCase() === me.email) { setMsg("errEmail", "That is already your email address."); return; }
    if (!password) { setMsg("errEmail", "Enter your password to continue."); return; }
    loading($("emailBtn"), true);
    const r = await api("email_start", { newEmail, password });
    loading($("emailBtn"), false);
    if (!r.ok) { setMsg("errEmail", r.error || "Could not send the code."); return; }
    openOtp({
      title: "Verify new email",
      sub: "We sent a 6-character code to<br><b style=\"color:var(--tx)\">" + esc(r.email) + "</b>",
      verify: code => api("email_verify", { code }),
      resend: () => api("resend", { purpose: "chg" }),
      done: res => {
        me.email = res.email;
        paint();
        $("peNew").value = ""; $("pePass").value = "";
        resetEyes($("emailForm"));
        closeModal();
        toast("Email updated");
      }
    });
  });

  /* ---------- Change password (knows current password) ---------- */
  $("passForm").addEventListener("submit", async e => {
    e.preventDefault();
    setMsg("errPass", "");
    const cur = $("ppCur").value, p1 = $("ppNew").value, p2 = $("ppNew2").value;
    if (!cur) { setMsg("errPass", "Enter your current password."); return; }
    if (p1.length < 8) { setMsg("errPass", "New password must be at least 8 characters."); return; }
    if (p1 !== p2) { setMsg("errPass", "Passwords do not match."); return; }
    if (p1 === cur) { setMsg("errPass", "New password must be different from the current one."); return; }
    loading($("passBtn"), true);
    const r = await api("password_change", { current: cur, password: p1 });
    loading($("passBtn"), false);
    if (!r.ok) { setMsg("errPass", r.error || "Could not update password."); return; }
    $("ppCur").value = ""; $("ppNew").value = ""; $("ppNew2").value = "";
    $("ppNew").dispatchEvent(new Event("input"));
    resetEyes($("passForm"));
    toast("Password updated");
  });

  /* ---------- Forgot password (from profile): OTP -> new password ---------- */
  $("fpBtn").addEventListener("click", async () => {
    if (!me) return;
    setMsg("errPass", "");
    const b = $("fpBtn");
    b.disabled = true; b.textContent = "Sending code…";
    const r = await api("forgot", { email: me.email });
    b.disabled = false; b.textContent = "Forgot password?";
    if (!r.ok) { setMsg("errPass", r.error || "Could not send the code."); return; }
    openOtp({
      title: "Reset your password",
      sub: "We sent a 6-character code to<br><b style=\"color:var(--tx)\">" + esc(me.email) + "</b>",
      verify: code => api("forgot_verify", { email: me.email, code }),
      resend: () => api("resend", { purpose: "reset", email: me.email }),
      done: res => {
        rtoken = res.rtoken;
        $("mPass").value = ""; $("mPass2").value = "";
        $("mPass").dispatchEvent(new Event("input"));
        resetEyes($("mPw"));
        showPane("mPw");
        $("mPass").focus();
      }
    });
  });

  $("mPw").addEventListener("submit", async e => {
    e.preventDefault();
    setMsg("mPwErr", "");
    const p1 = $("mPass").value, p2 = $("mPass2").value;
    if (p1.length < 8) { setMsg("mPwErr", "Password must be at least 8 characters."); return; }
    if (p1 !== p2) { setMsg("mPwErr", "Passwords do not match."); return; }
    loading($("mPwBtn"), true);
    const r = await api("reset", { rtoken, password: p1 });
    loading($("mPwBtn"), false);
    if (!r.ok) { setMsg("mPwErr", r.error || "Could not update the password."); return; }
    rtoken = "";
    localStorage.removeItem("itf_token"); // a reset signs the account out everywhere
    closeModal();
    toast("Password updated. Please login again.");
    setTimeout(() => location.replace("index.html"), 1400);
  });

  /* ---------- Delete account ---------- */
  // The red button stays disabled until the password is typed AND the word DELETE is typed.
  const delReady = () => {
    $("mDelBtn").disabled = !($("mDelPass").value && $("mDelConfirm").value.trim() === "DELETE");
  };
  $("mDelPass").addEventListener("input", delReady);
  $("mDelConfirm").addEventListener("input", delReady);
  $("delBtn").addEventListener("click", () => {
    $("mDelPass").value = ""; $("mDelConfirm").value = "";
    resetEyes($("mDel"));
    openModal("mDel");
    delReady();
    $("mDelPass").focus();
  });
  $("mDelCancel").addEventListener("click", closeModal);
  $("mDel").addEventListener("submit", async e => {
    e.preventDefault();
    setMsg("mDelErr", "");
    const password = $("mDelPass").value, confirmText = $("mDelConfirm").value.trim();
    if (!password) { setMsg("mDelErr", "Enter your password."); return; }
    if (confirmText !== "DELETE") { setMsg("mDelErr", "Type DELETE (in capital letters) to confirm."); return; }
    loading($("mDelBtn"), true);
    $("mDelCancel").disabled = true;
    const r = await api("delete_account", { password, confirm: confirmText });
    $("mDelCancel").disabled = false;
    loading($("mDelBtn"), false);
    if (!r.ok) { setMsg("mDelErr", r.error || "Could not delete the account. Please try again."); delReady(); return; }
    localStorage.removeItem("itf_token");
    closeModal();
    toast("Your account has been deleted.");
    setTimeout(() => location.replace("index.html?reason=deleted"), 900);
  });

  /* ---------- Modal + OTP boxes ---------- */
  const PANES = ["mOtp", "mPw", "mDel"];
  const boxes = [];
  let otp = null, tmr = null, expAt = 0, rsAt = 0, busy = false;

  (function build() {
    for (let i = 0; i < 6; i++) {
      const b = document.createElement("input");
      b.inputMode = "text"; b.maxLength = 1;
      b.setAttribute("autocapitalize", "off"); b.setAttribute("autocorrect", "off"); b.spellcheck = false;
      b.setAttribute("aria-label", "Digit " + (i + 1));
      if (i === 0) b.autocomplete = "one-time-code";
      $("mBoxes").appendChild(b);
      boxes.push(b);
    }
  })();

  function showPane(id) {
    PANES.forEach(p => $(p).classList.toggle("hidden", p !== id));
    ["mErr", "mPwErr", "mDelErr"].forEach(m => setMsg(m, ""));
  }
  function openModal(pane) { $("modal").classList.remove("hidden"); showPane(pane); }
  function closeModal() {
    $("modal").classList.add("hidden");
    clearInterval(tmr);
    otp = null; rtoken = rtoken || "";
  }
  $("mClose").addEventListener("click", closeModal);
  $("modal").addEventListener("mousedown", e => { if (e.target === $("modal")) closeModal(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("modal").classList.contains("hidden")) closeModal(); });

  function clearBoxes() {
    boxes.forEach(b => { b.value = ""; b.classList.remove("filled"); });
    $("mBoxes").classList.remove("err");
  }
  const getCode = () => boxes.map(b => b.value).join("");

  function openOtp(cfg) {
    otp = cfg;
    $("mOtpTitle").textContent = cfg.title;
    $("mOtpSub").innerHTML = cfg.sub;
    clearBoxes();
    openModal("mOtp");
    boxes[0].focus();
    startTimers();
  }

  boxes.forEach((box, i) => {
    box.addEventListener("input", () => {
      box.value = box.value.replace(/[^A-Za-z0-9]/g, "").slice(-1);
      box.classList.toggle("filled", !!box.value);
      $("mBoxes").classList.remove("err");
      if (box.value && i < boxes.length - 1) boxes[i + 1].focus();
      if (getCode().length === 6) verifyOtp();
    });
    box.addEventListener("keydown", e => {
      if (e.key === "Backspace" && !box.value && i > 0) { boxes[i - 1].value = ""; boxes[i - 1].classList.remove("filled"); boxes[i - 1].focus(); }
      if (e.key === "ArrowLeft" && i > 0) boxes[i - 1].focus();
      if (e.key === "ArrowRight" && i < boxes.length - 1) boxes[i + 1].focus();
    });
    box.addEventListener("focus", () => box.select());
    box.addEventListener("paste", e => {
      e.preventDefault();
      const digits = (e.clipboardData || window.clipboardData).getData("text").replace(/[^A-Za-z0-9]/g, "").slice(0, 6);
      if (!digits) return;
      digits.split("").forEach((d, k) => { boxes[k].value = d; boxes[k].classList.add("filled"); });
      boxes[Math.min(digits.length, 5)].focus();
      if (digits.length === 6) verifyOtp();
    });
  });

  async function verifyOtp() {
    if (busy || !otp) return;
    const code = getCode();
    setMsg("mErr", "");
    if (code.length < 6) { setMsg("mErr", "Enter the 6-character code."); return; }
    if (Date.now() > expAt) { setMsg("mErr", "This code has expired. Please resend a new one."); return; }
    busy = true;
    loading($("mVerify"), true);
    const cfg = otp;
    const r = await cfg.verify(code);
    loading($("mVerify"), false);
    busy = false;
    if (!r.ok) {
      setMsg("mErr", r.error || "Invalid code.");
      $("mBoxes").classList.add("err");
      setTimeout(() => { clearBoxes(); $("mBoxes").classList.add("err"); boxes[0].focus(); }, 350);
      return;
    }
    clearInterval(tmr);
    cfg.done(r);
  }
  $("mOtp").addEventListener("submit", e => { e.preventDefault(); verifyOtp(); });

  function startTimers() {
    clearInterval(tmr);
    expAt = Date.now() + OTP_SECONDS * 1000;
    rsAt = Date.now() + RESEND_SECONDS * 1000;
    tick();
    tmr = setInterval(tick, 500);
  }
  function tick() {
    const left = Math.max(0, Math.ceil((expAt - Date.now()) / 1000));
    $("mExpiry").textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
    const wait = Math.max(0, Math.ceil((rsAt - Date.now()) / 1000));
    const rb = $("mResend");
    if (!rb.classList.contains("busy")) {
      rb.disabled = wait > 0;
      rb.textContent = wait > 0 ? `Resend in ${wait}s` : "Resend code";
    }
  }
  $("mResend").addEventListener("click", async () => {
    if (!otp) return;
    const rb = $("mResend");
    rb.classList.add("busy"); rb.disabled = true; rb.textContent = "Sending…";
    setMsg("mErr", "");
    const r = await otp.resend();
    rb.classList.remove("busy");
    if (!r.ok) { setMsg("mErr", r.error || "Could not resend the code."); tick(); return; }
    clearBoxes();
    boxes[0].focus();
    startTimers();
    setMsg("mErr", "A new code has been sent.", true);
  });

  /* ---------- profile menu + logout ---------- */
  $("profileBtn").addEventListener("click", e => { e.stopPropagation(); $("profileMenu").classList.toggle("hidden"); });
  document.addEventListener("click", e => { if (!e.target.closest(".profile")) $("profileMenu").classList.add("hidden"); });
  async function logout() {
    await api("logout");
    localStorage.removeItem("itf_token");
    location.replace("index.html");
  }
  $("logoutBtn").addEventListener("click", logout);
  $("logoutBtn2").addEventListener("click", logout);
})();
