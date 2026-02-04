// script.js

function base64FromBytes(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64UrlEncodeBytes(bytes) {
  const b64 = base64FromBytes(bytes);
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlEncodeString(str) {
  const bytes = new TextEncoder().encode(str);
  return base64UrlEncodeBytes(bytes);
}

async function sha256Bytes(bytes) {
  const hashBuffer = await crypto.subtle.digest("SHA-256", bytes);
  return new Uint8Array(hashBuffer);
}

function randomBytes(count) {
  const b = new Uint8Array(count);
  crypto.getRandomValues(b);
  return b;
}

function buildIsoStringFromDateTimeLocal(value) {
  // value format: "YYYY-MM-DDTHH:MM" (local time)
  // Convert to Date in local timezone, then serialize to ISO8601 UTC.
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString(); // includes milliseconds and Z (UTC)
}

function setStatus(msg, isError = false) {
  const el = document.getElementById("status-text");
  el.textContent = msg || "";
  el.style.color = isError ? "#b00020" : "";
}

function setInfo(msg) {
  const infoP = document.querySelector("#info p");
  if (infoP) infoP.textContent = msg || "";
}

async function generatePayload() {
  setStatus("");
  setInfo("");

  const claudeKey = document.getElementById("claude-key").value.trim();
  const openRouterKey = document.getElementById("openrouter-key").value.trim();
  const validFromRaw = document.getElementById("valid-from").value;
  const expiresAtRaw = document.getElementById("expires-at").value;
  const password = document.getElementById("password-field").value;
  const passwordHint = document.getElementById("password-hint").value.trim();

  const payloadDisplay = document.getElementById("payload-display");
  const qrImg = document.getElementById("keys-qr");

  payloadDisplay.textContent = "Processing...";
  qrImg.removeAttribute("src");

  if (!claudeKey || !openRouterKey) {
    setStatus("Both API keys are required.", true);
    payloadDisplay.textContent = "Missing required fields.";
    return;
  }
  if (!password) {
    setStatus("Password is required.", true);
    payloadDisplay.textContent = "Missing password.";
    return;
  }

  const validFromISO = buildIsoStringFromDateTimeLocal(validFromRaw);
  const expiresAtISO = buildIsoStringFromDateTimeLocal(expiresAtRaw);

  if (!validFromISO || !expiresAtISO) {
    setStatus("Valid From and Expires At must be set.", true);
    payloadDisplay.textContent = "Invalid date/time fields.";
    return;
  }

  const validFromDate = new Date(validFromISO);
  const expiresAtDate = new Date(expiresAtISO);

  if (expiresAtDate < validFromDate) {
    setStatus("Expires At must be after Valid From.", true);
    payloadDisplay.textContent = "Date window invalid.";
    return;
  }

  // Password gate: salt + SHA256(salt || passwordUtf8)
  const salt = randomBytes(16);
  const passwordBytes = new TextEncoder().encode(password);

  const combined = new Uint8Array(salt.length + passwordBytes.length);
  combined.set(salt, 0);
  combined.set(passwordBytes, salt.length);

  const hash = await sha256Bytes(combined);

  const payloadObj = {
    payloadVersion: "1",
    claudeApiKey: claudeKey,
    openRouterApiKey: openRouterKey,
    validFrom: validFromISO,
    expiresAt: expiresAtISO,
    passwordSalt: base64UrlEncodeBytes(salt),
    passwordHash: base64UrlEncodeBytes(hash),
  };

  if (passwordHint) {
    payloadObj.passwordHint = passwordHint;
  }

  const json = JSON.stringify(payloadObj);
  const encoded = base64UrlEncodeString(json);
  const finalString = `PPKEYS:v1:${encoded}`;

  payloadDisplay.textContent = finalString;

  // Generate QR image using external API (no new deps)
  const qrURL = "https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=" + encodeURIComponent(finalString);
  qrImg.src = qrURL;

  setStatus("QR generated.");
  setInfo(`validFrom=${validFromISO}  expiresAt=${expiresAtISO}`);
}

function setDefaults() {
  const now = new Date();

  // Default Valid From = now rounded to nearest minute
  now.setSeconds(0, 0);

  const expires = new Date(now);
  expires.setMonth(expires.getMonth() + 1);

  // Convert to datetime-local value (YYYY-MM-DDTHH:MM) in local time
  const toLocalInput = (d) => {
    const pad = (n) => String(n).padStart(2, "0");
    const yyyy = d.getFullYear();
    const mm = pad(d.getMonth() + 1);
    const dd = pad(d.getDate());
    const hh = pad(d.getHours());
    const mi = pad(d.getMinutes());
    return `${yyyy}-${mm}-${dd}T${hh}:${mi}`;
  };

  document.getElementById("valid-from").value = toLocalInput(now);
  document.getElementById("expires-at").value = toLocalInput(expires);
}

document.addEventListener("DOMContentLoaded", () => {
  setDefaults();

  document.getElementById("generate-btn").addEventListener("click", () => {
    generatePayload().catch((e) => {
      console.error(e);
      setStatus("Failed to generate payload.", true);
      document.getElementById("payload-display").textContent = "Error.";
    });
  });
});
