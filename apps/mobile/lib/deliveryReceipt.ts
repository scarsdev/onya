import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";

import type { DeliveryEvidence } from "./deliveryEvidence";
import type { DeliveryWorkspace } from "./deliveries";

export async function shareDeliveryReceipt(
  workspace: DeliveryWorkspace,
  evidence: DeliveryEvidence[],
) {
  const html = receiptHtml(workspace, evidence);
  if (Platform.OS === "web") {
    const receiptWindow = globalThis.window?.open("", "_blank");
    if (!receiptWindow) {
      throw new Error("Allow pop-ups to open the delivery receipt.");
    }
    receiptWindow.document.write(html);
    receiptWindow.document.close();
    receiptWindow.focus();
    receiptWindow.print();
    return null;
  }

  const file = await Print.printToFileAsync({ html });
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error("Sharing is not available on this device.");
  }
  await Sharing.shareAsync(file.uri, {
    dialogTitle: `ONYA delivery receipt ${workspace.request_id.slice(0, 8)}`,
    mimeType: "application/pdf",
    UTI: "com.adobe.pdf",
  });
  return file.uri;
}

function receiptHtml(
  workspace: DeliveryWorkspace,
  evidence: DeliveryEvidence[],
) {
  const completedAt = evidence[0]?.captured_at ?? new Date().toISOString();
  const evidenceRows = evidence
    .map((item) => {
      const preview = item.signed_url
        ? `<img src="${escapeHtml(item.signed_url)}" alt="${
            escapeHtml(item.evidence_type)
          } evidence" />`
        : `<strong>${Number(item.temperature_c).toFixed(1)}°C</strong>`;
      return `<div class="evidence">
        ${preview}
        <div>
          <span>${escapeHtml(item.stage.toUpperCase())} · ${
            escapeHtml(item.evidence_type.toUpperCase())
          }</span>
          <p>${escapeHtml(item.note ?? "No condition note")}</p>
          <small>${escapeHtml(formatDate(item.captured_at))}</small>
        </div>
      </div>`;
    })
    .join("");

  return `<!doctype html>
  <html lang="en">
    <head>
      <meta charset="utf-8" />
      <title>ONYA delivery receipt</title>
      <style>
        @page { margin: 24mm; }
        * { box-sizing: border-box; }
        body { color: #08090d; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; margin: 0; }
        header { background: #1738ff; color: white; padding: 28px; }
        h1 { font-size: 38px; letter-spacing: -2px; margin: 0; }
        .kicker, dt, .evidence span { font-size: 11px; font-weight: 800; letter-spacing: 1.2px; text-transform: uppercase; }
        .status { background: #ff3b30; color: #08090d; display: inline-block; font-weight: 800; margin-top: 18px; padding: 7px 10px; }
        main { border: 2px solid #08090d; border-top: 0; padding: 24px; }
        h2 { border-bottom: 2px solid #08090d; font-size: 19px; padding-bottom: 8px; text-transform: uppercase; }
        dl { display: grid; gap: 14px; grid-template-columns: 1fr 1fr; }
        dd { font-size: 16px; font-weight: 700; margin: 4px 0 0; }
        .evidence { align-items: center; border-bottom: 1px solid #08090d; display: grid; gap: 16px; grid-template-columns: 120px 1fr; padding: 12px 0; }
        .evidence img { border: 1px solid #08090d; height: 82px; object-fit: contain; width: 120px; }
        .evidence p { margin: 5px 0; }
        footer { color: #5b5d68; font-size: 10px; line-height: 1.5; margin-top: 24px; }
      </style>
    </head>
    <body>
      <header>
        <div class="kicker">Regional delivery network</div>
        <h1>ONYA</h1>
        <div class="status">COMPLETED DELIVERY RECEIPT</div>
      </header>
      <main>
        <h2>${escapeHtml(workspace.item_name ?? "Delivery")}</h2>
        <dl>
          <div><dt>Request</dt><dd>${escapeHtml(workspace.request_id)}</dd></div>
          <div><dt>Completed</dt><dd>${escapeHtml(formatDate(completedAt))}</dd></div>
          <div><dt>Route</dt><dd>${escapeHtml(workspace.pickup_town)} → ${
            escapeHtml(workspace.destination_town)
          }</dd></div>
          <div><dt>Protected payment</dt><dd>${
            escapeHtml(money(workspace.assigned_amount_cents))
          } · ${escapeHtml(workspace.payment_state.toUpperCase())}</dd></div>
          <div><dt>Customer</dt><dd>${escapeHtml(workspace.customer_name)}</dd></div>
          <div><dt>Carrier</dt><dd>${escapeHtml(workspace.carrier_name)}</dd></div>
          <div><dt>Pickup</dt><dd>${escapeHtml(workspace.pickup_address_line)}</dd></div>
          <div><dt>Delivery</dt><dd>${escapeHtml(workspace.destination_address_line)}</dd></div>
        </dl>
        <h2>Handoff evidence</h2>
        ${evidenceRows || "<p>No evidence was attached to this receipt.</p>"}
        <footer>
          Generated locally by ONYA for the delivery participants. This receipt
          records the protected marketplace workflow and does not represent
          escrow or a tax invoice from the carrier.
        </footer>
      </main>
    </body>
  </html>`;
}

function escapeHtml(value: string) {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;",
      })[character] ?? character,
  );
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-AU", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function money(cents: number) {
  return new Intl.NumberFormat("en-AU", {
    currency: "AUD",
    style: "currency",
  }).format(cents / 100);
}
