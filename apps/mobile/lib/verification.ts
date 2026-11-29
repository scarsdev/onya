import type { ImagePickerAsset } from "expo-image-picker";

import { requireSupabase } from "./supabase";

export type CarrierVerificationStatus =
  | "not_started"
  | "pending"
  | "verified"
  | "action_required";

export type VerificationDocumentType =
  | "identity"
  | "driver_licence"
  | "vehicle_insurance"
  | "cold_chain";

export type VerificationDocumentStatus =
  | "pending"
  | "approved"
  | "action_required"
  | "expired";

export interface CarrierVerification {
  carrier_id: string;
  status: CarrierVerificationStatus;
  submitted_at: string | null;
  verified_at: string | null;
  review_note: string | null;
  updated_at: string;
}

export interface VerificationDocument {
  id: string;
  carrier_id: string;
  document_type: VerificationDocumentType;
  status: VerificationDocumentStatus;
  storage_path: string;
  expires_on: string | null;
  review_note: string | null;
  uploaded_at: string;
  reviewed_at: string | null;
  updated_at: string;
}

export interface MyCarrierVerification {
  documents: VerificationDocument[];
  verification: CarrierVerification | null;
}

export async function getMyCarrierVerification(): Promise<MyCarrierVerification> {
  const supabase = requireSupabase();
  const [
    { data: verification, error: verificationError },
    { data: documents, error: documentsError },
  ] = await Promise.all([
    supabase.from("carrier_verifications").select("*").maybeSingle(),
    supabase
      .from("carrier_verification_documents")
      .select("*")
      .order("uploaded_at", { ascending: false }),
  ]);
  if (verificationError) throw verificationError;
  if (documentsError) throw documentsError;
  return {
    documents: (documents ?? []) as VerificationDocument[],
    verification: (verification as CarrierVerification | null) ?? null,
  };
}

export async function submitCarrierVerification() {
  const { data, error } = await requireSupabase().rpc(
    "submit_carrier_verification",
  );
  if (error) throw error;
  return data as CarrierVerification;
}

export async function uploadVerificationDocument(input: {
  asset: ImagePickerAsset;
  documentType: VerificationDocumentType;
  expiresOn?: string | null;
}) {
  const supabase = requireSupabase();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError) throw userError;
  if (!user) throw new Error("Authentication required");

  const { data: previousDocument, error: previousError } = await supabase
    .from("carrier_verification_documents")
    .select("storage_path")
    .eq("document_type", input.documentType)
    .maybeSingle();
  if (previousError) throw previousError;

  const extension = imageExtension(input.asset);
  const path =
    `${user.id}/${input.documentType}/` +
    `${Date.now()}.${extension}`;
  const body = input.asset.file
    ? input.asset.file
    : input.asset.base64
      ? decodeBase64(input.asset.base64)
      : await fetch(input.asset.uri).then((response) => response.arrayBuffer());

  const { error: uploadError } = await supabase.storage
    .from("carrier-verification")
    .upload(path, body, {
      contentType: input.asset.mimeType ?? `image/${extension}`,
      upsert: false,
    });
  if (uploadError) throw uploadError;

  try {
    const { data, error } = await supabase.rpc(
      "save_carrier_verification_document",
      {
        p_document_type: input.documentType,
        p_expires_on: input.expiresOn || null,
        p_storage_path: path,
      },
    );
    if (error) throw error;

    const oldPath = previousDocument?.storage_path;
    if (oldPath && oldPath !== path) {
      await supabase.storage.from("carrier-verification").remove([oldPath]);
    }
    return data as VerificationDocument;
  } catch (caught) {
    await supabase.storage.from("carrier-verification").remove([path]);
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
