import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";
import {
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { TransparentPage } from "../../../components/TransparentPage";
import { Disclosure } from "../../../components/Disclosure";
import { PickupArtwork } from "../../../components/HomeDiscovery";
import {
  DELIVERY_REGIONS,
  findDeliveryRegion,
  isRegionalTown,
  type RegionalTown,
} from "../../../lib/regionalLocations";
import { palette, radius, shadow, space, type, typeSize } from "../../../lib/theme";
import type { DeliveryWaypointInput } from "../../../lib/requests";

const colours = {
  background: palette.white,
  primary: palette.cobalt,
  text: palette.black,
  muted: palette.muted,
  border: palette.outline,
  surface: palette.brandSoft,
  error: palette.danger,
} as const;

export default function RequestRouteScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    bounty?: string;
    flow?: string;
    destinationAddressLine?: string;
    destinationContactName?: string;
    destinationContactPhone?: string;
    destinationPostcode?: string;
    destinationTown?: string;
    pickupAddressLine?: string;
    pickupContactName?: string;
    pickupContactPhone?: string;
    pickupPostcode?: string;
    pickupTown?: string;
    requestId?: string;
    scheduledPickupAt?: string;
    source?: string;
    waypoints?: string;
  }>();
  const { requestId } = params;
  const routeFirst = params.flow === "send";
  const [leg, setLeg] = useState<"pickup" | "destination">("pickup");
  const scrollRef = useRef<ScrollView>(null);
  const initialWaypoints = parseWaypoints(params.waypoints);
  const [pickupTown, setPickupTown] = useState(params.pickupTown ?? "");
  const [pickupPostcode, setPickupPostcode] = useState(
    params.pickupPostcode ?? "",
  );
  const [pickupAddressLine, setPickupAddressLine] = useState(
    params.pickupAddressLine ?? "",
  );
  const [pickupContactName, setPickupContactName] = useState(
    params.pickupContactName ?? "",
  );
  const [pickupContactPhone, setPickupContactPhone] = useState(
    params.pickupContactPhone ?? "",
  );
  const [destinationTown, setDestinationTown] = useState(
    params.destinationTown ?? "",
  );
  const [destinationPostcode, setDestinationPostcode] = useState(
    params.destinationPostcode ?? "",
  );
  const [destinationAddressLine, setDestinationAddressLine] = useState(
    params.destinationAddressLine ?? "",
  );
  const [destinationContactName, setDestinationContactName] = useState(
    params.destinationContactName ?? "",
  );
  const [destinationContactPhone, setDestinationContactPhone] = useState(
    params.destinationContactPhone ?? "",
  );
  const [pickupRegion, setPickupRegion] = useState(
    () => findDeliveryRegion(params.pickupTown ?? "", params.pickupPostcode ?? "")?.id ?? "",
  );
  const [destinationRegion, setDestinationRegion] = useState(
    () => findDeliveryRegion(params.destinationTown ?? "", params.destinationPostcode ?? "")?.id ?? "",
  );
  const [waypoints, setWaypoints] = useState<DeliveryWaypointInput[]>(
    initialWaypoints,
  );
  const [waypointRegions, setWaypointRegions] = useState<string[]>(
    initialWaypoints.map(
      (waypoint) =>
        findDeliveryRegion(waypoint.town, waypoint.postcode)?.id ?? "",
    ),
  );

  function selectPickupRegion(regionId: string) {
    setPickupRegion(regionId);
    setPickupTown("");
    setPickupPostcode("");
  }

  function selectDestinationRegion(regionId: string) {
    setDestinationRegion(regionId);
    setDestinationTown("");
    setDestinationPostcode("");
  }

  function addWaypoint() {
    if (waypoints.length >= 5) return;
    setWaypoints((current) => [
      ...current,
      {
        addressLine: "",
        contactName: "",
        contactPhone: "",
        instructions: "",
        postcode: "",
        town: "",
      },
    ]);
    setWaypointRegions((current) => [...current, ""]);
  }

  function updateWaypoint(
    index: number,
    field: keyof DeliveryWaypointInput,
    value: string,
  ) {
    setWaypoints((current) =>
      current.map((waypoint, waypointIndex) =>
        waypointIndex === index ? { ...waypoint, [field]: value } : waypoint,
      ),
    );
  }

  function removeWaypoint(index: number) {
    setWaypoints((current) =>
      current.filter((_, waypointIndex) => waypointIndex !== index),
    );
    setWaypointRegions((current) =>
      current.filter((_, waypointIndex) => waypointIndex !== index),
    );
  }

  function selectWaypointRegion(index: number, regionId: string) {
    setWaypointRegions((current) =>
      current.map((value, waypointIndex) =>
        waypointIndex === index ? regionId : value,
      ),
    );
    updateWaypoint(index, "town", "");
    updateWaypoint(index, "postcode", "");
  }

  function continueToPreferences() {
    if (!valid) return;
    if (routeFirst && leg === "pickup") {
      setLeg("destination");
      scrollRef.current?.scrollTo({ y: 0, animated: false });
      return;
    }
    if (!requestId && !routeFirst) return;
    router.push({
      pathname: routeFirst ? "/requests/new" : "/requests/new/preferences",
      params: {
        ...params,
        destinationAddressLine,
        destinationContactName,
        destinationContactPhone,
        destinationPostcode,
        destinationTown,
        pickupAddressLine,
        pickupContactName,
        pickupContactPhone,
        pickupPostcode,
        pickupTown,
        requestId,
        waypoints: JSON.stringify(waypoints),
      },
    });
  }

  const pickupValid =
    isRegionalTown(pickupRegion, pickupTown, pickupPostcode) &&
    pickupAddressLine.trim().length >= 5 &&
    pickupContactName.trim().length >= 2 &&
    pickupContactPhone.trim().length >= 8;
  const destinationValid =
    isRegionalTown(destinationRegion, destinationTown, destinationPostcode) &&
    destinationAddressLine.trim().length >= 5 &&
    destinationContactName.trim().length >= 2 &&
    destinationContactPhone.trim().length >= 8 &&
    waypoints.every((waypoint, index) =>
      isValidWaypoint(waypoint, waypointRegions[index] ?? ""),
    );
  const valid = pickupValid && ((routeFirst && leg === "pickup") || destinationValid);

  return (
    <TransparentPage style={styles.safeArea}>
      <ScrollView ref={scrollRef} contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <Pressable accessibilityRole="button" onPress={() => { if (routeFirst && leg === "destination") { setLeg("pickup"); scrollRef.current?.scrollTo({ y: 0, animated: false }); } else router.back(); }} style={styles.backAction}>
          <Ionicons color={colours.primary} name="arrow-back-outline" size={20} />
          <Text style={styles.back}>Back</Text>
        </Pressable>
        <View style={styles.formHero}><View style={styles.heroCopy}><Text style={styles.kicker}>
          {params.source === "scheduled-business-run"
            ? "Scheduled run ready"
            : params.source === "business-run"
              ? "Repeat business run"
              : "Send something"}
        </Text>
        <Text accessibilityRole="header" style={styles.title}>{routeFirst ? leg === "pickup" ? "Where’s the pickup?" : "Where should it go?" : "Where is it going?"}</Text>
        <Text style={styles.step}>{routeFirst && leg === "destination" ? "One step closer to a happy handoff." : "A few quick details. We’ll take it from here."}</Text>
        </View><View style={styles.heroArt}><PickupArtwork kind={leg === "destination" ? "store" : "parcel"} size={72} /></View></View>
        <View accessibilityLabel={routeFirst ? `Step ${leg === "pickup" ? 1 : 2} of 4` : "Step 2 of 4"} style={styles.steps}>
          {(routeFirst ? ["Pickup", "Drop-off", "Item", "Review"] : ["Item", "Route", "Preferences", "Review"]).map((label, index) => {
            const current = routeFirst ? leg === "pickup" ? 0 : 1 : 1;
            return <View key={label} style={styles.stepItem}><View style={[styles.stepLine, index <= current && styles.stepLineActive]} /><Text style={[styles.stepLabel, index === current && styles.stepLabelActive]}>{label}</Text></View>;
          })}
        </View>

        {(!routeFirst || leg === "pickup") && <View style={styles.formCard}>
        <Text style={styles.cardHeading}><Ionicons name="location" size={16} color={palette.brand} />  Collect from</Text>
        <RegionalLocationFields
          label="Pickup"
          onSelectRegion={selectPickupRegion}
          onSelectTown={(town) => {
            setPickupTown(town.name);
            setPickupPostcode(town.postcode);
          }}
          regionId={pickupRegion}
          town={pickupTown}
        />
        <Field label="Exact pickup address" value={pickupAddressLine} onChangeText={setPickupAddressLine} />
        <Text style={styles.contactHeading}>Who’s handing it over?</Text>
        <Field label="Collection contact" value={pickupContactName} onChangeText={setPickupContactName} />
        <Field label="Collection phone" inputMode="tel" value={pickupContactPhone} onChangeText={setPickupContactPhone} />
        </View>}

        {(!routeFirst || leg === "destination") && <View style={styles.formCard}>
        <Text style={styles.cardHeading}><Ionicons name="flag" size={16} color={palette.success} />  Deliver to</Text>
        <RegionalLocationFields
          label="Destination"
          onSelectRegion={selectDestinationRegion}
          onSelectTown={(town) => {
            setDestinationTown(town.name);
            setDestinationPostcode(town.postcode);
          }}
          regionId={destinationRegion}
          town={destinationTown}
        />
        <Field label="Exact destination address" value={destinationAddressLine} onChangeText={setDestinationAddressLine} />
        <Text style={styles.contactHeading}>Who’s receiving it?</Text>
        <Field label="Receiver contact" value={destinationContactName} onChangeText={setDestinationContactName} />
        <Field label="Receiver phone" inputMode="tel" value={destinationContactPhone} onChangeText={setDestinationContactPhone} />
        </View>}

        {(!routeFirst || leg === "destination") && <Disclosure title="Extra stops" summary={waypoints.length ? `${waypoints.length} stops added` : "Optional collections or drop-offs"}>
        <View style={styles.stopHeading}>
          <View style={styles.stopHeadingCopy}>
            <Text style={styles.sectionTitle}>Stops on the way</Text>
            <Text style={styles.stopHelp}>
              Add up to five ordered collections or drop-offs between pickup and destination.
            </Text>
          </View>
          <Text style={styles.stopCount}>{waypoints.length}/5</Text>
        </View>

        {waypoints.map((waypoint, index) => (
          <View key={`waypoint-${index}`} style={styles.stopCard}>
            <View style={styles.stopCardHeader}>
              <View style={styles.stopNumber}>
                <Text style={styles.stopNumberText}>{String(index + 1).padStart(2, "0")}</Text>
              </View>
              <View style={styles.stopCardTitleCopy}>
                <Text style={styles.stopCardTitle}>Intermediate stop</Text>
                <Text style={styles.stopCardMeta}>Visited in this order</Text>
              </View>
              <Pressable
                accessibilityLabel={`Remove stop ${index + 1}`}
                accessibilityRole="button"
                onPress={() => removeWaypoint(index)}
                style={styles.removeStop}
              >
                <Ionicons color={palette.coral} name="close" size={22} />
              </Pressable>
            </View>
            <RegionalLocationFields
              label={`Stop ${index + 1}`}
              onSelectRegion={(regionId) =>
                selectWaypointRegion(index, regionId)
              }
              onSelectTown={(town) => {
                updateWaypoint(index, "town", town.name);
                updateWaypoint(index, "postcode", town.postcode);
              }}
              regionId={waypointRegions[index] ?? ""}
              town={waypoint.town}
            />
            <Field
              label="Exact stop address"
              onChangeText={(value) => updateWaypoint(index, "addressLine", value)}
              value={waypoint.addressLine}
            />
            <Field
              label="Stop contact"
              onChangeText={(value) => updateWaypoint(index, "contactName", value)}
              value={waypoint.contactName}
            />
            <Field
              inputMode="tel"
              label="Stop phone"
              onChangeText={(value) => updateWaypoint(index, "contactPhone", value)}
              value={waypoint.contactPhone}
            />
            <Field
              label="Stop instructions (optional)"
              onChangeText={(value) => updateWaypoint(index, "instructions", value)}
              value={waypoint.instructions}
            />
          </View>
        ))}

        {waypoints.length < 5 ? (
          <Pressable
            accessibilityRole="button"
            onPress={addWaypoint}
            style={({ pressed }) => [
              styles.addStop,
              pressed && styles.actionMuted,
            ]}
          >
            <Ionicons color={palette.cobalt} name="add" size={24} />
            <Text style={styles.addStopText}>Add another stop</Text>
          </Pressable>
        ) : null}

        </Disclosure>}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !valid }}
          disabled={!valid}
          onPress={continueToPreferences}
          style={({ pressed }) => [
            styles.primaryAction,
            (!valid || pressed) && styles.actionMuted,
          ]}
        >
          <Text style={styles.primaryActionText}>{routeFirst ? leg === "pickup" ? "Continue to drop-off" : "Next: what’s the item?" : "Continue to review"}</Text>
          <Ionicons name="arrow-forward" size={21} color={palette.white} />
        </Pressable>
      </ScrollView>
    </TransparentPage>
  );
}

