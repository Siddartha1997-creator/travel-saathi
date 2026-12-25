const configuredUrl = import.meta.env.VITE_API_BASE_URL as string | undefined;

export const backendApiUrl = configuredUrl?.replace(/\/+$/, "") ?? "";
export const isBackendApiConfigured = Boolean(backendApiUrl);
