import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useMemo, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  ScrollView as RNScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { Disclosure } from "../../components/Disclosure";
import { EdgeToEdgeSafeArea } from "../../components/EdgeToEdgeSafeArea";
import {
  DELIVERY_REGIONS,
  isRegionalTown,
} from "../../lib/regionalLocations";
import {
  createTrip,
  type RouteFlexibility,
  type VehicleType,
} from "../../lib/marketplace";
import { palette, radius, shadow, type, typeSize } from "../../lib/theme";

type DepartureDay = "today" | "tomorrow";
type DeparturePeriod = "morning" | "afternoon" | "evening";
type JourneyLeg = "outbound" | "return";

const FLEXIBILITY_OPTIONS: Array<{
  detail: string;
  detourKm: number;
  label: string;
  value: RouteFlexibility;
}> = [
  {
    detail: "Only jobs very close to the direct route",
    detourKm: 5,
    label: "Stay close to my route",
    value: "direct",
  },
  {
    detail: "Include nearby towns with a short detour",
    detourKm: 15,
    label: "Nearby pickups are fine",
    value: "nearby",
  },
  {
    detail: "Find useful jobs anywhere reasonably on my way",
    detourKm: 30,
    label: "Anywhere on my way",
    value: "any_on_way",
  },
];

const PERIODS: Record<
  DeparturePeriod,
  { end: number; label: string; start: number }
> = {
  morning: { end: 11, label: "Morning", start: 8 },
  afternoon: { end: 17, label: "Afternoon", start: 14 },
  evening: { end: 20, label: "Evening", start: 17 },
};

const REGIONAL_TOWNS = Array.from(
  new Set(
    DELIVERY_REGIONS.flatMap((region) =>
      region.towns.map((town) => `${town.name} (${town.postcode})`),
    ),
  ),
).map((nameWithPostcode) => nameWithPostcode.split(" (")[0]);

