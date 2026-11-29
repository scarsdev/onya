import type { ImagePickerAsset } from "expo-image-picker";

import { requireSupabase } from "./supabase";

export type DeliveryEvidenceStage = "pickup" | "waypoint" | "delivery";
export type DeliveryEvidenceType = "photo" | "signature" | "temperature";

export interface DeliveryEvidence {
  id: string;
  request_id: string;
  uploader_id: string;
  stage: DeliveryEvidenceStage;
  evidence_type: DeliveryEvidenceType;
  storage_path: string | null;
  temperature_c: number | null;
  waypoint_id: string | null;
  note: string | null;
  captured_at: string;
  created_at: string;
  signed_url: string | null;
}

type DeliveryEvidenceRow = Omit<DeliveryEvidence, "signed_url">;

export async function listDeliveryEvidence(
  requestId: string,
): Promise<DeliveryEvidence[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from("delivery_evidence")
    .select(
      "id,request_id,uploader_id,stage,evidence_type,storage_path,temperature_c,waypoint_id,note,captured_at,created_at",
    )
    .eq("request_id", requestId)
    .order("captured_at", { ascending: false });
  if (error) throw error;

  const rows = (data ?? []) as DeliveryEvidenceRow[];
  const photoPaths = rows.flatMap((row) =>
    row.storage_path ? [row.storage_path] : [],
  );
  const signedUrls = new Map<string, string>();

  if (photoPaths.length > 0) {
    const { data: signedData, error: signedError } = await supabase.storage
      .from("request-evidence")
      .createSignedUrls(photoPaths, 60 * 60);
    if (signedError) throw signedError;
    for (const item of signedData ?? []) {
      if (item.path && item.signedUrl) {
        signedUrls.set(item.path, item.signedUrl);
      }
    }
  }

  return rows.map((row) => ({
    ...row,
    signed_url: row.storage_path
      ? signedUrls.get(row.storage_path) ?? null
      : null,
  }));
}

export async function recordDeliveryTemperature(input: {
  note?: string;
  requestId: string;
  stage: "pickup" | "delivery";
  temperatureC: number;
}) {
  const { data, error } = await requireSupabase().rpc(
    "record_delivery_evidence",
    {
      p_evidence_type: "temperature",
      p_note: input.note?.trim() || null,
      p_request_id: input.requestId,
      p_stage: input.stage,
      p_storage_path: null,
      p_temperature_c: input.temperatureC,
    },
  );
  if (error) throw error;
  return data as DeliveryEvidenceRow;
}

export async function updateDeliveryEvidence(input: {
  evidenceId: string;
  note?: string;
  temperatureC?: number | null;
}) {
  const { data, error } = await requireSupabase().rpc(
    "update_delivery_evidence",
    {
      p_evidence_id: input.evidenceId,
      p_note: input.note?.trim() || null,
      p_temperature_c: input.temperatureC ?? null,
    },
  );
  if (error) throw error;
  return data as DeliveryEvidenceRow;
}

export async function removeDeliveryEvidence(evidence: DeliveryEvidence) {
  const supabase = requireSupabase();
  const { data, error } = await supabase.rpc("remove_delivery_evidence", {
    p_evidence_id: evidence.id,
  });
  if (error) throw error;

  if (evidence.storage_path) {
    const { error: storageError } = await supabase.storage
      .from("request-evidence")
      .remove([evidence.storage_path]);
    if (storageError) {
      // The proof record is already removed and its audit event retained. A
      // private orphaned file can be cleaned up by scheduled storage hygiene.
      console.warn("Evidence file cleanup failed", storageError);
    }
  }

  return data as DeliveryEvidenceRow;
}

