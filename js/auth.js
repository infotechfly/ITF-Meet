(function () {
  const $ = id => document.getElementById(id);
  const EYE = '<svg class="eye-on" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>' +
              '<svg class="eye-off hidden" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.9 17.9A10.9 10.9 0 0 1 12 20C5 20 1 12 1 12a18.6 18.6 0 0 1 5.1-5.9"/><path d="M9.9 4.2A10.7 10.7 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.2 3.2"/><path d="M14.1 14.1A3 3 0 1 1 9.9 9.9"/><path d="M1 1l22 22"/></svg>';
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const OTP_SECONDS = 300, RESEND_SECONDS = 30;
  const VIEWS = ["loginForm", "signupForm", "forgotForm", "codeForm", "resetForm"];
  const ERRS = ["err1", "err2", "err3", "err4", "err5"];
  const boxes = [...document.querySelectorAll("#otp input")];

  // mode: "auth" = login / sign-up code,  "reset" = forgot-password code
  let emailUsed = "", from = "login", mode = "auth", rtoken = "";
  let timer = null, expiresAt = 0, resendAt = 0, submitting = false;

  document.querySelectorAll(".yr").forEach(e => (e.textContent = new Date().getFullYear()));
  document.querySelectorAll(".pass-toggle").forEach(b => (b.innerHTML = EYE));

  // Already logged in? go straight to the dashboard
  (async function () {
    if (!localStorage.getItem("itf_token")) return;
    const r = await api("check");
    if (r.ok) location.replace("dashboard.html");
    else if (r.error === "unauthorized") localStorage.removeItem("itf_token");
  })();

  /* ---------- helpers ---------- */
  const loading = (btn, on) => { btn.disabled = on; btn.classList.toggle("loading", on); };
  function setMsg(id, text, ok) {
    const el = $(id);
    el.textContent = text || "";
    el.className = (ok ? "form-ok" : "form-error") + (id === "err2" ? " center" : "");
  }
  function show(view) {
    VIEWS.forEach(id => $(id).classList.toggle("hidden", id !== view));
    $("tabs").classList.toggle("hidden", view !== "loginForm" && view !== "signupForm");
    ERRS.forEach(id => setMsg(id, ""));
  }
  function selectTab(name) {
    from = name;
    document.querySelectorAll("#tabs button").forEach(x => x.classList.toggle("active", x.dataset.tab === name));
  }

  // Messages passed from other pages (e.g. logged out because of another device)
  (function () {
    const reason = new URLSearchParams(location.search).get("reason");
    if (!reason) return;
    if (reason === "deleted") setMsg("err1", "Your account has been deleted.", true);
    history.replaceState(null, "", location.pathname);
  })();

  /* ---------- Login / Sign Up tabs ---------- */
  document.querySelectorAll("#tabs button").forEach(b =>
    b.addEventListener("click", () => {
      selectTab(b.dataset.tab);
      show(from === "login" ? "loginForm" : "signupForm");
    })
  );

  /* ---------- show / hide password ---------- */
  document.querySelectorAll(".pass-toggle").forEach(btn =>
    btn.addEventListener("click", () => {
      const input = $(btn.dataset.target);
      const reveal = input.type === "password";
      input.type = reveal ? "text" : "password";
      btn.querySelector(".eye-on").classList.toggle("hidden", reveal);
      btn.querySelector(".eye-off").classList.toggle("hidden", !reveal);
      btn.setAttribute("aria-label", reveal ? "Hide password" : "Show password");
      input.focus();
    })
  );
  function resetEyes() {
    document.querySelectorAll(".pass-toggle").forEach(btn => {
      $(btn.dataset.target).type = "password";
      btn.querySelector(".eye-on").classList.remove("hidden");
      btn.querySelector(".eye-off").classList.add("hidden");
    });
  }

  /* ---------- password strength ---------- */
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
  bindStrength("suPass", "strength", "strengthTxt");
  bindStrength("rsPass", "strength2", "strengthTxt2");

  /* ---------- Login ---------- */
  $("loginForm").addEventListener("submit", async e => {
    e.preventDefault();
    setMsg("err1", "");
    const email = $("email").value.trim(), password = $("password").value;
    if (!EMAIL_RE.test(email)) { setMsg("err1", "Enter a valid email address."); return; }
    if (!password) { setMsg("err1", "Enter your password."); return; }
    loading($("loginBtn"), true);
    const r = await api("login", { email, password });
    loading($("loginBtn"), false);
    if (!r.ok) { setMsg("err1", r.error || "Login failed."); return; }
    emailUsed = email;
    mode = "auth";
    openOtp();
  });

  /* ---------- Sign Up ---------- */
  $("signupForm").addEventListener("submit", async e => {
    e.preventDefault();
    setMsg("err3", "");
    const name = $("suName").value.trim(), email = $("suEmail").value.trim(), password = $("suPass").value;
    if (name.length < 2) { setMsg("err3", "Please enter your full name."); return; }
    if (!EMAIL_RE.test(email)) { setMsg("err3", "Enter a valid email address."); return; }
    if (password.length < 8) { setMsg("err3", "Password must be at least 8 characters."); return; }
    loading($("signupBtn"), true);
    const r = await api("signup", { name, email, password });
    loading($("signupBtn"), false);
    if (!r.ok) { setMsg("err3", r.error || "Sign up failed."); return; }
    emailUsed = email;
    mode = "auth";
    openOtp();
  });

  /* ---------- Forgot password ---------- */
  $("forgotLink").addEventListener("click", () => {
    show("forgotForm");
    $("fpEmail").value = $("email").value.trim();
    $("fpEmail").focus();
  });
  $("forgotBack").addEventListener("click", () => { selectTab("login"); show("loginForm"); });
  $("resetBack").addEventListener("click", () => {
    rtoken = "";
    $("rsPass").value = ""; $("rsPass2").value = "";
    $("rsPass").dispatchEvent(new Event("input"));
    resetEyes();
    selectTab("login");
    show("loginForm");
  });

  $("forgotForm").addEventListener("submit", async e => {
    e.preventDefault();
    setMsg("err4", "");
    const email = $("fpEmail").value.trim();
    if (!EMAIL_RE.test(email)) { setMsg("err4", "Enter a valid email address."); return; }
    loading($("forgotBtn"), true);
    const r = await api("forgot", { email });
    loading($("forgotBtn"), false);
    if (!r.ok) { setMsg("err4", r.error || "Could not send the code."); return; }
    emailUsed = email;
    mode = "reset";
    openOtp();
  });

  $("resetForm").addEventListener("submit", async e => {
    e.preventDefault();
    setMsg("err5", "");
    const p1 = $("rsPass").value, p2 = $("rsPass2").value;
    if (p1.length < 8) { setMsg("err5", "Password must be at least 8 characters."); return; }
    if (p1 !== p2) { setMsg("err5", "Passwords do not match."); return; }
    loading($("resetBtn"), true);
    const r = await api("reset", { rtoken, password: p1 });
    loading($("resetBtn"), false);
    if (!r.ok) { setMsg("err5", r.error || "Could not update the password."); return; }

    rtoken = "";
    $("rsPass").value = ""; $("rsPass2").value = "";
    $("rsPass").dispatchEvent(new Event("input"));
    resetEyes();
    selectTab("login");
    show("loginForm");
    $("email").value = emailUsed;
    $("password").value = "";
    setMsg("err1", "Password updated! Login with your new password.", true);
    $("password").focus();
  });

  /* ---------- OTP screen ---------- */
  function openOtp() {
    $("sentTo").textContent = emailUsed;
    clearBoxes();
    show("codeForm");
    boxes[0].focus();
    startTimers();
  }

  function clearBoxes() {
    boxes.forEach(b => { b.value = ""; b.classList.remove("filled"); });
    $("otp").classList.remove("err");
  }
  const getCode = () => boxes.map(b => b.value).join("");

  boxes.forEach((box, i) => {
    box.addEventListener("input", () => {
      box.value = box.value.replace(/[^A-Za-z0-9]/g, "").slice(-1);
      box.classList.toggle("filled", !!box.value);
      $("otp").classList.remove("err");
      if (box.value && i < boxes.length - 1) boxes[i + 1].focus();
      if (getCode().length === 6) verify();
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
      if (digits.length === 6) verify();
    });
  });

  async function verify() {
    if (submitting) return;
    const code = getCode();
    setMsg("err2", "");
    if (code.length < 6) { setMsg("err2", "Enter the 6-character code."); return; }
    if (Date.now() > expiresAt) { setMsg("err2", "This code has expired. Please resend a new one."); return; }
    submitting = true;
    loading($("verifyBtn"), true);
    const r = mode === "reset"
      ? await api("forgot_verify", { email: emailUsed, code })
      : await api("verify", { email: emailUsed, code });
    loading($("verifyBtn"), false);
    submitting = false;
    if (!r.ok) {
      setMsg("err2", r.error || "Invalid code.");
      $("otp").classList.add("err");
      setTimeout(() => { clearBoxes(); $("otp").classList.add("err"); boxes[0].focus(); }, 350);
      return;
    }
    clearInterval(timer);
    if (mode === "reset") {          // code ok -> choose a new password
      rtoken = r.rtoken;
      clearBoxes();
      show("resetForm");
      $("rsPass").focus();
      return;
    }
    localStorage.setItem("itf_token", r.token);
    location.replace("dashboard.html");
  }
  $("codeForm").addEventListener("submit", e => { e.preventDefault(); verify(); });

  /* ---------- timers: expiry + resend cooldown ---------- */
  function startTimers() {
    clearInterval(timer);
    expiresAt = Date.now() + OTP_SECONDS * 1000;
    resendAt = Date.now() + RESEND_SECONDS * 1000;
    tick();
    timer = setInterval(tick, 500);
  }
  function tick() {
    const left = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
    $("expiry").textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
    const wait = Math.max(0, Math.ceil((resendAt - Date.now()) / 1000));
    const rb = $("resendBtn");
    if (!rb.classList.contains("busy")) {
      rb.disabled = wait > 0;
      rb.textContent = wait > 0 ? `Resend in ${wait}s` : "Resend code";
    }
  }

  $("resendBtn").addEventListener("click", async () => {
    const rb = $("resendBtn");
    rb.classList.add("busy"); rb.disabled = true; rb.textContent = "Sending…";
    setMsg("err2", "");
    const r = await api("resend", { purpose: mode, email: emailUsed });
    rb.classList.remove("busy");
    if (!r.ok) {
      setMsg("err2", r.error || "Could not resend the code.");
      tick();
      return;
    }
    clearBoxes();
    boxes[0].focus();
    startTimers();
    setMsg("err2", "A new code has been sent to your email.", true);
  });

  /* ---------- Back ---------- */
  $("backBtn").addEventListener("click", () => {
    clearInterval(timer);
    clearBoxes();
    if (mode === "reset") { show("forgotForm"); return; }
    $("password").value = "";
    $("suPass").value = "";
    $("suPass").dispatchEvent(new Event("input"));
    resetEyes();
    show(from === "login" ? "loginForm" : "signupForm");
  });
})();