export default function NewTripScreen() {
  const router = useRouter();
  const [originTown, setOriginTown] = useState("");
  const [originPostcode, setOriginPostcode] = useState("");
  const [originRegion, setOriginRegion] = useState("");
  const [destinationTown, setDestinationTown] = useState("");
  const [destinationPostcode, setDestinationPostcode] = useState("");
  const [destinationRegion, setDestinationRegion] = useState("");
  const [departureDay, setDepartureDay] = useState<DepartureDay>("today");
  const [departurePeriod, setDeparturePeriod] =
    useState<DeparturePeriod>("afternoon");
  const [returnTrip, setReturnTrip] = useState(false);
  const [activeLeg, setActiveLeg] = useState<JourneyLeg>("outbound");
  const [returnDepartureDay, setReturnDepartureDay] =
    useState<DepartureDay>("today");
  const [returnDeparturePeriod, setReturnDeparturePeriod] =
    useState<DeparturePeriod>("evening");
  const [acceptsJobsAlongRoute, setAcceptsJobsAlongRoute] = useState(true);
  const [returnAcceptsJobsAlongRoute, setReturnAcceptsJobsAlongRoute] =
    useState(true);
  const [routeFlexibility, setRouteFlexibility] =
    useState<RouteFlexibility>("any_on_way");
  const [returnRouteFlexibility, setReturnRouteFlexibility] =
    useState<RouteFlexibility>("any_on_way");
  const [selectedCorridorTowns, setSelectedCorridorTowns] = useState<string[]>([]);
  const [selectedReturnCorridorTowns, setSelectedReturnCorridorTowns] =
    useState<string[]>([]);
  const [vehicleType, setVehicleType] = useState<VehicleType | null>(null);
  const [availableWeight, setAvailableWeight] = useState("");
  const [returnAvailableWeight, setReturnAvailableWeight] = useState("");
  const [refrigerated, setRefrigerated] = useState(false);
  const [returnRefrigerated, setReturnRefrigerated] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const regionalTownOptions = useMemo(
    () => townsBetween(originTown, destinationTown),
    [destinationTown, originTown],
  );
  const corridorTowns = useMemo(
    () => [
      originTown.trim(),
      ...regionalTownOptions.filter((town) =>
        selectedCorridorTowns.includes(town),
      ),
      destinationTown.trim(),
    ].filter(Boolean),
    [destinationTown, originTown, regionalTownOptions, selectedCorridorTowns],
  );
  const returnRegionalTownOptions = useMemo(
    () => [...regionalTownOptions].reverse(),
    [regionalTownOptions],
  );
  const returnCorridorTowns = useMemo(
    () => [
      destinationTown.trim(),
      ...returnRegionalTownOptions.filter((town) =>
        selectedReturnCorridorTowns.includes(town),
      ),
      originTown.trim(),
    ].filter(Boolean),
    [
      destinationTown,
      originTown,
      returnRegionalTownOptions,
      selectedReturnCorridorTowns,
    ],
  );
  const editingReturn = returnTrip && activeLeg === "return";
  const activeAcceptsJobs = editingReturn
    ? returnAcceptsJobsAlongRoute
    : acceptsJobsAlongRoute;
  const activeFlexibility = editingReturn
    ? returnRouteFlexibility
    : routeFlexibility;
  const activeRegionalTownOptions = editingReturn
    ? returnRegionalTownOptions
    : regionalTownOptions;
  const activeSelectedCorridorTowns = editingReturn
    ? selectedReturnCorridorTowns
    : selectedCorridorTowns;
  const activeOriginTown = editingReturn ? destinationTown : originTown;
  const activeDestinationTown = editingReturn ? originTown : destinationTown;
  const activeAvailableWeight = editingReturn
    ? returnAvailableWeight
    : availableWeight;
  const activeRefrigerated = editingReturn
    ? returnRefrigerated
    : refrigerated;
  const outboundFlexibility =
    FLEXIBILITY_OPTIONS.find((option) => option.value === routeFlexibility) ??
    FLEXIBILITY_OPTIONS[2];
  const selectedReturnFlexibility =
    FLEXIBILITY_OPTIONS.find(
      (option) => option.value === returnRouteFlexibility,
    ) ?? FLEXIBILITY_OPTIONS[2];

  async function saveTrip() {
    if (!valid || submitting || !vehicleType) return;
    setSubmitting(true);
    setError(null);
    const { start, end } = PERIODS[departurePeriod];
    const departureStart = departureAt(departureDay, start);
    let departureEnd = departureAt(departureDay, end);
    if (departureEnd.getTime() <= departureStart.getTime()) {
      departureEnd = new Date(departureStart.getTime() + 3 * 60 * 60 * 1000);
    }
    const expectedArrival = new Date(departureEnd.getTime() + 60 * 60 * 1000);

    try {
      const outboundTripId = await createTrip({
        originTown,
        originPostcode,
        destinationTown,
        destinationPostcode,
        departureWindowStart: departureStart,
        departureWindowEnd: departureEnd,
        expectedArrivalAt: expectedArrival,
        vehicleType,
        availableWeightKg: Number(availableWeight),
        refrigerated,
        maximumDetourKm: outboundFlexibility.detourKm,
        acceptsJobsAlongRoute,
        routeFlexibility,
        corridorTowns,
        acceptedCategories: [
          "general",
          "groceries",
          "meat",
          "seafood",
          "other",
        ],
      });

      if (returnTrip) {
        const { start: returnStartHour, end: returnEndHour } =
          PERIODS[returnDeparturePeriod];
        let returnDepartureStart = departureAt(
          returnDepartureDay,
          returnStartHour,
        );
        const earliestReturnStart = new Date(
          expectedArrival.getTime() + 30 * 60 * 1000,
        );
        if (returnDepartureStart.getTime() < earliestReturnStart.getTime()) {
          returnDepartureStart = earliestReturnStart;
        }
        let returnDepartureEnd = departureAt(returnDepartureDay, returnEndHour);
        if (returnDepartureEnd.getTime() <= returnDepartureStart.getTime()) {
          returnDepartureEnd = new Date(
            returnDepartureStart.getTime() + 2 * 60 * 60 * 1000,
          );
        }

        await createTrip({
          originTown: destinationTown,
          originPostcode: destinationPostcode,
          destinationTown: originTown,
          destinationPostcode: originPostcode,
          departureWindowStart: returnDepartureStart,
          departureWindowEnd: returnDepartureEnd,
          expectedArrivalAt: new Date(
            returnDepartureEnd.getTime() + 60 * 60 * 1000,
          ),
          vehicleType,
          availableWeightKg: Number(returnAvailableWeight),
          refrigerated: returnRefrigerated,
          maximumDetourKm: selectedReturnFlexibility.detourKm,
          acceptsJobsAlongRoute: returnAcceptsJobsAlongRoute,
          routeFlexibility: returnRouteFlexibility,
          corridorTowns: returnCorridorTowns,
          acceptedCategories: [
            "general",
            "groceries",
            "meat",
            "seafood",
            "other",
          ],
        });
      }
      router.replace({
        pathname: "/",
        params: { mode: "carrier", tab: "signals", tripId: outboundTripId },
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save this route");
    } finally {
      setSubmitting(false);
    }
  }

  function swapRoute() {
    setOriginTown(destinationTown);
    setOriginPostcode(destinationPostcode);
    setOriginRegion(destinationRegion);
    setDestinationTown(originTown);
    setDestinationPostcode(originPostcode);
    setDestinationRegion(originRegion);
  }

  function toggleCorridorTown(town: string) {
    const setTowns = editingReturn
      ? setSelectedReturnCorridorTowns
      : setSelectedCorridorTowns;
    setTowns((current) =>
      current.includes(town)
        ? current.filter((selectedTown) => selectedTown !== town)
        : [...current, town],
    );
  }

  const valid =
    originTown.trim().length >= 2 &&
    isRegionalTown(originRegion, originTown, originPostcode) &&
    /^\d{4}$/.test(originPostcode) &&
    destinationTown.trim().length >= 2 &&
    isRegionalTown(destinationRegion, destinationTown, destinationPostcode) &&
    /^\d{4}$/.test(destinationPostcode) &&
    Boolean(vehicleType) &&
    Number.isFinite(Number(availableWeight)) &&
    Number(availableWeight) > 0 &&
    (!acceptsJobsAlongRoute || corridorTowns.length >= 2) &&
    (!returnTrip || (Number.isFinite(Number(returnAvailableWeight)) && Number(returnAvailableWeight) > 0)) &&
    (!returnTrip ||
      !returnAcceptsJobsAlongRoute ||
      returnCorridorTowns.length >= 2);

  return (
    <EdgeToEdgeSafeArea
      bottomColor={palette.surface}
      extendThroughBottom
      extendThroughTop
      topColor={palette.canvas}
    >
      <View style={styles.screen}>
        <ScrollView
          contentContainerStyle={[
            styles.page,
            { paddingBottom: 30, paddingTop: 6 },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.topBar}>
            <Pressable
              accessibilityLabel="Back"
              accessibilityRole="button"
              onPress={() => router.back()}
              style={styles.backAction}
            >
              <Ionicons color={palette.ink} name="arrow-back" size={22} />
              <Text style={styles.backText}>Back</Text>
            </Pressable>
            <Text style={styles.brand}>ONYA</Text>
          </View>

          <Text style={styles.title}>Where are you heading?</Text>
          <Text style={styles.subtitle}>
            Choose your journey and what you can carry. We’ll show jobs that fit.
          </Text>

          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>When are you going?</Text>
            <Text style={styles.sectionHelp}>A broad window is fine.</Text>
          </View>
          <View style={styles.optionRow}>
            {(["today", "tomorrow"] as DepartureDay[]).map((day) => (
              <ChoiceChip
                key={day}
                label={day === "today" ? "Today" : "Tomorrow"}
                onPress={() => setDepartureDay(day)}
                selected={departureDay === day}
              />
            ))}
          </View>
          <View style={styles.optionRow}>
            {(Object.keys(PERIODS) as DeparturePeriod[]).map((period) => (
              <ChoiceChip
                key={period}
                label={PERIODS[period].label}
                onPress={() => setDeparturePeriod(period)}
                selected={departurePeriod === period}
              />
            ))}
          </View>

            <Text style={styles.sectionTitle}>Where are you headed?</Text>

          <View style={styles.routeCard}>
            <Text style={styles.routeCardEyebrow}>PRIMARY JOURNEY</Text>
            <LocationField
              label="Leaving from"
              marker="A"
              regionId={originRegion}
              setRegion={setOriginRegion}
              setPostcode={setOriginPostcode}
              setTown={setOriginTown}
              town={originTown}
            />
            <View style={styles.routeConnector} />
            <LocationField
              label="Heading to"
              marker="B"
              regionId={destinationRegion}
              setRegion={setDestinationRegion}
              setPostcode={setDestinationPostcode}
              setTown={setDestinationTown}
              town={destinationTown}
            />
            <Pressable
              accessibilityLabel="Swap route direction"
              accessibilityRole="button"
              onPress={swapRoute}
              style={({ pressed }) => [
                styles.swapButton,
                pressed ? styles.pressed : null,
              ]}
            >
              <Ionicons color={palette.ink} name="swap-vertical" size={20} />
            </Pressable>
          </View>

          <Disclosure title="Return journey & route options" summary={returnTrip ? "Return journey included" : "One way · Edit pickup areas or add a return"}>
          <View style={styles.journeyPlanCard}>
            <View style={styles.journeyPlanHeader}>
              <View style={styles.journeyPlanCopy}>
                <Text style={styles.journeyPlanTitle}>Are you coming back?</Text>
                <Text style={styles.journeyPlanHelp}>
                  Add the return as a second run with its own timing and capacity.
                </Text>
              </View>
              <Switch
                accessibilityLabel="Add a return run"
                onValueChange={(enabled) => {
                  setReturnTrip(enabled);
                  if (!enabled) setActiveLeg("outbound");
                }}
                thumbColor={palette.white}
                trackColor={{ false: palette.outline, true: palette.brand }}
                value={returnTrip}
              />
            </View>

            {returnTrip ? (
              <View style={styles.legTabs}>
                <Pressable
                  accessibilityRole="tab"
                  accessibilityState={{ selected: activeLeg === "outbound" }}
                  onPress={() => setActiveLeg("outbound")}
                  style={[
                    styles.legTab,
                    activeLeg === "outbound" ? styles.legTabActive : null,
                  ]}
                >
                  <Text
                    style={[
                      styles.legTabLabel,
                      activeLeg === "outbound" ? styles.legTabLabelActive : null,
                    ]}
                  >
                    Outward
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.legTabRoute,
                      activeLeg === "outbound" ? styles.legTabRouteActive : null,
                    ]}
                  >
                    {originTown} → {destinationTown}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="tab"
                  accessibilityState={{ selected: activeLeg === "return" }}
                  onPress={() => setActiveLeg("return")}
                  style={[
                    styles.legTab,
                    activeLeg === "return" ? styles.legTabActive : null,
                  ]}
                >
                  <Text
                    style={[
                      styles.legTabLabel,
                      activeLeg === "return" ? styles.legTabLabelActive : null,
                    ]}
                  >
                    Return
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.legTabRoute,
                      activeLeg === "return" ? styles.legTabRouteActive : null,
                    ]}
                  >
                    {destinationTown} → {originTown}
                  </Text>
                </Pressable>
              </View>
            ) : null}
          </View>

          {returnTrip ? (
            <View style={styles.activeLegBanner}>
              <View style={styles.activeLegBadge}>
                <Text style={styles.activeLegBadgeText}>
                  {editingReturn ? "RETURN RUN" : "OUTWARD RUN"}
                </Text>
              </View>
              <Text style={styles.activeLegBannerText}>
                {activeOriginTown} → {activeDestinationTown}
              </Text>
            </View>
          ) : null}

          {editingReturn ? (
            <>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>When are you returning?</Text>
                <Text style={styles.sectionHelp}>
                  Same day is selected by default.
                </Text>
              </View>
              <View style={styles.optionRow}>
                {(["today", "tomorrow"] as DepartureDay[]).map((day) => (
                  <ChoiceChip
                    key={day}
                    label={day === "today" ? "Today" : "Tomorrow"}
                    onPress={() => setReturnDepartureDay(day)}
                    selected={returnDepartureDay === day}
                  />
                ))}
              </View>
              <View style={styles.optionRow}>
                {(Object.keys(PERIODS) as DeparturePeriod[]).map((period) => (
                  <ChoiceChip
                    key={period}
                    label={PERIODS[period].label}
                    onPress={() => setReturnDeparturePeriod(period)}
                    selected={returnDeparturePeriod === period}
                  />
                ))}
              </View>
            </>
          ) : null}

          <View style={styles.openRoutePanel}>
            <View style={styles.openRouteCopy}>
              <View style={styles.openRouteTitleRow}>
                <Ionicons color={palette.brand} name="sparkles" size={20} />
                <Text style={styles.openRouteTitle}>Find jobs on my way</Text>
              </View>
              <Text style={styles.openRouteHelp}>
                Match items that can be collected and dropped off as you travel.
              </Text>
            </View>
            <Switch
              accessibilityLabel="Find jobs on my way"
              onValueChange={
                editingReturn
                  ? setReturnAcceptsJobsAlongRoute
                  : setAcceptsJobsAlongRoute
              }
              thumbColor={palette.white}
              trackColor={{ false: palette.outline, true: palette.brand }}
              value={activeAcceptsJobs}
            />
          </View>

          {activeAcceptsJobs ? (
            <>
              <Text style={styles.sectionTitle}>How flexible are you?</Text>
              <View style={styles.flexibilityList}>
                {FLEXIBILITY_OPTIONS.map((option) => {
                  const selected = activeFlexibility === option.value;
                  return (
                    <Pressable
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected }}
                      key={option.value}
                      onPress={() =>
                        editingReturn
                          ? setReturnRouteFlexibility(option.value)
                          : setRouteFlexibility(option.value)
                      }
                      style={({ pressed }) => [
                        styles.flexibilityOption,
                        selected ? styles.flexibilityOptionSelected : null,
                        pressed ? styles.pressed : null,
                      ]}
                    >
                      <View style={styles.radioOuter}>
                        {selected ? <View style={styles.radioInner} /> : null}
                      </View>
                      <View style={styles.flexibilityCopy}>
                        <Text style={styles.flexibilityLabel}>{option.label}</Text>
                        <Text style={styles.flexibilityDetail}>{option.detail}</Text>
                      </View>
                      <Text style={styles.detourLabel}>
                        {option.detourKm} km
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Disclosure title="Edit pickup areas" summary={(editingReturn ? returnCorridorTowns : corridorTowns).join(" → ")}>
              <View style={styles.corridorCard}>
                <View style={styles.corridorHeading}>
                  <Ionicons color={palette.brand} name="git-merge-outline" size={22} />
                  <View style={styles.corridorHeadingCopy}>
                    <Text style={styles.corridorTitle}>Your ONYA corridor</Text>
                    <Text style={styles.corridorHelp}>
                      Ordered from start to finish. Edit this if you take a
                      different road.
                    </Text>
                  </View>
                </View>
                <View
                  accessibilityLabel="Selectable towns along your route"
                  accessibilityRole="none"
                  style={styles.townPicker}
                >
                  <View style={[styles.townChip, styles.townChipEndpoint]}>
                    <View style={styles.endpointMarker}>
                      <Text style={styles.endpointMarkerText}>A</Text>
                    </View>
                    <Text style={styles.townChipEndpointText}>
                      {activeOriginTown}
                    </Text>
                  </View>
                  {activeRegionalTownOptions.map((town) => {
                    const selected = activeSelectedCorridorTowns.includes(town);
                    return (
                      <Pressable
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: selected }}
                        key={town}
                        onPress={() => toggleCorridorTown(town)}
                        style={({ pressed }) => [
                          styles.townChip,
                          selected ? styles.townChipSelected : null,
                          pressed ? styles.pressed : null,
                        ]}
                      >
                        {selected ? (
                          <Ionicons
                            color={palette.brand}
                            name="checkmark-circle"
                            size={17}
                          />
                        ) : (
                          <Ionicons
                            color={palette.subtle}
                            name="add-circle-outline"
                            size={17}
                          />
                        )}
                        <Text
                          style={[
                            styles.townChipText,
                            selected ? styles.townChipTextSelected : null,
                          ]}
                        >
                          {town}
                        </Text>
                      </Pressable>
                    );
                  })}
                  <View style={[styles.townChip, styles.townChipEndpoint]}>
                    <View style={styles.endpointMarker}>
                      <Text style={styles.endpointMarkerText}>B</Text>
                    </View>
                    <Text style={styles.townChipEndpointText}>
                      {activeDestinationTown}
                    </Text>
                  </View>
                </View>
                <Text style={styles.selectionSummary}>
                  {activeSelectedCorridorTowns.filter((town) =>
                    activeRegionalTownOptions.includes(town),
                  ).length} optional pickup areas selected
                </Text>
                <View style={styles.matchExplanation}>
                  <Ionicons color={palette.success} name="checkmark-circle" size={19} />
                  <Text style={styles.matchExplanationText}>
                    Pickups and drop-offs must follow this direction, so you
                    won’t be sent backwards.
                  </Text>
                </View>
              </View>
              </Disclosure>
            </>
          ) : null}

          </Disclosure>

          <Text style={styles.sectionTitle}>
            {editingReturn
              ? "What can you carry on the return?"
              : "What can you carry?"}
          </Text>
          <Text style={styles.sectionHelp}>Your vehicle</Text>
          <View style={[styles.optionRow, { flexWrap: "wrap" }]}>
            {([
              ["car", "Car"], ["ute", "Ute"], ["small_van", "Small van"],
              ["large_van", "Large van"], ["refrigerated_van", "Refrigerated van"], ["truck", "Truck"],
            ] as const).map(([value, label]) => <ChoiceChip key={value} label={label} selected={vehicleType === value} onPress={() => setVehicleType(value)} />)}
          </View>
          <View style={styles.capacityCard}>
            <CompactField
              inputMode="decimal"
              label="Available weight"
              onChangeText={
                editingReturn ? setReturnAvailableWeight : setAvailableWeight
              }
              suffix="kg"
              value={activeAvailableWeight}
            />
            <View style={styles.capacityDivider} />
            <View style={styles.chilledRow}>
              <View style={styles.chilledIcon}>
                <Ionicons color={palette.ink} name="snow-outline" size={21} />
              </View>
              <View style={styles.chilledCopy}>
                <Text style={styles.chilledTitle}>Chilled items</Text>
                <Text style={styles.chilledHelp}>Insulated or refrigerated handling</Text>
              </View>
              <Switch
                accessibilityLabel="Chilled items"
                onValueChange={
                  editingReturn ? setReturnRefrigerated : setRefrigerated
                }
                thumbColor={palette.white}
                trackColor={{ false: palette.outline, true: palette.brand }}
                value={activeRefrigerated}
              />
            </View>
          </View>

          {originTown && destinationTown && availableWeight ? <View style={styles.capacityCard}>
            <Text style={styles.chilledTitle}>Journey summary</Text>
            <Text style={styles.chilledHelp}>{originTown} → {destinationTown} · {departureDay} {departurePeriod} · {availableWeight} kg · {refrigerated ? "Chilled" : "Ambient"}</Text>
            {returnTrip ? <Text style={styles.chilledHelp}>{destinationTown} → {originTown} · {returnDepartureDay} {returnDeparturePeriod} · {returnAvailableWeight} kg · {returnRefrigerated ? "Chilled" : "Ambient"}. Return departure is moved later if needed to allow arrival first.</Text> : null}
          </View> : null}
          {error ? (
            <View accessibilityRole="alert" style={styles.errorPanel}>
              <Ionicons color={palette.danger} name="alert-circle" size={20} />
              <Text style={styles.error}>{error}</Text>
            </View>
          ) : null}

          <Pressable
            accessibilityRole="button"
            disabled={!valid || submitting}
            onPress={() => void saveTrip()}
            style={({ pressed }) => [
              styles.primaryAction,
              !valid || submitting ? styles.actionDisabled : null,
              pressed ? styles.primaryActionPressed : null,
            ]}
          >
            {submitting ? (
              <ActivityIndicator color={palette.white} />
            ) : (
              <>
                <Text style={styles.primaryActionText}>
                  {returnTrip ? "Save outward + return runs" : "Find jobs on this route"}
                </Text>
                <Ionicons color={palette.white} name="arrow-forward" size={21} />
              </>
            )}
          </Pressable>
          <Text style={styles.privacyNote}>
            Your exact live location is only shared after a paid job is collected.
          </Text>
        </ScrollView>
      </View>
    </EdgeToEdgeSafeArea>
  );
}

