import { auth } from "./firebase";

export type PickupLineStyle = "romantic" | "funny" | "smooth" | "flirty" | "ghanaian-pidgin";
export type PickupUsage = { used: number; limit: number; remaining: number; resetAt: string };
export type PickupAccess = { allowed: boolean; reason?: string; plan: string | null; expiresAt: string | null; freeUseAvailable: boolean };
type PickupResponse = { lines: string[] };
type PickupFollowUpResponse = { line: string; usage: PickupUsage };
type PickupUsageResponse = { usage: PickupUsage; access: PickupAccess };

const configuredApiBase = import.meta.env.VITE_PICKUP_API_URL?.trim().replace(/\/+$/, "");
const apiBase = configuredApiBase || (import.meta.env.PROD ? "https://justus-pickup-line-api.onrender.com" : "");

export class PickupLineApiError extends Error {
  constructor(message: string, readonly status: number, readonly usage?: PickupUsage) {
    super(message);
    this.name = "PickupLineApiError";
  }
}

async function request<T>(
  path: string,
  body?: Record<string, string | boolean | number>,
  refreshAuth = false,
  allowAnonymous = false,
  method?: "GET" | "POST" | "DELETE",
): Promise<T> {
  if (!apiBase) throw new Error("The JustUs API is not configured yet. Please try again later.");
  const user = auth?.currentUser;
  if (!user && !allowAnonymous) throw new Error("Sign in to continue.");
  if (refreshAuth && user) await user.reload();
  const token = user ? await user.getIdToken(refreshAuth) : "";
  let response: Response;
  try {
    response = await fetch(`${apiBase}${path}`, {
      method: method || (body ? "POST" : "GET"),
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(90_000),
    });
  } catch (reason) {
    if (reason instanceof DOMException && reason.name === "TimeoutError") {
      throw new Error("The pickup-line service is taking longer than expected to start. Please try again shortly.");
    }
    if (reason instanceof TypeError || reason instanceof DOMException && reason.name === "AbortError") {
      throw new Error("Could not connect to the pickup-line service. It may be waking after inactivity; please wait a moment and try again.");
    }
    throw reason;
  }
  const result = await response.json() as Partial<T> & { error?: string; usage?: PickupUsage };
  if (!response.ok) {
    throw new PickupLineApiError(result.error || "Could not reach the pickup-line service.", response.status, result.usage);
  }
  return result as T;
}

export function getPickupUsage() {
  return request<PickupUsageResponse>("/api/usage");
}

export function getPickupApi<T>(path: string, refreshAuth = false) {
  return request<T>(path, undefined, refreshAuth);
}

export function getPublicPickupApi<T>(path: string) {
  return request<T>(path, undefined, false, true);
}

export function deletePickupApi<T>(path: string, refreshAuth = false) {
  return request<T>(path, undefined, refreshAuth, false, "DELETE");
}

export function requestPickupApi<T>(path: string, body: Record<string, string | boolean | number>) {
  return request<T>(path, body);
}

export function requestPublicPickupApi<T>(path: string, body: Record<string, string | boolean | number>) {
  return request<T>(path, body, false, true);
}

export function generatePickupLines(style: PickupLineStyle, context: string) {
  return request<PickupResponse>("/api/generate", { style, context });
}

export function generatePickupFollowUp(style: PickupLineStyle, message: string, sentLine: string) {
  return request<PickupFollowUpResponse>("/api/follow-up", { style, message, sentLine });
}
