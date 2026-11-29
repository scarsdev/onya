import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

const url = process.env.ONYA_TEST_SUPABASE_URL;
const anonKey = process.env.ONYA_TEST_SUPABASE_ANON_KEY;

const describeLocal = url && anonKey ? describe : describe.skip;
let completedRequestId: string | null = null;

function client() {
  if (!url || !anonKey) {
    throw new Error("Local Supabase test environment is not configured");
  }
  return createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

describeLocal("authenticated request workflow", () => {
  it("publishes a customer request and hides it from another user", async () => {
    const customer = client();
    const customerLogin = await customer.auth.signInWithPassword({
      email: "customer@demo.onya.local",
      password: "OnyaDemo2026!",
    });
    expect(customerLogin.error).toBeNull();

    const draft = await customer.rpc("save_request_item_draft", {
      p_request_id: null,
      p_name: "RLS test seafood order",
      p_description: "A seeded integration request",
      p_category: "seafood",
      p_quantity: 3,
      p_quantity_unit: "cartons",
      p_weight_kg: 24,
      p_declared_value_cents: 68000,
      p_fragile: false,
      p_temperature_controlled: true,
      p_minimum_temperature_c: 0,
      p_maximum_temperature_c: 5,
    });
    expect(draft.error).toBeNull();
    expect(draft.data).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );

    const photoPath = `${customerLogin.data.user?.id}/${draft.data}/item-proof.png`;
    const photoUpload = await customer.storage
      .from("request-evidence")
      .upload(photoPath, new Uint8Array([137, 80, 78, 71]), {
        contentType: "image/png",
      });
    expect(photoUpload.error).toBeNull();

    const attachedPhotos = await customer.rpc("attach_request_photos", {
      p_request_id: draft.data,
      p_paths: [photoPath],
    });
    expect(attachedPhotos.error).toBeNull();
    expect(attachedPhotos.data).toMatchObject({ photo_paths: [photoPath] });

    const pickup = new Date(Date.now() + 60 * 60 * 1000);
    const deadline = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const published = await customer.rpc("publish_owned_request", {
      p_request_id: draft.data,
      p_pickup_town: "Gold Coast",
      p_pickup_postcode: "4217",
      p_pickup_address_line: "18 Marine Parade",
      p_pickup_contact_name: "Coastal Seafood Supply",
      p_pickup_contact_phone: "0400 111 222",
      p_destination_town: "Murwillumbah",
      p_destination_postcode: "2484",
      p_destination_address_line: "42 Main Street",
      p_destination_contact_name: "Sarah Morgan",
      p_destination_contact_phone: "0400 333 444",
      p_earliest_pickup_at: pickup.toISOString(),
      p_delivery_deadline_at: deadline.toISOString(),
      p_bounty_cents: 8500,
      p_required_vehicle_type: "small_van",
      p_declaration_accepted: true,
    });
    expect(published.error).toBeNull();

    const ownedRequest = await customer
      .from("delivery_requests")
      .select("id,state,pickup_town,destination_town,delivery_items(name)")
      .eq("id", draft.data)
      .single();
    expect(ownedRequest.error).toBeNull();
    expect(ownedRequest.data).toMatchObject({
      id: draft.data,
      state: "open",
      pickup_town: "Gold Coast",
      destination_town: "Murwillumbah",
    });
    expect(ownedRequest.data?.delivery_items).toEqual([
      { name: "RLS test seafood order" },
    ]);

    const otherUser = client();
    const otherLogin = await otherUser.auth.signInWithPassword({
      email: "carrier@demo.onya.local",
      password: "OnyaDemo2026!",
    });
    expect(otherLogin.error).toBeNull();

    const seededMatches = await otherUser.rpc(
      "list_matching_requests_with_reputation",
      { p_trip_id: "30000000-0000-0000-0000-000000000001" },
    );
    expect(seededMatches.error).toBeNull();
    expect(seededMatches.data?.length).toBeGreaterThanOrEqual(7);
    expect(seededMatches.data?.map((match) => match.item_name)).toEqual(
      expect.arrayContaining([
        "Restaurant seafood order",
        "Bakery supply cartons",
        "Florist stock collection",
        "Butcher cold-box order",
        "Event hire equipment",
        "Hardware trade order",
      ]),
    );
    expect(seededMatches.data?.every(
      (match) => !("pickup_address" in match) && !("pickup_contact" in match),
    )).toBe(true);

    const hiddenRequest = await otherUser
      .from("delivery_requests")
      .select("id,pickup_address,destination_address,pickup_contact")
      .eq("id", draft.data);
    expect(hiddenRequest.error).toBeNull();
    expect(hiddenRequest.data).toEqual([]);

    const hiddenPhoto = await otherUser.storage
      .from("request-evidence")
      .download(photoPath);
    expect(hiddenPhoto.error).not.toBeNull();

    const tripStart = new Date(Date.now() + 2 * 60 * 60 * 1000);
    const tripEnd = new Date(Date.now() + 3 * 60 * 60 * 1000);
    const tripArrival = new Date(Date.now() + 5 * 60 * 60 * 1000);
    const trip = await otherUser.rpc("create_planned_trip", {
      p_origin_town: "Gold Coast",
      p_origin_postcode: "4217",
      p_destination_town: "Murwillumbah",
      p_destination_postcode: "2484",
      p_departure_window_start: tripStart.toISOString(),
      p_departure_window_end: tripEnd.toISOString(),
      p_expected_arrival_at: tripArrival.toISOString(),
      p_vehicle_type: "small_van",
      p_available_weight_kg: 120,
      p_refrigerated: true,
      p_maximum_detour_km: 15,
      p_accepted_categories: ["general", "groceries", "meat", "seafood", "other"],
    });
    expect(trip.error).toBeNull();

    const withdrawableOfferId = "40000000-0000-0000-0000-000000000001";

    const pendingOffers = await otherUser.rpc("list_my_pending_offers");
    expect(pendingOffers.error).toBeNull();
    if (
      pendingOffers.data?.some(
        (pendingOffer) => pendingOffer.offer_id === withdrawableOfferId,
      )
    ) {
      const withdrawal = await otherUser.rpc("withdraw_own_offer", {
        p_offer_id: withdrawableOfferId,
      });
      expect(withdrawal.error).toBeNull();
      expect(withdrawal.data).toMatchObject({ state: "withdrawn" });
    }

    const matches = await otherUser.rpc("list_matching_requests_with_reputation", {
      p_trip_id: trip.data,
    });
    expect(matches.error).toBeNull();
    expect(matches.data?.length).toBeGreaterThan(0);
    const createdMatch = matches.data?.find(
      (match) => match.request_id === draft.data,
    );
    expect(createdMatch).toMatchObject({
      request_id: draft.data,
      item_name: "RLS test seafood order",
      pickup_town: "Gold Coast",
      destination_town: "Murwillumbah",
      customer_name: "Sarah Morgan",
    });
    expect(createdMatch?.customer_rating).toBeGreaterThanOrEqual(4);
    expect(createdMatch?.customer_review_count).toBeGreaterThanOrEqual(2);
    expect(createdMatch).not.toHaveProperty("pickup_address");
    expect(createdMatch).not.toHaveProperty("pickup_contact");

    const targetedMatch = await otherUser.rpc(
      "get_matching_request_with_reputation",
      { p_request_id: draft.data, p_trip_id: trip.data },
    );
    expect(targetedMatch.error).toBeNull();
    expect(targetedMatch.data).toHaveLength(1);
    expect(targetedMatch.data?.[0]).toMatchObject({
      request_id: draft.data,
      item_name: "RLS test seafood order",
    });
    expect(targetedMatch.data?.[0]).not.toHaveProperty("pickup_address");

    const unavailableTarget = await otherUser.rpc(
      "get_matching_request_with_reputation",
      {
        p_request_id: "00000000-0000-0000-0000-000000000000",
        p_trip_id: trip.data,
      },
    );
    expect(unavailableTarget.error).toBeNull();
    expect(unavailableTarget.data).toEqual([]);

    const offer = await otherUser.rpc("submit_offer", {
      p_request_id: draft.data,
      p_trip_id: trip.data,
      p_amount_cents: 8200,
      p_message: "I can collect this on my morning run.",
      p_estimated_pickup_at: tripStart.toISOString(),
      p_estimated_delivery_at: tripArrival.toISOString(),
    });
    expect(offer.error).toBeNull();

    const customerOffers = await customer.rpc(
      "list_owned_request_offers_with_reputation",
      {
      p_request_id: draft.data,
      },
    );
    expect(customerOffers.error).toBeNull();
    expect(customerOffers.data).toHaveLength(1);
    expect(customerOffers.data?.[0]).toMatchObject({
      offer_id: offer.data,
      carrier_name: "Jade Wilson",
      amount_cents: 8200,
      offer_state: "pending",
    });
    expect(customerOffers.data?.[0].carrier_rating).toBeGreaterThanOrEqual(4);
    expect(customerOffers.data?.[0].carrier_review_count).toBeGreaterThanOrEqual(
      2,
    );

    const selection = await customer.rpc("select_owned_request_offer", {
      p_request_id: draft.data,
      p_offer_id: offer.data,
    });
    expect(selection.error).toBeNull();
    expect(selection.data).toMatchObject({ id: draft.data, state: "offer_selected" });

    const acceptedOffer = await customer
      .from("offers")
      .select("state")
      .eq("id", offer.data)
      .single();
    expect(acceptedOffer.error).toBeNull();
    expect(acceptedOffer.data).toEqual({ state: "accepted" });

    const payment = await customer.rpc("complete_development_payment", {
      p_request_id: draft.data,
    });
    expect(payment.error).toBeNull();
    expect(payment.data).toMatchObject({ state: "accepted" });

    const customerWorkspace = await customer.rpc("get_delivery_workspace", {
      p_request_id: draft.data,
    });
    expect(customerWorkspace.error).toBeNull();
    expect(customerWorkspace.data?.[0]).toMatchObject({
      request_id: draft.data,
      delivery_state: "accepted",
      my_role: "customer",
      counterpart_name: "Jade Wilson",
      pickup_address_line: "18 Marine Parade",
      destination_address_line: "42 Main Street",
      payment_state: "authorised",
      assigned_amount_cents: 8200,
      platform_fee_cents: 820,
      carrier_earning_cents: 7380,
    });

    const assignedPhoto = await otherUser.storage
      .from("request-evidence")
      .download(photoPath);
    expect(assignedPhoto.error).toBeNull();
    expect((await assignedPhoto.data?.arrayBuffer())?.byteLength).toBe(4);

    const carrierDeliveries = await otherUser.rpc("list_my_deliveries");
    expect(carrierDeliveries.error).toBeNull();
    expect(carrierDeliveries.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          request_id: draft.data,
          delivery_state: "accepted",
          my_role: "carrier",
          counterpart_name: "Sarah Morgan",
        }),
      ]),
    );

    const ready = await customer.rpc("advance_delivery", {
      p_request_id: draft.data,
      p_action: "mark_ready",
      p_pin: null,
    });
    expect(ready.error).toBeNull();
    expect(ready.data).toMatchObject({ state: "ready_for_pickup" });

    const pickupCode = await customer.rpc("get_delivery_handoff_code", {
      p_request_id: draft.data,
      p_stage: "pickup",
    });
    expect(pickupCode.error).toBeNull();
    expect(pickupCode.data).toMatch(/^\d{6}$/);

    const wrongPickupPin = await otherUser.rpc("advance_delivery", {
      p_request_id: draft.data,
      p_action: "verify_pickup",
      p_pin: "000000",
    });
    expect(wrongPickupPin.error?.message).toContain("Pickup code is incorrect");

    const pickupEvidencePath =
      `${otherLogin.data.user?.id}/${draft.data}/delivery/pickup/` +
      `integration-${Date.now()}.png`;
    const pickupEvidenceUpload = await otherUser.storage
      .from("request-evidence")
      .upload(pickupEvidencePath, new Uint8Array([137, 80, 78, 71]), {
        contentType: "image/png",
      });
    expect(pickupEvidenceUpload.error).toBeNull();
    const pickupEvidence = await otherUser.rpc("record_delivery_evidence", {
      p_evidence_type: "photo",
      p_note: "Integration pickup condition proof",
      p_request_id: draft.data,
      p_stage: "pickup",
      p_storage_path: pickupEvidencePath,
      p_temperature_c: null,
    });
    expect(pickupEvidence.error).toBeNull();

    const pickupVerification = await otherUser.rpc("advance_delivery", {
      p_request_id: draft.data,
      p_action: "verify_pickup",
      p_pin: pickupCode.data,
    });
    expect(pickupVerification.error).toBeNull();
    expect(pickupVerification.data).toMatchObject({ state: "collected" });

    const transit = await otherUser.rpc("advance_delivery", {
      p_request_id: draft.data,
      p_action: "start_transit",
      p_pin: null,
    });
    expect(transit.error).toBeNull();
    expect(transit.data).toMatchObject({ state: "in_transit" });

    const capturedAt = new Date().toISOString();
    const location = await otherUser.rpc("update_delivery_location", {
      p_request_id: draft.data,
      p_latitude: -28.2961,
      p_longitude: 153.2711,
      p_accuracy_m: 8,
      p_heading_degrees: 180,
      p_speed_mps: 12,
      p_captured_at: capturedAt,
    });
    expect(location.error).toBeNull();
    expect(location.data).toMatchObject({
      request_id: draft.data,
      accuracy_m: 8,
      heading_degrees: 180,
      speed_mps: 12,
    });
    expect(new Date(location.data.captured_at).toISOString()).toBe(capturedAt);

    const customerLocation = await customer
      .from("current_delivery_locations")
      .select("request_id,latitude,longitude,accuracy_m,captured_at")
      .eq("request_id", draft.data)
      .single();
    expect(customerLocation.error).toBeNull();
    expect(customerLocation.data).toMatchObject({
      request_id: draft.data,
      latitude: -28.2961,
      longitude: 153.2711,
      accuracy_m: 8,
    });

    const verificationDocumentPath =
      `${otherLogin.data.user?.id}/identity/` +
      `integration-${Date.now()}.png`;
    const verificationDocumentUpload = await otherUser.storage
      .from("carrier-verification")
      .upload(
        verificationDocumentPath,
        new Uint8Array([137, 80, 78, 71]),
        { contentType: "image/png" },
      );
    expect(verificationDocumentUpload.error).toBeNull();
    const verificationDocument = await otherUser.rpc(
      "save_carrier_verification_document",
      {
        p_document_type: "identity",
        p_expires_on: null,
        p_storage_path: verificationDocumentPath,
      },
    );
    expect(verificationDocument.error).toBeNull();

    const unrelatedUser = client();
    const unrelatedLogin = await unrelatedUser.auth.signInWithPassword({
      email: "restaurant@demo.onya.local",
      password: "OnyaDemo2026!",
    });
    expect(unrelatedLogin.error).toBeNull();

    const hiddenExactAddresses = await unrelatedUser
      .from("delivery_requests")
      .select("id,pickup_address,destination_address,pickup_contact")
      .eq("id", draft.data);
    expect(hiddenExactAddresses.error).toBeNull();
    expect(hiddenExactAddresses.data).toEqual([]);

    const hiddenMessages = await unrelatedUser
      .from("delivery_messages")
      .select("id,body")
      .eq("request_id", draft.data);
    expect(hiddenMessages.error).toBeNull();
    expect(hiddenMessages.data).toEqual([]);

    const hiddenPayment = await unrelatedUser
      .from("protected_payments")
      .select("id,provider_reference,amount_cents")
      .eq("request_id", draft.data);
    expect(hiddenPayment.error).toBeNull();
    expect(hiddenPayment.data).toEqual([]);

    const hiddenEvidence = await unrelatedUser
      .from("delivery_evidence")
      .select("id,storage_path")
      .eq("request_id", draft.data);
    expect(hiddenEvidence.error).toBeNull();
    expect(hiddenEvidence.data).toEqual([]);

    const hiddenVerificationDocument = await unrelatedUser
      .from("carrier_verification_documents")
      .select("id,storage_path")
      .eq("carrier_id", otherLogin.data.user?.id ?? "");
    expect(hiddenVerificationDocument.error).toBeNull();
    expect(hiddenVerificationDocument.data).toEqual([]);

    const hiddenVerificationStorage = await unrelatedUser.storage
      .from("carrier-verification")
      .list(`${otherLogin.data.user?.id}/identity`);
    expect(hiddenVerificationStorage.error).toBeNull();
    expect(hiddenVerificationStorage.data).toEqual([]);

    const hiddenCurrentLocation = await unrelatedUser
      .from("current_delivery_locations")
      .select("request_id")
      .eq("request_id", draft.data);
    expect(hiddenCurrentLocation.error).toBeNull();
    expect(hiddenCurrentLocation.data).toEqual([]);

    const hiddenLocationHistory = await unrelatedUser
      .from("delivery_location_history")
      .select("request_id")
      .eq("request_id", draft.data);
    expect(hiddenLocationHistory.error).toBeNull();
    expect(hiddenLocationHistory.data).toEqual([]);

    const carrierMessage = await otherUser.rpc("send_delivery_message", {
      p_request_id: draft.data,
      p_body: "Collected and heading south now.",
    });
    expect(carrierMessage.error).toBeNull();

    const customerMessage = await customer.rpc("send_delivery_message", {
      p_request_id: draft.data,
      p_body: "Thanks, the receiver is ready.",
    });
    expect(customerMessage.error).toBeNull();

    const arriving = await otherUser.rpc("advance_delivery", {
      p_request_id: draft.data,
      p_action: "mark_arriving",
      p_pin: null,
    });
    expect(arriving.error).toBeNull();
    expect(arriving.data).toMatchObject({ state: "arriving" });

    const deliveryCode = await customer.rpc("get_delivery_handoff_code", {
      p_request_id: draft.data,
      p_stage: "delivery",
    });
    expect(deliveryCode.error).toBeNull();
    expect(deliveryCode.data).toMatch(/^\d{6}$/);

    const deliveryEvidencePath =
      `${otherLogin.data.user?.id}/${draft.data}/delivery/delivery/` +
      `integration-${Date.now()}.png`;
    const deliveryEvidenceUpload = await otherUser.storage
      .from("request-evidence")
      .upload(deliveryEvidencePath, new Uint8Array([137, 80, 78, 71]), {
        contentType: "image/png",
      });
    expect(deliveryEvidenceUpload.error).toBeNull();
    const deliveryEvidence = await otherUser.rpc("record_delivery_evidence", {
      p_evidence_type: "photo",
      p_note: "Integration delivery condition proof",
      p_request_id: draft.data,
      p_stage: "delivery",
      p_storage_path: deliveryEvidencePath,
      p_temperature_c: null,
    });
    expect(deliveryEvidence.error).toBeNull();

    const deliverySignaturePath =
      `${otherLogin.data.user?.id}/${draft.data}/delivery/delivery/` +
      `integration-${Date.now()}-signature.png`;
    const deliverySignatureUpload = await otherUser.storage
      .from("request-evidence")
      .upload(deliverySignaturePath, new Uint8Array([137, 80, 78, 71]), {
        contentType: "image/png",
      });
    expect(deliverySignatureUpload.error).toBeNull();
    const deliverySignature = await otherUser.rpc(
      "record_delivery_signature",
      {
        p_note: "Integration recipient",
        p_request_id: draft.data,
        p_storage_path: deliverySignaturePath,
      },
    );
    expect(deliverySignature.error).toBeNull();

    const delivered = await otherUser.rpc("advance_delivery", {
      p_request_id: draft.data,
      p_action: "verify_delivery",
      p_pin: deliveryCode.data,
    });
    expect(delivered.error).toBeNull();
    expect(delivered.data).toMatchObject({
      state: "delivered_pending_confirmation",
    });

    const stoppedLocation = await customer
      .from("current_delivery_locations")
      .select("request_id")
      .eq("request_id", draft.data);
    expect(stoppedLocation.error).toBeNull();
    expect(stoppedLocation.data).toEqual([]);

    const complete = await customer.rpc("advance_delivery", {
      p_request_id: draft.data,
      p_action: "confirm_delivery",
      p_pin: null,
    });
    expect(complete.error).toBeNull();
    expect(complete.data).toMatchObject({ state: "completed" });

    const releasedPayment = await customer
      .from("protected_payments")
      .select("state,amount_cents,carrier_earning_cents,released_at")
      .eq("request_id", draft.data)
      .single();
    expect(releasedPayment.error).toBeNull();
    expect(releasedPayment.data).toMatchObject({
      state: "released",
      amount_cents: 8200,
      carrier_earning_cents: 7380,
    });
    expect(releasedPayment.data?.released_at).toBeTruthy();

    const messages = await customer
      .from("delivery_messages")
      .select("message_type,body")
      .eq("request_id", draft.data)
      .order("created_at", { ascending: true });
    expect(messages.error).toBeNull();
    expect(messages.data?.map((message) => message.body)).toEqual(
      expect.arrayContaining([
        "Collected and heading south now.",
        "Thanks, the receiver is ready.",
      ]),
    );

    const event = await customer
      .from("delivery_events")
      .select("from_state,to_state")
      .eq("request_id", draft.data)
      .order("created_at", { ascending: true });
    expect(event.error).toBeNull();
    expect(event.data).toEqual(
      expect.arrayContaining([
        { from_state: "draft", to_state: "open" },
        { from_state: "open", to_state: "offer_selected" },
        { from_state: "offer_selected", to_state: "payment_required" },
        { from_state: "payment_required", to_state: "accepted" },
        { from_state: "accepted", to_state: "ready_for_pickup" },
        { from_state: "ready_for_pickup", to_state: "collected" },
        { from_state: "collected", to_state: "in_transit" },
        { from_state: "in_transit", to_state: "arriving" },
        {
          from_state: "arriving",
          to_state: "delivered_pending_confirmation",
        },
        {
          from_state: "delivered_pending_confirmation",
          to_state: "completed",
        },
      ]),
    );
    completedRequestId = draft.data;
  });

  it("publishes blind two-sided reviews only after both participants submit", async () => {
    expect(completedRequestId).not.toBeNull();
    const requestId = completedRequestId as string;
    const customer = client();
    const customerLogin = await customer.auth.signInWithPassword({
      email: "customer@demo.onya.local",
      password: "OnyaDemo2026!",
    });
    expect(customerLogin.error).toBeNull();

    const reviewable = await customer.rpc("list_reviewable_deliveries");
    expect(reviewable.error).toBeNull();
    expect(reviewable.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          request_id: requestId,
          my_role: "customer",
          counterpart_name: "Jade Wilson",
          my_review_id: null,
        }),
      ]),
    );

    const customerReview = await customer.rpc("submit_delivery_review", {
      p_request_id: requestId,
      p_overall_rating: 5,
      p_body: "Friendly, careful and easy to coordinate with.",
      p_tags: ["On time", "Great communication"],
    });
    expect(customerReview.error).toBeNull();
    expect(customerReview.data).toMatchObject({
      publication_state: "pending",
      subject_role: "carrier",
    });

    const carrier = client();
    const carrierLogin = await carrier.auth.signInWithPassword({
      email: "carrier@demo.onya.local",
      password: "OnyaDemo2026!",
    });
    expect(carrierLogin.error).toBeNull();

    const hiddenCustomerReview = await carrier
      .from("reviews")
      .select("id,publication_state")
      .eq("request_id", requestId);
    expect(hiddenCustomerReview.error).toBeNull();
    expect(hiddenCustomerReview.data).toEqual([]);

    const carrierReview = await carrier.rpc("submit_delivery_review", {
      p_request_id: requestId,
      p_overall_rating: 5,
      p_body: "Everything was ready and the instructions were clear.",
      p_tags: ["Ready at pickup", "Clear instructions"],
    });
    expect(carrierReview.error).toBeNull();
    expect(carrierReview.data).toMatchObject({
      publication_state: "published",
      subject_role: "customer",
    });

    const publishedPair = await carrier
      .from("reviews")
      .select("reviewer_id,subject_role,publication_state")
      .eq("request_id", requestId);
    expect(publishedPair.error).toBeNull();
    expect(publishedPair.data).toHaveLength(2);
    expect(
      publishedPair.data?.every(
        (review) => review.publication_state === "published",
      ),
    ).toBe(true);
  });
});