function departureAt(day: DepartureDay, hour: number) {
  const value = new Date();
  if (day === "tomorrow") value.setDate(value.getDate() + 1);
  value.setHours(hour, 0, 0, 0);
  if (day === "today" && value.getTime() <= Date.now()) {
    value.setTime(Date.now() + 15 * 60 * 1000);
  }
  return value;
}

function townsBetween(origin: string, destination: string): string[] {
  const originIndex = REGIONAL_TOWNS.findIndex(
    (town) => town.toLowerCase() === origin.trim().toLowerCase(),
  );
  const destinationIndex = REGIONAL_TOWNS.findIndex(
    (town) => town.toLowerCase() === destination.trim().toLowerCase(),
  );

  if (originIndex < 0 || destinationIndex < 0 || originIndex === destinationIndex) {
    return REGIONAL_TOWNS.filter(
      (town) =>
        town.toLowerCase() !== origin.trim().toLowerCase() &&
        town.toLowerCase() !== destination.trim().toLowerCase(),
    );
  }

  const movingNorth = originIndex < destinationIndex;
  const between = REGIONAL_TOWNS.slice(
    Math.min(originIndex, destinationIndex) + 1,
    Math.max(originIndex, destinationIndex),
  );
  return movingNorth ? [...between] : [...between].reverse();
}

