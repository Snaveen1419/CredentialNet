const API_BASE = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

const TOKEN_KEY = "credentialnet_access_token";

export function getToken() {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function clearToken() {
  sessionStorage.removeItem(TOKEN_KEY);
}

async function request(path, options = {}) {
  const headers = new Headers(options.headers || {});
  const token = getToken();

  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    if (response.status === 401 && token) {
      clearToken();
      window.dispatchEvent(new Event("credentialnet:unauthorized"));
    }

    const message =
      typeof data.detail === "string"
        ? data.detail
        : data.message || `Request failed: ${response.status}`;

    throw new Error(message);
  }

  return data;
}

export const api = {
  login: async (email, password) => {
    const data = await request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });

    if (data.access_token) {
      sessionStorage.setItem(TOKEN_KEY, data.access_token);
    }

    return data;
  },

  me: () => request("/api/auth/me"),

  logout: () => clearToken(),

  health: () => request("/api/health"),

  // National Admin: User Management
  listAdminUsers: () => request("/api/admin/users"),

  createAdminUser: (payload) =>
    request("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  updateAdminUserStatus: (userId, isActive) =>
    request(`/api/admin/users/${encodeURIComponent(userId)}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: isActive }),
    }),


  listInstitutions: () => request("/api/institutions"),

  getInstitution: (id) =>
    request(`/api/institutions/${encodeURIComponent(id)}`),

  registerInstitution: (payload) =>
    request("/api/institutions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  updateInstitutionStatus: (id, status, reason = "") =>
    request(`/api/institutions/${encodeURIComponent(id)}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, reason }),
    }),

  getInstitutionHistory: (id) =>
    request(`/api/institutions/${encodeURIComponent(id)}/history`),

  listCredentials: () => request("/api/credentials"),

  listAuditLogs: () => request("/api/audit-logs"),

  getCredential: (id) =>
    request(`/api/credentials/${encodeURIComponent(id)}`),

  getCredentialHistory: (id) =>
    request(`/api/credentials/${encodeURIComponent(id)}/history`),

  issueCredential: (formData) =>
    request("/api/credentials/issue", {
      method: "POST",
      body: formData,
    }),

  verifyCredential: (formData) =>
    request("/api/credentials/verify", {
      method: "POST",
      body: formData,
    }),

  createCredentialQR: (id) =>
    request(`/api/credentials/${encodeURIComponent(id)}/qr`, {
      method: "POST",
    }),

  revokeCredentialQR: (id) =>
    request(`/api/credentials/${encodeURIComponent(id)}/qr/revoke`, {
      method: "POST",
    }),

  verifyPublicQR: (token) =>
    request(`/api/public/credentials/verify/${encodeURIComponent(token)}`),

  revokeCredential: (id, reason) => {
    const formData = new URLSearchParams();
    formData.append("reason", reason);

    return request(
      `/api/credentials/${encodeURIComponent(id)}/revoke`,
      {
        method: "POST",
        body: formData,
      }
    );
  },
};

export default api;
