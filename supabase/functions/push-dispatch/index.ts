import { errorMessage, jsonResponse } from "../_shared/http.ts";
import { callRpc } from "../_shared/supabase-rest.ts";

interface ClaimedPush {
  action_path: string | null;
  attempts: number;
  body: string;
  delivery_id: string;
  expo_token: string;
  notification_type: string;
  request_id: string | null;
  title: string;
  token_enabled: boolean;
  token_id: string;
}

interface ExpoPushTicket {
  status: "ok" | "error";
  id?: string;
  message?: string;
  details?: {
    error?: string;
  };
}

function requiredEnvironment(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`${name} is not configured`);
  return value;
}

function isAuthorised(request: Request) {
  const serviceRole = requiredEnvironment("SUPABASE_SERVICE_ROLE_KEY");
  const bearer = request.headers.get("Authorization")?.replace(/^Bearer /, "");
  const cronSecret = Deno.env.get("PUSH_DISPATCH_SECRET");
  const suppliedCronSecret = request.headers.get("x-onya-push-secret");
  return bearer === serviceRole ||
    Boolean(cronSecret && suppliedCronSecret === cronSecret);
}

async function updateDelivery(
  deliveryId: string,
  body: Record<string, unknown>,
) {
  const supabaseUrl = requiredEnvironment("SUPABASE_URL");
  const serviceRole = requiredEnvironment("SUPABASE_SERVICE_ROLE_KEY");
  const response = await fetch(
    `${supabaseUrl}/rest/v1/notification_push_deliveries?id=eq.${deliveryId}`,
    {
      method: "PATCH",
      headers: {
        apikey: serviceRole,
        Authorization: `Bearer ${serviceRole}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify(body),
    },
  );
  if (!response.ok) {
    throw new Error(`Push delivery update failed (${response.status})`);
  }
}

async function disableToken(tokenId: string) {
  const supabaseUrl = requiredEnvironment("SUPABASE_URL");
  const serviceRole = requiredEnvironment("SUPABASE_SERVICE_ROLE_KEY");
  const response = await fetch(
    `${supabaseUrl}/rest/v1/device_push_tokens?id=eq.${tokenId}`,
    {
      method: "PATCH",
      headers: {
        apikey: serviceRole,
        Authorization: `Bearer ${serviceRole}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({ enabled: false }),
    },
  );
  if (!response.ok) {
    throw new Error(`Push token update failed (${response.status})`);
  }
}

function retryAt(attempts: number) {
  const delayMinutes = Math.min(60, 2 ** Math.max(0, attempts - 1));
  return new Date(Date.now() + delayMinutes * 60_000).toISOString();
}

Deno.serve(async (request) => {
  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  try {
    if (!isAuthorised(request)) {
      return jsonResponse({ error: "Not authorised" }, 401);
    }

    const deliveries = await callRpc<ClaimedPush[]>(
      "claim_notification_push_deliveries",
      { p_limit: 100 },
      { serviceRole: true },
    );
    const activeDeliveries = deliveries.filter((delivery) =>
      delivery.token_enabled
    );
    const cancelledDeliveries = deliveries.filter((delivery) =>
      !delivery.token_enabled
    );

    await Promise.all(
      cancelledDeliveries.map((delivery) =>
        updateDelivery(delivery.delivery_id, {
          provider_error: "Device token is disabled",
          state: "cancelled",
        })
      ),
    );

    if (activeDeliveries.length === 0) {
      return jsonResponse({
        claimed: deliveries.length,
        sent: 0,
      });
    }

    const headers: Record<string, string> = {
      Accept: "application/json",
      "Accept-Encoding": "gzip, deflate",
      "Content-Type": "application/json",
    };
    const expoAccessToken = Deno.env.get("EXPO_ACCESS_TOKEN");
    if (expoAccessToken) {
      headers.Authorization = `Bearer ${expoAccessToken}`;
    }

    const expoResponse = await fetch(
      "https://exp.host/--/api/v2/push/send",
      {
        method: "POST",
        headers,
        body: JSON.stringify(
          activeDeliveries.map((delivery) => ({
            body: delivery.body,
            data: {
              actionPath: delivery.action_path,
              notificationType: delivery.notification_type,
              requestId: delivery.request_id,
            },
            priority: "high",
            sound: "default",
            title: delivery.title,
            to: delivery.expo_token,
          })),
        ),
      },
    );

    if (!expoResponse.ok) {
      const providerMessage = await expoResponse.text();
      await Promise.all(
        activeDeliveries.map((delivery) =>
          updateDelivery(delivery.delivery_id, {
            next_attempt_at: retryAt(delivery.attempts),
            provider_error:
              `Expo request failed (${expoResponse.status}): ${providerMessage}`
                .slice(
                  0,
                  1000,
                ),
            state: delivery.attempts >= 12 ? "failed" : "pending",
          })
        ),
      );
      return jsonResponse({ error: "Push provider request failed" }, 502);
    }

    const payload = await expoResponse.json() as {
      data?: ExpoPushTicket | ExpoPushTicket[];
    };
    const tickets = Array.isArray(payload.data)
      ? payload.data
      : payload.data
      ? [payload.data]
      : [];

    let sent = 0;
    let failed = 0;
    for (const [index, delivery] of activeDeliveries.entries()) {
      const ticket = tickets[index];
      if (ticket?.status === "ok") {
        sent += 1;
        await updateDelivery(delivery.delivery_id, {
          provider_error: null,
          provider_receipt_id: ticket.id ?? null,
          sent_at: new Date().toISOString(),
          state: "sent",
        });
        continue;
      }

      failed += 1;
      const providerError = ticket?.details?.error ??
        ticket?.message ??
        "Expo did not return a delivery ticket";
      const unregistered = ticket?.details?.error === "DeviceNotRegistered";
      if (unregistered) await disableToken(delivery.token_id);
      await updateDelivery(delivery.delivery_id, {
        next_attempt_at: retryAt(delivery.attempts),
        provider_error: providerError.slice(0, 1000),
        state: unregistered || delivery.attempts >= 12 ? "failed" : "pending",
      });
    }

    return jsonResponse({
      claimed: deliveries.length,
      failed,
      sent,
    });
  } catch (error) {
    return jsonResponse({ error: errorMessage(error) }, 400);
  }
});