function LocationField(props: {
  label: string;
  marker: string;
  setPostcode: (value: string) => void;
  setTown: (value: string) => void;
  regionId: string;
  setRegion: (value: string) => void;
  town: string;
}) {
  const [openMenu, setOpenMenu] = useState<"region" | "town" | null>(null);
  const region = DELIVERY_REGIONS.find((option) => option.id === props.regionId);
  const selectedTown = region?.towns.find(
    (option) => option.name === props.town,
  );

  return (
    <View style={styles.locationRow}>
      <View style={styles.locationMarker}>
        <Text style={styles.locationMarkerText}>{props.marker}</Text>
      </View>
      <View style={styles.locationInputs}>
        <Text style={styles.locationLabel}>{props.label}</Text>
        <SelectField
          label={`${props.label} region`}
          onPress={() => setOpenMenu(openMenu === "region" ? null : "region")}
          open={openMenu === "region"}
          value={region?.label ?? "Choose a region"}
        >
          {DELIVERY_REGIONS.map((option) => (
            <SelectOption
              key={option.id}
              label={option.label}
              onPress={() => {
                props.setRegion(option.id);
                props.setTown("");
                props.setPostcode("");
                setOpenMenu(null);
              }}
              selected={option.id === props.regionId}
            />
          ))}
        </SelectField>

        <SelectField
          disabled={!region}
          label={`${props.label} town`}
          onPress={() => setOpenMenu(openMenu === "town" ? null : "town")}
          open={openMenu === "town"}
          value={
            selectedTown
              ? `${selectedTown.name} · ${selectedTown.postcode}`
              : region
                ? "Choose a town"
                : "Choose a region first"
          }
        >
          {region?.towns.map((option) => (
            <SelectOption
              key={`${option.name}-${option.postcode}`}
              label={option.name}
              meta={option.postcode}
              onPress={() => {
                props.setTown(option.name);
                props.setPostcode(option.postcode);
                setOpenMenu(null);
              }}
              selected={
                option.name === selectedTown?.name &&
                option.postcode === selectedTown?.postcode
              }
            />
          ))}
        </SelectField>
      </View>
    </View>
  );
}

