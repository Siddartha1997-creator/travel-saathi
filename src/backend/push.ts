import { backendApiUrl } from "./api";
import { getAccessToken } from "./auth";

const vapidPublicKey = (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined)?.trim() ?? "";

export const isWebPushSupported =
  typeof window !== "undefined" &&
  "serviceWorker" in navigator &&
  "PushManager" in window &&
  "Notification" in window &&
  Boolean(vapidPublicKey);

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputBuffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(outputBuffer);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function ensureServiceWorkerRegistration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration("/");
  if (existing) return existing;
  return navigator.serviceWorker.register("/sw.js");
}

export async function subscribeToPushNotifications(): Promise<{
  ok: boolean;
  reason?: string;
}> {
  if (!isWebPushSupported) {
    return {
      ok: false,
      reason: "Background push isn’t supported or VITE_VAPID_PUBLIC_KEY isn’t set yet.",
    };
  }
  if (!backendApiUrl) {
    return { ok: false, reason: "Connect the backend API to enable push notifications." };
  }

  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    return { ok: false, reason: "Notification permission was blocked." };
  }

  const registration = await ensureServiceWorkerRegistration();
  await navigator.serviceWorker.ready;

  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
    });
  }

  const token = await getAccessToken();
  if (!token) {
    return { ok: false, reason: "Please sign in to enable push notifications." };
  }

  const response = await fetch(`${backendApiUrl}/push`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ subscription: subscription.toJSON() }),
  });

  if (!response.ok) {
    const text = await response.text();
    return { ok: false, reason: text || `Could not save subscription (${response.status}).` };
  }
  return { ok: true };
}

export async function syncExistingPushSubscription(): Promise<void> {
  if (!isWebPushSupported || !backendApiUrl) return;
  if (Notification.permission !== "granted") return;
  try {
    const registration = await navigator.serviceWorker.getRegistration("/");
    const subscription = await registration?.pushManager.getSubscription();
    if (!subscription) return;
    const token = await getAccessToken();
    if (!token) return;
    await fetch(`${backendApiUrl}/push`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ subscription: subscription.toJSON() }),
    });
  } catch {
    // Ignore background sync failures.
  }
}
