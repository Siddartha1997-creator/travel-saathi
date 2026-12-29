import * as webpush from "jsr:@negrel/webpush";
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input + "=".repeat((4 - (input.length % 4)) % 4);
  const base64 = padded.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

let cachedAppServer: webpush.ApplicationServer | null = null;

async function getAppServer(): Promise<webpush.ApplicationServer | null> {
  if (cachedAppServer) return cachedAppServer;

  const subject = Deno.env.get("VAPID_SUBJECT") || "mailto:support@travelsaathi.app";
  const keysJson = Deno.env.get("VAPID_KEYS_JSON")?.trim();
  const rawPub = Deno.env.get("VAPID_PUBLIC_KEY")?.trim();
  const rawPriv = Deno.env.get("VAPID_PRIVATE_KEY")?.trim();

  let exportedKeys: webpush.ExportedVapidKeys | null = null;

  if (keysJson) {
    try {
      exportedKeys = JSON.parse(keysJson) as webpush.ExportedVapidKeys;
    } catch (error) {
      console.error("Invalid VAPID_KEYS_JSON:", error instanceof Error ? error.message : String(error));
      return null;
    }
  } else if (rawPub && rawPriv) {
    const pubBytes = base64UrlToBytes(rawPub);
    if (pubBytes.length !== 65 || pubBytes[0] !== 0x04) {
      console.error("VAPID_PUBLIC_KEY must be a 65-byte uncompressed P-256 base64url key.");
      return null;
    }
    const x = bytesToBase64Url(pubBytes.slice(1, 33));
    const y = bytesToBase64Url(pubBytes.slice(33, 65));
    exportedKeys = {
      publicKey: { kty: "EC", crv: "P-256", x, y, ext: true, key_ops: [] },
      privateKey: { kty: "EC", crv: "P-256", x, y, d: rawPriv, ext: true, key_ops: ["sign"] },
    };
  }

  if (!exportedKeys) return null;

  const vapidKeys = await webpush.importVapidKeys(exportedKeys, { extractable: false });
  cachedAppServer = await webpush.ApplicationServer.new({
    contactInformation: subject,
    vapidKeys,
  });
  return cachedAppServer;
}

export function isVapidConfigured(): boolean {
  return Boolean(
    Deno.env.get("VAPID_KEYS_JSON")?.trim() ||
      (Deno.env.get("VAPID_PUBLIC_KEY")?.trim() && Deno.env.get("VAPID_PRIVATE_KEY")?.trim()),
  );
}

export async function sendPushToUser(
  supabase: SupabaseClient,
  userId: string,
  payload: PushPayload,
): Promise<void> {
  if (!isVapidConfigured()) return;

  let appServer: webpush.ApplicationServer | null = null;
  try {
    appServer = await getAppServer();
  } catch (error) {
    console.error("Could not initialize VAPID app server:", error instanceof Error ? error.message : String(error));
    return;
  }
  if (!appServer) return;

  const { data: subs, error } = await supabase
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("user_id", userId);

  if (error || !subs || subs.length === 0) return;

  const messageText = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url || "/?view=messages",
    tag: payload.tag || "travel-saathi-message",
  });

  await Promise.allSettled(
    subs.map(async (row) => {
      try {
        const subscriber = appServer!.subscribe({
          endpoint: String(row.endpoint),
          keys: {
            p256dh: String(row.p256dh),
            auth: String(row.auth),
          },
        });
        await subscriber.pushTextMessage(messageText, {});
      } catch (pushError) {
        const isGone =
          pushError instanceof webpush.PushMessageError &&
          (pushError.isGone() || pushError.response.status === 404 || pushError.response.status === 410);
        if (isGone) {
          await supabase.from("push_subscriptions").delete().eq("id", row.id);
        } else {
          console.warn(
            "Web push send failed:",
            pushError instanceof Error ? pushError.message : String(pushError),
          );
        }
      }
    }),
  );
}