function SelectField(props: {
  children: ReactNode;
  disabled?: boolean;
  label: string;
  onPress: () => void;
  open: boolean;
  value: string;
}) {
  return (
    <View style={styles.selectField}>
      <Pressable
        accessibilityLabel={`${props.label}: ${props.value}`}
        accessibilityRole="button"
        accessibilityState={{ disabled: props.disabled, expanded: props.open }}
        disabled={props.disabled}
        onPress={props.onPress}
        style={({ pressed }) => [
          styles.selectControl,
          props.open ? styles.selectControlOpen : null,
          props.disabled ? styles.selectControlDisabled : null,
          pressed ? styles.actionMuted : null,
        ]}
      >
        <Text
          numberOfLines={1}
          style={[
            styles.selectValue,
            props.disabled ? styles.selectValueMuted : null,
          ]}
        >
          {props.value}
        </Text>
        <Ionicons
          color={props.disabled ? palette.subtle : palette.ink}
          name={props.open ? "chevron-up" : "chevron-down"}
          size={20}
        />
      </Pressable>
      {props.open ? (
        <View style={styles.selectMenu}>
          <RNScrollView
            keyboardShouldPersistTaps="handled"
            nestedScrollEnabled
            style={styles.selectMenuScroll}
          >
            {props.children}
          </RNScrollView>
        </View>
      ) : null}
    </View>
  );
}

