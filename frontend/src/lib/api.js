const DEFAULT_API_BASE_URL = "https://seive-w41e.vercel.app";
const SESSION_STORAGE_KEY = "seive_session";

function resolveApiBaseUrl() {
  const envUrl =
    (typeof import.meta !== "undefined" &&
      import.meta.env &&
      (import.meta.env.VITE_API_URL ||
        import.meta.env.VITE_API_BASE_URL ||
        import.meta.env.VITE_BACKEND_URL)) ||
    "";
  const chosen = String(envUrl || DEFAULT_API_BASE_URL).trim();
  return chosen.replace(/\/+$/, "");
}

const API_BASE_URL = resolveApiBaseUrl();

export function buildApiUrl(path = "") {
  const cleanPath = String(path || "").trim().replace(/^\/+/, "");
  return cleanPath ? `${API_BASE_URL}/${cleanPath}` : API_BASE_URL;
}

export function saveSession(sessionData) {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify(sessionData ?? null)
    );
  } catch {}
}

export const setSession = saveSession;

export function getSession() {
  if (typeof window === "undefined" || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearSession() {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {}
}

export async function apiFetch(path, options = {}, timeoutMs = 60000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const url = buildApiUrl(path);
  const session = getSession();
  const token = session?.access_token || session?.token || null;

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        ...(options.body && !(options.body instanceof FormData)
          ? { "Content-Type": "application/json" }
          : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {}),
      },
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      throw new Error(
        `HTTP ${response.status} on ${url}: ${errorText || response.statusText}`
      );
    }

    if (response.status === 204) {
      return null;
    }

    const contentType = response.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      return await response.json();
    }

    return await response.text();
  } catch (err) {
    if (err?.name === "AbortError") {
      throw new Error(
        `Request to ${url} timed out after ${Math.round(timeoutMs / 1000)}s`
      );
    }
    if (err instanceof Error && err.message.startsWith("HTTP ")) {
      throw err;
    }
    throw new Error(`Network error calling ${url}: ${err?.message || err}`);
  } finally {
    clearTimeout(timer);
  }
}