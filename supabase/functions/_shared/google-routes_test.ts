import {
  buildDrivingRouteRequest,
  MapsProviderError,
  parseGoogleDuration,
} from "./google-routes.ts";

function assertEquals(actual: unknown, expected: unknown) {
  if (actual !== expected) {
    throw new Error(`Expected ${expected}, received ${actual}`);
  }
}

Deno.test("Google route durations are converted to whole seconds", () => {
  assertEquals(parseGoogleDuration("542.4s"), 542);
  assertEquals(parseGoogleDuration("60s"), 60);
});

Deno.test("invalid Google route durations are rejected", () => {
  let caught: unknown;
  try {
    parseGoogleDuration("9m");
  } catch (error) {
    caught = error;
  }
  if (!(caught instanceof MapsProviderError)) {
    throw new Error("Expected MapsProviderError");
  }
  assertEquals(caught.code, "ROUTES_INVALID_DURATION");
});

Deno.test("ordered intermediate stops are sent to Google Routes", () => {
  const request = buildDrivingRouteRequest(
    { latitude: -28.0, longitude: 153.4 },
    { latitude: -28.3, longitude: 153.2 },
    [
      { latitude: -28.1, longitude: 153.35 },
      { latitude: -28.2, longitude: 153.3 },
    ],
  ) as {
    intermediates?: Array<{
      location: { latLng: { latitude: number; longitude: number } };
    }>;
  };

  assertEquals(request.intermediates?.length, 2);
  assertEquals(
    request.intermediates?.[0]?.location.latLng.latitude,
    -28.1,
  );
  assertEquals(
    request.intermediates?.[1]?.location.latLng.longitude,
    153.3,
  );
});