function SelectOption(props: {
  label: string;
  meta?: string;
  onPress: () => void;
  selected: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={props.onPress}
      style={({ pressed }) => [
        styles.selectOption,
        props.selected ? styles.selectOptionSelected : null,
        pressed ? styles.actionMuted : null,
      ]}
    >
      <Text style={styles.selectOptionText}>{props.label}</Text>
      {props.meta ? <Text style={styles.selectOptionMeta}>{props.meta}</Text> : null}
      {props.selected ? (
        <Ionicons color={palette.brand} name="checkmark-circle" size={20} />
      ) : null}
    </Pressable>
  );
}

function ChoiceChip(props: {
  label: string;
  onPress: () => void;
  selected: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: props.selected }}
      onPress={props.onPress}
      style={({ pressed }) => [
        styles.choiceChip,
        props.selected ? styles.choiceChipSelected : null,
        pressed ? styles.pressed : null,
      ]}
    >
      <Text
        style={[
          styles.choiceChipText,
          props.selected ? styles.choiceChipTextSelected : null,
        ]}
      >
        {props.label}
      </Text>
    </Pressable>
  );
}

function CompactField(props: {
  inputMode?: "text" | "numeric" | "decimal";
  label: string;
  onChangeText: (value: string) => void;
  suffix?: string;
  value: string;
}) {
  return (
    <View style={styles.compactField}>
      <Text style={styles.compactLabel}>{props.label}</Text>
      <View style={styles.compactValueRow}>
        <TextInput
          accessibilityLabel={props.label}
          inputMode={props.inputMode}
          onChangeText={props.onChangeText}
          style={styles.compactInput}
          value={props.value}
        />
        {props.suffix ? <Text style={styles.compactSuffix}>{props.suffix}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: palette.canvas, flex: 1 },
  page: {
    alignSelf: "center",
    maxWidth: 560,
    paddingHorizontal: 16,
    paddingTop: 8,
    width: "100%",
  },
  topBar: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: 52,
  },
  backAction: { alignItems: "center", flexDirection: "row", gap: 7, paddingVertical: 8 },
  backText: { color: palette.ink, fontFamily: type.label, fontSize: typeSize.meta },
  brand: { color: palette.ink, fontFamily: type.display, fontSize: typeSize.subheading },
  title: {
    color: palette.ink,
    fontFamily: type.strong,
    fontSize: typeSize.heading,
    letterSpacing: -0.7,
    lineHeight: 38,
    marginTop: 18,
  },
  subtitle: {
    color: palette.muted,
    fontFamily: type.body,
    fontSize: typeSize.body,
    lineHeight: 23,
    marginTop: 8,
  },
  routeCard: {
    backgroundColor: palette.surface,
    borderRadius: radius.medium,
    marginTop: 12,
    padding: 16,
    position: "relative",
    ...shadow.card,
  },
  routeCardEyebrow: {
    color: palette.muted,
    fontFamily: type.label,
    fontSize: typeSize.caption,
    letterSpacing: 0.7,
    marginBottom: 12,
  },
  locationRow: { alignItems: "center", flexDirection: "row", gap: 12 },
  locationMarker: {
    alignItems: "center",
    backgroundColor: palette.ink,
    borderRadius: radius.pill,
    height: 34,
    justifyContent: "center",
    width: 34,
  },
  locationMarkerText: { color: palette.white, fontFamily: type.strong, fontSize: typeSize.meta },
  locationInputs: { flex: 1 },
  locationLabel: { color: palette.muted, fontFamily: type.label, fontSize: typeSize.caption },
  selectField: { marginBottom: 10 },
  selectControl: {
    alignItems: "center",
    backgroundColor: palette.surface,
    borderColor: palette.outline,
    borderRadius: radius.medium,
    borderWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: 46,
    marginTop: 6,
    paddingHorizontal: 12,
  },
  selectControlOpen: { borderColor: palette.brand },
  selectControlDisabled: { backgroundColor: palette.canvas },
  selectValue: {
    color: palette.ink,
    flex: 1,
    fontFamily: type.body,
    fontSize: typeSize.meta,
  },
  selectValueMuted: { color: palette.subtle },
  selectMenu: {
    backgroundColor: palette.surface,
    borderColor: palette.outline,
    borderRadius: radius.medium,
    borderWidth: 1,
    marginTop: 6,
    overflow: "hidden",
    ...shadow.card,
  },
  selectMenuScroll: { maxHeight: 220 },
  selectOption: {
    alignItems: "center",
    borderBottomColor: palette.outline,
    borderBottomWidth: 1,
    flexDirection: "row",
    minHeight: 48,
    paddingHorizontal: 12,
  },
  selectOptionSelected: { backgroundColor: palette.brandSoft },
  selectOptionText: { color: palette.ink, flex: 1, fontFamily: type.body, fontSize: typeSize.meta },
  selectOptionMeta: {
    color: palette.muted,
    fontFamily: type.label,
    fontSize: typeSize.caption,
    marginRight: 8,
  },
  routeConnector: {
    backgroundColor: palette.outline,
    height: 22,
    marginLeft: 16,
    marginVertical: 3,
    width: 2,
  },
  swapButton: {
    alignItems: "center",
    backgroundColor: palette.surfaceMuted,
    borderRadius: radius.pill,
    height: 40,
    justifyContent: "center",
    position: "absolute",
    right: 14,
    top: 94,
    width: 40,
  },
  journeyPlanCard: {
    backgroundColor: palette.surface,
    borderRadius: radius.medium,
    marginTop: 12,
    padding: 16,
  },
  journeyPlanHeader: {
    alignItems: "center",
    flexDirection: "row",
    gap: 14,
  },
  journeyPlanCopy: { flex: 1 },
  journeyPlanTitle: {
    color: palette.ink,
    fontFamily: type.strong,
    fontSize: typeSize.body,
  },
  journeyPlanHelp: {
    color: palette.muted,
    fontFamily: type.body,
    fontSize: typeSize.caption,
    lineHeight: 18,
    marginTop: 4,
  },
  legTabs: {
    backgroundColor: palette.surfaceMuted,
    borderRadius: radius.medium,
    flexDirection: "row",
    gap: 6,
    marginTop: 16,
    padding: 5,
  },
  legTab: {
    borderRadius: radius.small,
    flex: 1,
    minHeight: 58,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  legTabActive: {
    backgroundColor: palette.ink,
  },
  legTabLabel: {
    color: palette.muted,
    fontFamily: type.label,
    fontSize: typeSize.meta,
  },
  legTabLabelActive: { color: palette.white },
  legTabRoute: {
    color: palette.subtle,
    fontFamily: type.body,
    fontSize: typeSize.caption,
    marginTop: 4,
  },
  legTabRouteActive: { color: palette.surfaceMuted },
  activeLegBanner: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderRadius: radius.medium,
    flexDirection: "row",
    gap: 10,
    marginTop: 12,
    padding: 12,
  },
  activeLegBadge: {
    backgroundColor: palette.brand,
    borderRadius: radius.pill,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  activeLegBadgeText: {
    color: palette.white,
    fontFamily: type.label,
    fontSize: 10,
    letterSpacing: 0.6,
  },
  activeLegBannerText: {
    color: palette.ink,
    flex: 1,
    fontFamily: type.label,
    fontSize: typeSize.meta,
  },
  sectionHeader: { marginTop: 28 },
  sectionTitle: {
    color: palette.ink,
    fontFamily: type.strong,
    fontSize: typeSize.subheading,
    marginTop: 28,
  },
  sectionHelp: { color: palette.muted, fontFamily: type.body, fontSize: typeSize.meta, marginTop: 3 },
  optionRow: { flexDirection: "row", gap: 8, marginTop: 10 },
  choiceChip: {
    alignItems: "center",
    backgroundColor: palette.surface,
    borderColor: palette.outline,
    borderRadius: radius.pill,
    borderWidth: 1,
    flex: 1,
    justifyContent: "center",
    minHeight: 46,
    paddingHorizontal: 13,
  },
  choiceChipSelected: { backgroundColor: palette.ink, borderColor: palette.ink },
  choiceChipText: { color: palette.ink, fontFamily: type.label, fontSize: typeSize.meta },
  choiceChipTextSelected: { color: palette.white },
  openRoutePanel: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderRadius: radius.medium,
    flexDirection: "row",
    gap: 14,
    marginTop: 28,
    padding: 16,
  },
  openRouteCopy: { flex: 1 },
  openRouteTitleRow: { alignItems: "center", flexDirection: "row", gap: 8 },
  openRouteTitle: { color: palette.ink, fontFamily: type.strong, fontSize: typeSize.body },
  openRouteHelp: { color: palette.muted, fontFamily: type.body, fontSize: typeSize.meta, lineHeight: 20, marginTop: 5 },
  flexibilityList: { gap: 8, marginTop: 12 },
  flexibilityOption: {
    alignItems: "center",
    backgroundColor: palette.surface,
    borderColor: palette.outline,
    borderRadius: radius.medium,
    borderWidth: 1,
    flexDirection: "row",
    minHeight: 76,
    padding: 14,
  },
  flexibilityOptionSelected: { backgroundColor: palette.brandSoft, borderColor: palette.brand },
  radioOuter: {
    alignItems: "center",
    borderColor: palette.muted,
    borderRadius: radius.pill,
    borderWidth: 2,
    height: 22,
    justifyContent: "center",
    width: 22,
  },
  radioInner: { backgroundColor: palette.brand, borderRadius: radius.pill, height: 12, width: 12 },
  flexibilityCopy: { flex: 1, marginLeft: 12 },
  flexibilityLabel: { color: palette.ink, fontFamily: type.label, fontSize: typeSize.body },
  flexibilityDetail: { color: palette.muted, fontFamily: type.body, fontSize: typeSize.caption, lineHeight: 17, marginTop: 3 },
  detourLabel: { color: palette.muted, fontFamily: type.label, fontSize: typeSize.caption, marginLeft: 8 },
  corridorCard: { backgroundColor: palette.surface, borderRadius: radius.medium, marginTop: 12, padding: 16, ...shadow.card },
  corridorHeading: { flexDirection: "row", gap: 11 },
  corridorHeadingCopy: { flex: 1 },
  corridorTitle: { color: palette.ink, fontFamily: type.strong, fontSize: typeSize.body },
  corridorHelp: { color: palette.muted, fontFamily: type.body, fontSize: typeSize.meta, lineHeight: 20, marginTop: 4 },
  townPicker: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 14 },
  townChip: {
    alignItems: "center",
    backgroundColor: palette.canvas,
    borderColor: palette.outline,
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: "row",
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 12,
  },
  townChipSelected: { backgroundColor: palette.brandSoft, borderColor: palette.brand },
  townChipText: { color: palette.muted, fontFamily: type.label, fontSize: typeSize.meta },
  townChipTextSelected: { color: palette.ink },
  townChipEndpoint: { backgroundColor: palette.ink, borderColor: palette.ink },
  endpointMarker: {
    alignItems: "center",
    backgroundColor: palette.white,
    borderRadius: radius.pill,
    height: 20,
    justifyContent: "center",
    width: 20,
  },
  endpointMarkerText: { color: palette.ink, fontFamily: type.strong, fontSize: 10 },
  townChipEndpointText: { color: palette.white, fontFamily: type.label, fontSize: typeSize.meta },
  selectionSummary: { color: palette.muted, fontFamily: type.body, fontSize: typeSize.caption, marginTop: 10 },
  matchExplanation: { alignItems: "flex-start", flexDirection: "row", gap: 8, marginTop: 12 },
  matchExplanationText: { color: palette.muted, flex: 1, fontFamily: type.body, fontSize: typeSize.caption, lineHeight: 18 },
  capacityCard: { backgroundColor: palette.surface, borderRadius: radius.medium, marginTop: 12, padding: 16 },
  compactField: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  compactLabel: { color: palette.ink, fontFamily: type.label, fontSize: typeSize.body },
  compactValueRow: { alignItems: "baseline", flexDirection: "row", gap: 5 },
  compactInput: { color: palette.ink, fontFamily: type.strong, fontSize: typeSize.title, minWidth: 64, padding: 0, textAlign: "right" },
  compactSuffix: { color: palette.muted, fontFamily: type.label, fontSize: typeSize.meta },
  capacityDivider: { backgroundColor: palette.outline, height: StyleSheet.hairlineWidth, marginVertical: 16 },
  chilledRow: { alignItems: "center", flexDirection: "row" },
  chilledIcon: { alignItems: "center", backgroundColor: palette.surfaceMuted, borderRadius: radius.small, height: 42, justifyContent: "center", width: 42 },
  chilledCopy: { flex: 1, marginLeft: 12 },
  chilledTitle: { color: palette.ink, fontFamily: type.label, fontSize: typeSize.body },
  chilledHelp: { color: palette.muted, fontFamily: type.body, fontSize: typeSize.caption, marginTop: 3 },
  errorPanel: { alignItems: "flex-start", backgroundColor: palette.dangerSoft, borderRadius: radius.small, flexDirection: "row", gap: 8, marginTop: 18, padding: 13 },
  error: { color: palette.danger, flex: 1, fontFamily: type.label, fontSize: typeSize.meta, lineHeight: 20 },
  primaryAction: {
    alignItems: "center",
    backgroundColor: palette.brand,
    borderRadius: radius.pill,
    flexDirection: "row",
    gap: 10,
    justifyContent: "center",
    marginTop: 28,
    minHeight: 58,
    paddingHorizontal: 22,
  },
  primaryActionPressed: { backgroundColor: palette.accentPressed },
  primaryActionText: { color: palette.white, fontFamily: type.strong, fontSize: typeSize.body },
  actionDisabled: { opacity: 0.45 },
  actionMuted: { opacity: 0.55 },
  privacyNote: { color: palette.muted, fontFamily: type.body, fontSize: typeSize.caption, lineHeight: 18, marginHorizontal: 18, marginTop: 12, textAlign: "center" },
  pressed: { opacity: 0.72 },
});
