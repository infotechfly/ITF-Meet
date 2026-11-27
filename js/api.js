const TOKEN_KEY = "itf_token";
const ON_LOGIN_PAGE = location.pathname.endsWith("index.html") || location.pathname.endsWith("/");

function goLogin() {
  localStorage.removeItem(TOKEN_KEY);
  location.replace("index.html");
}

async function api(action, data = {}) {
  const token = localStorage.getItem(TOKEN_KEY) || "";
  try {
    const res = await fetch(CONFIG.API_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" }, // avoids CORS preflight
      body: JSON.stringify({ action, token, ...data })
    });
    const json = await res.json();
    if (json.error === "unauthorized" && !ON_LOGIN_PAGE) goLogin();
    return json;
  } catch (err) {
    return { ok: false, error: "Network error. Check your internet connection and API URL." };
  }
}
/* Multi-device: the same account can stay logged in on many devices at once,
   so there is no "one device only" session ping any more. */
