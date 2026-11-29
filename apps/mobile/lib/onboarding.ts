import type { ImagePickerAsset } from "expo-image-picker";

import { saveMyCarrierFocuses, type CarrierFocus } from "./carrierProfile";
import type { VehicleType } from "./marketplace";
import { requireSupabase } from "./supabase";

export type AccountKind = "customer" | "carrier" | "business";

export const LOCAL_TEST_PHONE = "0400 000 000";
export const LOCAL_TEST_PHONE_E164 = "+61400000000";
export const LOCAL_TEST_PHONE_CODE = "123456";

export interface OnboardingStatus {
  completed: boolean;
  phone: string | null;
  phone_verified: boolean;
  profile: {
    full_name: string;
    home_town: string;
    postcode: string;
    profile_photo_path: string | null;
  };
  roles: Array<"customer" | "carrier" | "administrator">;
}

export interface CompleteOnboardingInput {
  accountKind: AccountKind;
  fullName: string;
  homeTown: string;
  postcode: string;
  profilePhotoPath: string;
  policiesAccepted: boolean;
  licenceState?: string;
  licenceExpiry?: string;
  vehicleType?: VehicleType;
  vehicleDescription?: string;
  registrationNumber?: string;
  refrigerated?: boolean;
  businessName?: string;
  abn?: string;
  carrierFocuses?: CarrierFocus[];
}

export async function getOnboardingStatus(): Promise<OnboardingStatus> {
  const { data, error } = await requireSupabase().rpc(
    "get_my_onboarding_status",
  );
  if (error) throw error;
  if (!data) throw new Error("Account profile was not returned");
  return data as OnboardingStatus;
}

export async function sendPhoneVerificationCode(
  phone: string,
  options?: { useLocalTestPhone?: boolean },
) {
  const formattedPhone = options?.useLocalTestPhone
    ? LOCAL_TEST_PHONE_E164
    : normaliseAustralianPhone(phone);
  const { error } = await requireSupabase().auth.updateUser({
    phone: formattedPhone,
  });
  if (error) throw error;
  return formattedPhone;
}

export async function verifyPhoneVerificationCode(
  phone: string,
  token: string,
) {
  const formattedPhone = normaliseAustralianPhone(phone);
  const { error } = await requireSupabase().auth.verifyOtp({
    phone: formattedPhone,
    token: token.trim(),
    type: "phone_change",
  });
  if (error) throw error;
}

export async function uploadProfilePhoto(asset: ImagePickerAsset) {
  const supabase = requireSupabase();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError) throw userError;
  if (!user) throw new Error("Authentication required");

  const extension = imageExtension(asset);
  const path = `${user.id}/profile.${extension}`;
  const body = asset.file
    ? asset.file
    : asset.base64
      ? decodeBase64(asset.base64)
      : await fetch(asset.uri).then((response) => response.arrayBuffer());

  const { error } = await supabase.storage
    .from("profile-photos")
    .upload(path, body, {
      contentType: asset.mimeType ?? `image/${extension}`,
      upsert: true,
    });
  if (error) throw error;
  return path;
}

export async function completeOnboarding(input: CompleteOnboardingInput) {
  const { data, error } = await requireSupabase().rpc(
    "complete_account_onboarding",
    {
      p_abn: input.abn?.trim() || null,
      p_account_kind: input.accountKind,
      p_business_name: input.businessName?.trim() || null,
      p_full_name: input.fullName.trim(),
      p_home_town: input.homeTown.trim(),
      p_licence_expiry: input.licenceExpiry || null,
      p_licence_state: input.licenceState?.trim() || null,
      p_policies_accepted: input.policiesAccepted,
      p_postcode: input.postcode.trim(),
      p_profile_photo_path: input.profilePhotoPath,
      p_refrigerated: input.refrigerated ?? false,
      p_registration_number: input.registrationNumber?.trim() || null,
      p_vehicle_description: input.vehicleDescription?.trim() || null,
      p_vehicle_type: input.vehicleType ?? null,
    },
  );
  if (error) throw error;
  if (input.accountKind === "carrier") {
    await saveMyCarrierFocuses(
      input.carrierFocuses?.length ? input.carrierFocuses : ["flexible"],
    );
  }
  return data as OnboardingStatus;
}

export function normaliseAustralianPhone(value: string) {
  const compact = value.replace(/[^\d+]/g, "");
  if (/^04\d{8}$/.test(compact)) return `+61${compact.slice(1)}`;
  if (/^\+614\d{8}$/.test(compact)) return compact;
  throw new Error("Enter an Australian mobile number, such as 0412 345 678");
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