export async function uploadDeliveryPhoto(input: {
  asset: ImagePickerAsset;
  note?: string;
  requestId: string;
  stage: DeliveryEvidenceStage;
}) {
  const supabase = requireSupabase();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError) throw userError;
  if (!user) throw new Error("Authentication required");

  const extension = imageExtension(input.asset);
  const path =
    `${user.id}/${input.requestId}/delivery/${input.stage}/` +
    `${Date.now()}.${extension}`;
  const body = input.asset.file
    ? input.asset.file
    : input.asset.base64
      ? decodeBase64(input.asset.base64)
      : await fetch(input.asset.uri).then((response) => response.arrayBuffer());

  const { error: uploadError } = await supabase.storage
    .from("request-evidence")
    .upload(path, body, {
      contentType: input.asset.mimeType ?? `image/${extension}`,
      upsert: false,
    });
  if (uploadError) throw uploadError;

  try {
    const { data, error } = await supabase.rpc("record_delivery_evidence", {
      p_evidence_type: "photo",
      p_note: input.note?.trim() || null,
      p_request_id: input.requestId,
      p_stage: input.stage,
      p_storage_path: path,
      p_temperature_c: null,
    });
    if (error) throw error;
    return data as DeliveryEvidenceRow;
  } catch (caught) {
    await supabase.storage.from("request-evidence").remove([path]);
    throw caught;
  }
}

export async function uploadDeliveryWaypointPhoto(input: {
  asset: ImagePickerAsset;
  note?: string;
  requestId: string;
  waypointId: string;
}) {
  const supabase = requireSupabase();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError) throw userError;
  if (!user) throw new Error("Authentication required");

  const extension = imageExtension(input.asset);
  const path =
    `${user.id}/${input.requestId}/delivery/waypoint/${input.waypointId}/` +
    `${Date.now()}.${extension}`;
  const body = input.asset.file
    ? input.asset.file
    : input.asset.base64
      ? decodeBase64(input.asset.base64)
      : await fetch(input.asset.uri).then((response) => response.arrayBuffer());

  const { error: uploadError } = await supabase.storage
    .from("request-evidence")
    .upload(path, body, {
      contentType: input.asset.mimeType ?? `image/${extension}`,
      upsert: false,
    });
  if (uploadError) throw uploadError;

  try {
    const { data, error } = await supabase.rpc(
      "record_delivery_waypoint_photo",
      {
        p_note: input.note?.trim() || null,
        p_request_id: input.requestId,
        p_storage_path: path,
        p_waypoint_id: input.waypointId,
      },
    );
    if (error) throw error;
    return data as DeliveryEvidenceRow;
  } catch (caught) {
    await supabase.storage.from("request-evidence").remove([path]);
    throw caught;
  }
}

export async function uploadDeliverySignature(input: {
  dataUrl: string;
  note?: string;
  recipientName: string;
  requestId: string;
}) {
  const supabase = requireSupabase();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError) throw userError;
  if (!user) throw new Error("Authentication required");

  const recipientName = input.recipientName.trim();
  if (recipientName.length < 2 || recipientName.length > 120) {
    throw new Error("Enter the recipient's name before saving the signature.");
  }
  const encoded = input.dataUrl.replace(/^data:image\/png;base64,/, "");
  if (!encoded || encoded === input.dataUrl) {
    throw new Error("The recipient signature could not be read.");
  }

  const path =
    `${user.id}/${input.requestId}/delivery/delivery/` +
    `${Date.now()}-signature.png`;
  const { error: uploadError } = await supabase.storage
    .from("request-evidence")
    .upload(path, decodeBase64(encoded), {
      contentType: "image/png",
      upsert: false,
    });
  if (uploadError) throw uploadError;

  try {
    const { data, error } = await supabase.rpc("record_delivery_signature", {
      p_note: [recipientName, input.note?.trim()].filter(Boolean).join(" · "),
      p_request_id: input.requestId,
      p_storage_path: path,
    });
    if (error) throw error;
    return data as DeliveryEvidenceRow;
  } catch (caught) {
    await supabase.storage.from("request-evidence").remove([path]);
    throw caught;
  }
}

function imageExtension(asset: ImagePickerAsset) {
  const fromName = asset.fileName?.split(".").pop()?.toLowerCase();
  if (fromName && ["jpg", "jpeg", "png", "webp"].includes(fromName)) {
    return fromName === "jpeg" ? "jpg" : fromName;
  }
  if (asset.mimeType === "image/png") return "png";
  if (asset.mimeType === "image/webp") return "webp";
  return "jpg";
}

function decodeBase64(value: string) {
  const binary = globalThis.atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes.buffer;
}