function parseWaypoints(value?: string): DeliveryWaypointInput[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value) as DeliveryWaypointInput[];
    return Array.isArray(parsed) ? parsed.slice(0, 5) : [];
  } catch {
    return [];
  }
}

function isValidWaypoint(waypoint: DeliveryWaypointInput, regionId: string) {
  return (
    isRegionalTown(regionId, waypoint.town, waypoint.postcode) &&
    waypoint.addressLine.trim().length >= 5 &&
    waypoint.contactName.trim().length >= 2 &&
    waypoint.contactPhone.trim().length >= 8 &&
    waypoint.instructions.trim().length <= 500
  );
}

function RegionalLocationFields(props: {
  label: string;
  onSelectRegion: (regionId: string) => void;
  onSelectTown: (town: RegionalTown) => void;
  regionId: string;
  town: string;
}) {
  const [openMenu, setOpenMenu] = useState<"region" | "town" | null>(null);
  const [search, setSearch] = useState("");
  const region = DELIVERY_REGIONS.find(
    (option) => option.id === props.regionId,
  );
  const selectedTown = region?.towns.find(
    (option) => option.name === props.town,
  );
  function open(menu: "region" | "town") {
    setSearch("");
    setOpenMenu(menu);
  }
  const options = (openMenu === "region" ? DELIVERY_REGIONS.map((option) => ({
    key: option.id, label: option.label, meta: `${option.towns.length} towns`, selected: option.id === props.regionId,
    onSelect: () => { props.onSelectRegion(option.id); open("town"); },
  })) : (region?.towns ?? []).map((option) => ({
    key: `${option.name}-${option.postcode}`, label: option.name, meta: option.postcode,
    selected: option.name === selectedTown?.name && option.postcode === selectedTown?.postcode,
    onSelect: () => { props.onSelectTown(option); setOpenMenu(null); },
  }))).filter((option) => `${option.label} ${option.meta}`.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <View>
      <SelectField
        icon="map-outline"
        label={`${props.label} region`}
        onPress={() => open("region")}
        open={openMenu === "region"}
        selected={Boolean(region)}
        value={region?.label ?? "Choose a region"}
      />

      <SelectField
        icon="location-outline"
        disabled={!region}
        label={`${props.label} town`}
        onPress={() => open("town")}
        open={openMenu === "town"}
        selected={Boolean(selectedTown)}
        value={
          selectedTown
            ? `${selectedTown.name} · ${selectedTown.postcode}`
            : region
              ? "Choose a town"
              : "Choose a region first"
        }
      />
      {selectedTown ? (
        <Text style={styles.postcodeHelp}>
          <Ionicons name="checkmark-circle" size={13} color={palette.success} /> Postcode {selectedTown.postcode} sorted. One less thing to remember.
        </Text>
      ) : null}
      <Modal animationType="slide" transparent visible={openMenu !== null} onRequestClose={() => setOpenMenu(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.modalOverlay}>
          <Pressable accessibilityLabel="Close location picker" accessibilityRole="button" onPress={() => setOpenMenu(null)} style={styles.modalBackdrop} />
          <View accessibilityViewIsModal style={styles.locationSheet}>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeading}>
              <View style={styles.sheetHeadingCopy}><Text accessibilityRole="header" style={styles.sheetTitle}>{openMenu === "region" ? "Find your patch" : "Which town?"}</Text><Text style={styles.sheetSubtitle}>{openMenu === "region" ? "Choose a region, then we’ll find your town." : region?.label}</Text></View>
              <Pressable accessibilityLabel="Close location picker" accessibilityRole="button" onPress={() => setOpenMenu(null)} style={styles.sheetClose}><Ionicons name="close" color={palette.ink} size={23} /></Pressable>
            </View>
            <View style={styles.searchControl}>
              <Ionicons name="search-outline" size={21} color={palette.brand} />
              <TextInput accessibilityLabel={openMenu === "region" ? "Search regions" : "Search towns or postcodes"} placeholder={openMenu === "region" ? "Search regions" : "Town or postcode"} placeholderTextColor={palette.subtle} value={search} onChangeText={setSearch} autoCorrect={false} style={styles.searchInput} />
              {search ? <Pressable accessibilityLabel="Clear search" accessibilityRole="button" onPress={() => setSearch("")} style={styles.clearSearch}><Ionicons name="close-circle" color={palette.muted} size={20} /></Pressable> : null}
            </View>
            <FlatList
              data={options}
              extraData={openMenu}
              initialNumToRender={12}
              keyExtractor={(option) => option.key}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              style={styles.locationList}
              contentContainerStyle={styles.locationListContent}
              ListEmptyComponent={<View style={styles.noResults}><Ionicons name="search-outline" size={30} color={palette.brand} /><Text style={styles.cardHeading}>No matches just yet</Text><Text style={styles.sheetSubtitle}>Try a nearby town or a shorter search.</Text></View>}
              renderItem={({ item }) => <Pressable accessibilityRole="button" accessibilityState={{ selected: item.selected }} onPress={item.onSelect} style={({ pressed }) => [styles.selectOption, item.selected && styles.selectOptionSelected, pressed && styles.optionPressed]}>
                <View style={styles.optionIcon}><Ionicons name={openMenu === "region" ? "map-outline" : "location-outline"} size={20} color={palette.brand} /></View>
                <View style={styles.optionCopy}><Text style={styles.selectOptionText}>{item.label}</Text><Text style={styles.selectOptionMeta}>{item.meta}</Text></View>
                <Ionicons name={item.selected ? "checkmark-circle" : "chevron-forward"} size={20} color={item.selected ? palette.brand : palette.subtle} />
              </Pressable>}
            />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

function SelectField(props: {
  icon: "map-outline" | "location-outline";
  disabled?: boolean;
  label: string;
  onPress: () => void;
  open: boolean;
  selected: boolean;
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
        <View style={[styles.controlIcon, props.selected && styles.controlIconSelected]}><Ionicons name={props.icon} size={20} color={props.disabled ? palette.subtle : palette.brand} /></View>
        <View style={styles.controlCopy}><Text style={styles.controlLabel}>{props.label}</Text><Text style={[styles.selectValue, !props.selected && styles.selectValueMuted]}>{props.value}</Text></View>
        <Ionicons
          color={props.disabled ? palette.subtle : palette.ink}
          name="chevron-down"
          size={20}
        />
      </Pressable>
    </View>
  );
}

function Field(props: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  inputMode?: "text" | "numeric" | "decimal" | "tel";
}) {
  const [focused, setFocused] = useState(false);
  const phone = props.inputMode === "tel";
  const address = props.label.includes("address");
  return (
    <View style={[styles.field, focused && styles.fieldFocused]}>
      <Ionicons name={phone ? "call-outline" : address ? "home-outline" : props.label.includes("instructions") ? "chatbubble-outline" : "person-outline"} color={focused ? palette.brand : palette.muted} size={20} />
      <View style={styles.controlCopy}><Text style={styles.controlLabel}>{props.label}</Text>
      <TextInput
        accessibilityLabel={props.label}
        inputMode={props.inputMode}
        onChangeText={props.onChangeText}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder={phone ? "Mobile number" : address ? "Street number and street" : props.label.includes("instructions") ? "Anything helpful to know?" : "Their name"}
        placeholderTextColor={palette.subtle}
        style={styles.input}
        value={props.value}
      /></View>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { backgroundColor: palette.canvas, flex: 1 },
  page: { alignSelf: "center", maxWidth: 480, paddingBottom: 40, paddingHorizontal: space.lg, paddingTop: 14, width: "100%" },
  backAction: { alignItems: "center", flexDirection: "row", gap: 7, minHeight: 44, alignSelf: "flex-start" },
  back: { color: colours.primary, fontFamily: type.label, fontSize: 14 },
  formHero: { flexDirection: "row", alignItems: "center", gap: 8, marginVertical: 12 },
  heroCopy: { flex: 1 },
  heroArt: { backgroundColor: "#FFF0D9", borderRadius: 24, width: 72, height: 80, alignItems: "center", justifyContent: "center", transform: [{ rotate: "5deg" }] },
  kicker: { color: colours.primary, fontFamily: type.strong, fontSize: 11, marginBottom: 7, letterSpacing: 0.7, textTransform: "uppercase" },
  title: { color: colours.text, fontFamily: type.display, fontSize: 28, letterSpacing: -0.9, lineHeight: 32 },
  step: { color: colours.muted, fontFamily: type.body, fontSize: 12, lineHeight: 18, marginTop: 8 },
  steps: { flexDirection: "row", gap: 8, marginBottom: 22, marginTop: 7 },
  stepItem: { flex: 1, gap: 7 },
  stepLine: { height: 5, borderRadius: 5, backgroundColor: palette.outline },
  stepLineActive: { backgroundColor: palette.brand },
  stepLabel: { color: palette.muted, fontFamily: type.label, fontSize: 11 },
  stepLabelActive: { color: palette.brand, fontFamily: type.strong },
  formCard: { backgroundColor: palette.white, padding: 15, borderRadius: 24, marginBottom: 14 },
  cardHeading: { color: palette.ink, fontFamily: type.strong, fontSize: 16, marginBottom: 15 },
  contactHeading: { color: palette.ink, fontFamily: type.strong, fontSize: 13, marginTop: 9, marginBottom: 12 },
  sectionTitle: { color: colours.text, fontFamily: type.strong, fontSize: typeSize.subheading, marginBottom: 12, marginTop: 10 },
  stopHeading: { alignItems: "flex-start", flexDirection: "row", gap: 12, justifyContent: "space-between", marginTop: 8 },
  stopHeadingCopy: { flex: 1 },
  stopHelp: { color: colours.muted, fontFamily: "Inter_400Regular", fontSize: 13, lineHeight: 19, marginBottom: 14, marginTop: -7 },
  stopCount: { color: palette.cobalt, fontFamily: "Inter_700Bold", fontSize: 18, marginTop: 10 },
  stopCard: { backgroundColor: palette.surface, borderRadius: radius.large, marginBottom: 14, padding: 16, ...shadow.card },
  stopCardHeader: { alignItems: "center", flexDirection: "row", marginBottom: 15 },
  stopNumber: { alignItems: "center", backgroundColor: palette.brandSoft, borderRadius: radius.medium, height: 44, justifyContent: "center", width: 44 },
  stopNumberText: { color: palette.brand, fontFamily: type.strong, fontSize: 18 },
  stopCardTitleCopy: { flex: 1, marginLeft: 11 },
  stopCardTitle: { color: palette.ink, fontFamily: type.strong, fontSize: 16 },
  stopCardMeta: { color: palette.muted, fontFamily: "Inter_400Regular", fontSize: 12, marginTop: 2 },
  removeStop: { alignItems: "center", backgroundColor: palette.dangerSoft, borderRadius: radius.pill, height: 40, justifyContent: "center", width: 40 },
  addStop: { alignItems: "center", backgroundColor: palette.brandSoft, borderRadius: radius.pill, flexDirection: "row", gap: 9, justifyContent: "center", marginBottom: 22, minHeight: 54 },
  addStopText: { color: palette.cobalt, fontFamily: type.strong, fontSize: 15 },
  selectField: { marginBottom: 10 },
  selectControl: { alignItems: "center", backgroundColor: "#F3F5FA", borderColor: "#F3F5FA", borderRadius: 17, borderWidth: 1.5, flexDirection: "row", gap: 10, minHeight: 70, padding: 11 },
  selectControlOpen: { borderColor: palette.brand },
  selectControlDisabled: { opacity: 0.6 },
  controlIcon: { width: 34, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: palette.white },
  controlIconSelected: { backgroundColor: "#E2EAFF" },
  controlCopy: { flex: 1, minWidth: 0 },
  controlLabel: { color: palette.muted, fontFamily: type.label, fontSize: 11, marginBottom: 4 },
  selectValue: { color: palette.ink, fontFamily: type.strong, fontSize: 15, lineHeight: 21 },
  selectValueMuted: { color: palette.subtle },
  modalOverlay: { flex: 1, justifyContent: "flex-end", alignItems: "center" },
  modalBackdrop: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: "rgba(19,30,54,0.4)" },
  locationSheet: { backgroundColor: palette.white, borderTopLeftRadius: 30, borderTopRightRadius: 30, width: "100%", maxWidth: 560, height: "83%", maxHeight: 690, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 24 },
  sheetHandle: { width: 38, height: 4, borderRadius: 4, backgroundColor: palette.outline, alignSelf: "center", marginBottom: 18 },
  sheetHeading: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 18 },
  sheetHeadingCopy: { flex: 1, gap: 5 },
  sheetTitle: { color: palette.ink, fontFamily: type.display, fontSize: 26, letterSpacing: -0.7 },
  sheetSubtitle: { color: palette.muted, fontFamily: type.body, fontSize: 13, lineHeight: 19 },
  sheetClose: { width: 44, height: 44, backgroundColor: palette.canvas, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  searchControl: { backgroundColor: "#EFF3FF", borderRadius: 18, paddingLeft: 14, paddingRight: 6, flexDirection: "row", alignItems: "center", gap: 10, minHeight: 56, marginBottom: 14 },
  searchInput: { flex: 1, minWidth: 0, fontFamily: type.body, fontSize: 16, color: palette.ink, minHeight: 54, outlineWidth: 0 },
  clearSearch: { width: 44, height: 44, justifyContent: "center", alignItems: "center" },
  locationList: { flex: 1 },
  locationListContent: { paddingBottom: 20 },
  noResults: { paddingVertical: 28, alignItems: "center", gap: 12 },
  selectOption: { alignItems: "center", borderRadius: 17, flexDirection: "row", minHeight: 72, padding: 12, gap: 12, marginBottom: 5 },
  selectOptionSelected: { backgroundColor: palette.brandSoft },
  optionPressed: { backgroundColor: "#F3F5FA" },
  optionIcon: { width: 38, height: 40, borderRadius: 13, backgroundColor: "#EDF1FA", alignItems: "center", justifyContent: "center" },
  optionCopy: { flex: 1, gap: 4 },
  selectOptionText: { color: palette.ink, fontFamily: type.strong, fontSize: 16 },
  selectOptionMeta: { color: palette.muted, fontFamily: type.body, fontSize: 12 },
  postcodeHelp: { color: palette.success, fontFamily: type.body, fontSize: 11, lineHeight: 16, marginBottom: 12, marginHorizontal: 4 },
  field: { marginBottom: 10, flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#F3F5FA", borderWidth: 1.5, borderColor: "#F3F5FA", borderRadius: 17, minHeight: 70, paddingLeft: 15, paddingRight: 11, paddingVertical: 10 },
  fieldFocused: { borderColor: palette.brand, backgroundColor: "#F8FAFF" },
  input: { color: colours.text, fontFamily: type.label, fontSize: 16, minHeight: 26, padding: 0, outlineWidth: 0 },
  primaryAction: { alignItems: "center", backgroundColor: palette.brand, borderRadius: 18, flexDirection: "row", gap: 12, justifyContent: "center", marginTop: 8, minHeight: 58, paddingHorizontal: 12 },
  primaryActionText: { color: palette.white, fontFamily: type.strong, fontSize: 16, flexShrink: 1 },
  actionMuted: { opacity: 0.55 },
});
