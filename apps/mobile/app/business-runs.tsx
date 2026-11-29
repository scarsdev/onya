import { Ionicons } from "@expo/vector-icons";
import { Disclosure } from "../components/Disclosure";
import { Link, useFocusEffect, useRouter } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { EdgeToEdgeSafeArea } from "../components/EdgeToEdgeSafeArea";
import {
  getBusinessRunDashboard,
  rescheduleBusinessRun,
  repeatBusinessRun,
  reviewScheduledBusinessRun,
  setBusinessRunScheduleActive,
  skipScheduledBusinessRun,
} from "../lib/businessRuns";
import type {
  BusinessRunDashboard,
  BusinessRunInstance,
  BusinessRunSchedule,
  BusinessRunTemplate,
} from "../lib/businessRuns";
import { palette, radius, shadow, space, type, typeSize } from "../lib/theme";

const weekdayNames = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

type UpcomingRun = {
  date: Date;
  schedule: BusinessRunSchedule;
  template: BusinessRunTemplate;
};

export default function BusinessRunsScreen() {
  const router = useRouter();
  const [dashboard, setDashboard] = useState<BusinessRunDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [repeatingId, setRepeatingId] = useState<string | null>(null);
  const [workingInstanceId, setWorkingInstanceId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setDashboard(await getBusinessRunDashboard());
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not load business runs",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadDashboard();
    }, [loadDashboard]),
  );

  const week = useMemo(() => {
    const today = startOfDay(new Date());
    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(today);
      date.setDate(today.getDate() + index);
      return date;
    });
  }, []);

  const upcoming = useMemo(
    () => buildUpcomingRuns(dashboard, week[0] ?? new Date()).slice(0, 4),
    [dashboard, week],
  );

  const actionInstances = useMemo(
    () =>
      dashboard?.instances.filter(
        (instance) =>
          instance.source === "schedule" &&
          instance.request_id &&
          ["draft_ready", "reviewing", "rescheduled"].includes(instance.status),
      ) ?? [],
    [dashboard],
  );

  function openTemplateDraft(
    template: BusinessRunTemplate,
    requestId: string,
    source: "business-run" | "scheduled-business-run",
    scheduledPickupAt?: string | null,
  ) {
    const supplier = dashboard?.suppliers.find(
      (item) => item.id === template.supplier_id,
    );
    if (!supplier) {
      setError("The supplier for this run is unavailable");
      return;
    }

    router.push({
      pathname: "/requests/new/route",
      params: {
        bounty: (template.bounty_cents / 100).toFixed(2),
        destinationAddressLine: template.destination_address_line,
        destinationContactName: template.destination_contact_name,
        destinationContactPhone: template.destination_contact_phone,
        destinationPostcode: template.destination_postcode,
        destinationTown: template.destination_town,
        pickupAddressLine: supplier.address_line,
        pickupContactName: supplier.contact_name,
        pickupContactPhone: supplier.contact_phone,
        pickupPostcode: supplier.postcode,
        pickupTown: supplier.town,
        requestId,
        scheduledPickupAt: scheduledPickupAt ?? undefined,
        source,
      },
    });
  }

  async function repeatRun(template: BusinessRunTemplate) {
    setRepeatingId(template.id);
    setError(null);
    setNotice(null);
    try {
      const requestId = await repeatBusinessRun(template.id);
      openTemplateDraft(template, requestId, "business-run");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not repeat run");
    } finally {
      setRepeatingId(null);
    }
  }

  async function reviewScheduledRun(instance: BusinessRunInstance) {
    const template = dashboard?.templates.find(
      (item) => item.id === instance.template_id,
    );
    if (!template) return;

    setWorkingInstanceId(instance.id);
    setError(null);
    setNotice(null);
    try {
      const requestId = await reviewScheduledBusinessRun(instance.id);
      openTemplateDraft(
        template,
        requestId,
        "scheduled-business-run",
        instance.scheduled_pickup_at,
      );
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not open the scheduled run",
      );
    } finally {
      setWorkingInstanceId(null);
    }
  }

  async function moveScheduledRun(instance: BusinessRunInstance) {
    if (!instance.scheduled_pickup_at) return;
    const nextPickup = new Date(instance.scheduled_pickup_at);
    nextPickup.setDate(nextPickup.getDate() + 1);

    setWorkingInstanceId(instance.id);
    setError(null);
    setNotice(null);
    try {
      await rescheduleBusinessRun(instance.id, nextPickup.toISOString());
      await loadDashboard();
      setNotice("Run moved forward one day");
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not reschedule run",
      );
    } finally {
      setWorkingInstanceId(null);
    }
  }

  async function skipScheduledRun(instance: BusinessRunInstance) {
    setWorkingInstanceId(instance.id);
    setError(null);
    setNotice(null);
    try {
      await skipScheduledBusinessRun(instance.id);
      await loadDashboard();
      setNotice("This run was skipped");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not skip run");
    } finally {
      setWorkingInstanceId(null);
    }
  }

  async function toggleSchedule(schedule: BusinessRunSchedule, active: boolean) {
    if (!dashboard) return;
    setError(null);
    setDashboard({
      ...dashboard,
      schedules: dashboard.schedules.map((item) =>
        item.id === schedule.id ? { ...item, active } : item,
      ),
    });
    try {
      await setBusinessRunScheduleActive(schedule.id, active);
      setNotice(active ? "Schedule resumed" : "Schedule paused");
    } catch (caught) {
      setDashboard({
        ...dashboard,
        schedules: dashboard.schedules,
      });
      setError(
        caught instanceof Error ? caught.message : "Could not update schedule",
      );
    }
  }

  const activeSchedules =
    dashboard?.schedules.filter((schedule) => schedule.active).length ?? 0;
  const weeklyCommitment =
    dashboard?.templates.reduce((total, template) => {
      const schedule = dashboard.schedules.find(
        (item) => item.template_id === template.id && item.active,
      );
      return total + (schedule?.weekdays.length ?? 0) * template.bounty_cents;
    }, 0) ?? 0;

  return (
    <EdgeToEdgeSafeArea
      bottomColor={palette.canvas}
      extendThroughBottom
      extendThroughTop
      topColor={palette.canvas}
    >
      <View style={styles.shell}>
        <ScrollView
          contentContainerStyle={[
            styles.page,
            { paddingBottom: 24 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.hero}>
            <View style={styles.heroTop}>
              <Link href="/" style={styles.brand}>
                ONYA
              </Link>
              <View style={styles.heroTools}>
                <Link asChild href="/how-onya-works">
                  <Pressable
                    accessibilityLabel="Open how ONYA works"
                    accessibilityRole="link"
                    style={styles.helpAction}
                  >
                    <Ionicons color={palette.ink} name="help-circle-outline" size={21} />
                  </Pressable>
                </Link>
                <View style={styles.modeMark}>
                  <Ionicons color={palette.brand} name="business-outline" size={18} />
                  <Text style={styles.modeMarkText}>Business runs</Text>
                </View>
              </View>
            </View>
            <Text style={styles.eyebrow}>Repeat routes, less admin</Text>
            <Text style={styles.title}>Keep regular deliveries moving.</Text>
            <Text style={styles.subtitle}>
              Post a delivery, then save it as a repeat run. Manage your
              suppliers and schedules here.
            </Text>
            <Link asChild href="/requests/new">
              <Pressable accessibilityRole="link" style={styles.createAction}>
                <Text style={styles.createActionText}>Post a delivery to repeat</Text>
                <Ionicons color={palette.white} name="add-outline" size={24} />
              </Pressable>
            </Link>
        <Link asChild href="/distribution?mode=customer">
          <Pressable accessibilityRole="link" style={styles.manageAction}>
            <Text style={styles.manageActionText}>Letterbox campaigns</Text>
            <Ionicons color={palette.ink} name="mail-outline" size={20} />
          </Pressable>
        </Link>
        <Link asChild href="/business">
              <Pressable accessibilityRole="link" style={styles.manageAction}>
                <Text style={styles.manageActionText}>Team & billing</Text>
                <Ionicons
                  color={palette.ink}
                  name="people-outline"
                  size={20}
                />
              </Pressable>
            </Link>
          </View>

          {upcoming.length > 0 ? <View style={styles.weekRail}>
            {week.map((date, index) => {
              const hasRun = upcoming.some(
                (run) => sameDay(run.date, date),
              );
              return (
                <View
                  key={date.toISOString()}
                  style={[styles.day, index === 0 ? styles.dayToday : null]}
                >
                  <Text
                    style={[
                      styles.dayName,
                      index === 0 ? styles.dayTextToday : null,
                    ]}
                  >
                    {weekdayNames[date.getDay()]}
                  </Text>
                  <Text
                    style={[
                      styles.dayNumber,
                      index === 0 ? styles.dayTextToday : null,
                    ]}
                  >
                    {date.getDate()}
                  </Text>
                  <View
                    style={[
                      styles.daySignal,
                      hasRun ? styles.daySignalActive : null,
                    ]}
                  />
                </View>
              );
            })}
          </View> : null}

          {loading ? (
            <View style={styles.loading}>
              <ActivityIndicator color={palette.cobalt} />
            </View>
          ) : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {notice ? <Text style={styles.notice}>{notice}</Text> : null}

          {!loading && dashboard && dashboard.templates.length === 0 && dashboard.suppliers.length === 0 ? <EmptyRow text="Start with one delivery. Once saved as a repeat run, your routes and schedules will appear here." /> : null}
          {!loading && dashboard && (dashboard.templates.length > 0 || dashboard.suppliers.length > 0) ? (
            <>
              {actionInstances.length > 0 ? (
                <Disclosure title="Action needed" summary={`${actionInstances.length} runs to review, reschedule or skip`} defaultOpen={actionInstances.length <= 3}>
                  {actionInstances.map((instance) => {
                    const template = dashboard.templates.find(
                      (item) => item.id === instance.template_id,
                    );
                    const supplier = dashboard.suppliers.find(
                      (item) => item.id === template?.supplier_id,
                    );
                    if (!template || !instance.scheduled_pickup_at) return null;
                    const pickupDate = new Date(instance.scheduled_pickup_at);
                    const working = workingInstanceId === instance.id;
                    return (
                      <View key={instance.id} style={styles.actionCard}>
                        <View style={styles.actionCardTop}>
                          <View style={styles.actionDate}>
                            <Text style={styles.actionDateDay}>
                              {weekdayNames[pickupDate.getDay()]}
                            </Text>
                            <Text style={styles.actionDateNumber}>
                              {pickupDate.getDate()}
                            </Text>
                          </View>
                          <View style={styles.actionCopy}>
                            <Text style={styles.actionStatus}>
                              {instance.status === "rescheduled"
                                ? "Rescheduled"
                                : instance.status === "reviewing"
                                  ? "Review started"
                                  : "Draft ready"}
                            </Text>
                            <Text style={styles.actionName}>{template.name}</Text>
                            <Text style={styles.actionMeta}>
                              {formatDateTime(instance.scheduled_pickup_at)} ·{" "}
                              {supplier?.town.toUpperCase()} →{" "}
                              {template.destination_town.toUpperCase()}
                            </Text>
                          </View>
                          <Text style={styles.actionPrice}>
                            ${(template.bounty_cents / 100).toFixed(0)}
                          </Text>
                        </View>
                        <Pressable
                          accessibilityLabel={`Review and post ${template.name}`}
                          accessibilityRole="button"
                          disabled={working}
                          onPress={() => void reviewScheduledRun(instance)}
                          style={({ pressed }) => [
                            styles.reviewAction,
                            pressed ? styles.actionPressed : null,
                          ]}
                        >
                          {working ? (
                            <ActivityIndicator color={palette.white} />
                          ) : (
                            <>
                              <Text style={styles.reviewActionText}>
                                Review & post
                              </Text>
                              <Ionicons
                                color={palette.white}
                                name="arrow-forward-outline"
                                size={22}
                              />
                            </>
                          )}
                        </Pressable>
                        <View style={styles.secondaryActions}>
                          <Pressable
                            accessibilityLabel={`Move ${template.name} forward one day`}
                            accessibilityRole="button"
                            disabled={working}
                            onPress={() => void moveScheduledRun(instance)}
                            style={styles.secondaryAction}
                          >
                            <Ionicons
                              color={palette.black}
                              name="calendar-outline"
                              size={17}
                            />
                            <Text style={styles.secondaryActionText}>
                              Move +1 day
                            </Text>
                          </Pressable>
                          <Pressable
                            accessibilityLabel={`Skip ${template.name}`}
                            accessibilityRole="button"
                            disabled={working}
                            onPress={() => void skipScheduledRun(instance)}
                            style={styles.secondaryAction}
                          >
                            <Ionicons
                              color={palette.black}
                              name="play-skip-forward-outline"
                              size={17}
                            />
                            <Text style={styles.secondaryActionText}>Skip</Text>
                          </Pressable>
                        </View>
                      </View>
                    );
                  })}
                </Disclosure>
              ) : null}

              <SectionHeader
                count={`${activeSchedules} live`}
                title="Upcoming routes"
              />
              {upcoming.length === 0 ? (
                <EmptyRow text="No active schedules yet" />
              ) : (
                upcoming.map((run, index) => {
                  const supplier = dashboard.suppliers.find(
                    (item) => item.id === run.template.supplier_id,
                  );
                  return (
                    <View
                      key={`${run.schedule.id}-${run.date.toISOString()}`}
                      style={styles.upcomingRow}
                    >
                      <View
                        style={[
                          styles.routeIndex,
                          index === 0 ? styles.routeIndexActive : null,
                        ]}
                      >
                        <Text style={styles.routeIndexDay}>
                          {weekdayNames[run.date.getDay()]}
                        </Text>
                        <Text style={styles.routeIndexNumber}>
                          {String(run.date.getDate()).padStart(2, "0")}
                        </Text>
                      </View>
                      <View style={styles.routeBody}>
                        <View style={styles.routeTop}>
                          <Text style={styles.routeTime}>
                            {formatTime(run.schedule.local_pickup_time)}
                          </Text>
                          <Text style={styles.routePrice}>
                            ${(run.template.bounty_cents / 100).toFixed(0)}
                          </Text>
                        </View>
                        <Text style={styles.routeName}>{run.template.name}</Text>
                        <Text style={styles.routeMeta}>
                          {supplier?.town.toUpperCase()} →{" "}
                          {run.template.destination_town.toUpperCase()} ·{" "}
                          {run.template.quantity} {run.template.quantity_unit}
                        </Text>
                      </View>
                    </View>
                  );
                })
              )}

              <SectionHeader
                count={`${dashboard.templates.length} saved`}
                title="Saved runs"
              />
              {dashboard.templates.map((template) => {
                const supplier = dashboard.suppliers.find(
                  (item) => item.id === template.supplier_id,
                );
                const schedule = dashboard.schedules.find(
                  (item) => item.template_id === template.id,
                );
                return (
                  <View key={template.id} style={styles.template}>
                    <View style={styles.templateTop}>
                      <View style={styles.templateCopy}>
                        <Text style={styles.templateKicker}>
                          {supplier?.name ?? "Supplier"}
                        </Text>
                        <Text style={styles.templateName}>{template.name}</Text>
                        <Text style={styles.templateMeta}>
                          {template.quantity} {template.quantity_unit} ·{" "}
                          {template.approximate_weight_kg} KG ·{" "}
                          {template.temperature_controlled ? "CHILLED" : "AMBIENT"}
                        </Text>
                      </View>
                      <Text style={styles.templatePrice}>
                        ${(template.bounty_cents / 100).toFixed(0)}
                      </Text>
                    </View>
                    {schedule ? (
                      <View style={styles.scheduleRow}>
                        <View>
                          <Text style={styles.scheduleLabel}>Automatic schedule</Text>
                          <Text style={styles.scheduleDays}>
                            {schedule.weekdays
                              .map((day) => weekdayNames[day % 7])
                              .join(" / ")}{" "}
                            · {formatTime(schedule.local_pickup_time)}
                          </Text>
                        </View>
                        <Switch
                          accessibilityLabel={`Toggle ${template.name} schedule`}
                          onValueChange={(active) =>
                            void toggleSchedule(schedule, active)
                          }
                          trackColor={{
                            false: palette.outline,
                            true: palette.cobalt,
                          }}
                          thumbColor={palette.white}
                          value={schedule.active}
                        />
                      </View>
                    ) : null}
                    <Pressable
                      accessibilityLabel={`Repeat ${template.name}`}
                      accessibilityRole="button"
                      disabled={repeatingId === template.id}
                      onPress={() => void repeatRun(template)}
                      style={({ pressed }) => [
                        styles.repeatAction,
                        pressed ? styles.actionPressed : null,
                      ]}
                    >
                      {repeatingId === template.id ? (
                        <ActivityIndicator color={palette.brand} />
                      ) : (
                        <>
                          <Text style={styles.repeatActionText}>Repeat run</Text>
                          <Ionicons
                            color={palette.brand}
                            name="arrow-forward-outline"
                            size={23}
                          />
                        </>
                      )}
                    </Pressable>
                  </View>
                );
              })}

              <SectionHeader
                count={`${dashboard.suppliers.length} saved`}
                title="Suppliers"
              />
              {dashboard.suppliers.map((supplier, index) => (
                <View key={supplier.id} style={styles.supplierRow}>
                  <Text style={styles.supplierIndex}>
                    {String(index + 1).padStart(2, "0")}
                  </Text>
                  <View style={styles.supplierCopy}>
                    <Text style={styles.supplierName}>{supplier.name}</Text>
                    <Text style={styles.supplierMeta}>
                      {supplier.category_label} · {supplier.town.toUpperCase()}{" "}
                      {supplier.postcode}
                    </Text>
                  </View>
                  <Ionicons
                    color={palette.coral}
                    name="location-outline"
                    size={24}
                  />
                </View>
              ))}

              <View style={styles.summary}>
                <Text style={styles.summaryLabel}>Planned this week</Text>
                <Text style={styles.summaryAmount}>
                  ${(weeklyCommitment / 100).toFixed(0)}
                </Text>
                <View style={styles.summaryMeta}>
                  <Text style={styles.summaryMetaText}>
                    {upcoming.length} upcoming
                  </Text>
                  <Text style={styles.summaryMetaText}>
                    {dashboard.runsCreated} repeated
                  </Text>
                </View>
              </View>
            </>
          ) : null}
        </ScrollView>
      </View>
    </EdgeToEdgeSafeArea>
  );
}

function SectionHeader({ count, title }: { count: string; title: string }) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <Text style={styles.sectionCount}>{count}</Text>
    </View>
  );
}

function EmptyRow({ text }: { text: string }) {
  return (
    <View style={styles.emptyRow}>
      <Text style={styles.emptyText}>{text}</Text>
    </View>
  );
}

function startOfDay(date: Date) {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  return result;
}

function sameDay(left: Date, right: Date) {
  return left.toDateString() === right.toDateString();
}

function formatTime(value: string) {
  const [hourValue = "0", minuteValue = "00"] = value.split(":");
  const hour = Number(hourValue);
  const suffix = hour >= 12 ? "PM" : "AM";
  return `${hour % 12 || 12}:${minuteValue} ${suffix}`;
}

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("en-AU", {
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    month: "short",
    weekday: "short",
  })
    .format(new Date(value))
    .toUpperCase();
}

function buildUpcomingRuns(
  dashboard: BusinessRunDashboard | null,
  firstDay: Date,
): UpcomingRun[] {
  if (!dashboard) return [];
  const runs: UpcomingRun[] = [];
  for (let offset = 0; offset < 14; offset += 1) {
    const date = new Date(firstDay);
    date.setDate(firstDay.getDate() + offset);
    const isoWeekday = date.getDay() === 0 ? 7 : date.getDay();
    for (const schedule of dashboard.schedules) {
      if (!schedule.active || !schedule.weekdays.includes(isoWeekday)) continue;
      const template = dashboard.templates.find(
        (item) => item.id === schedule.template_id && item.active,
      );
      if (template) runs.push({ date, schedule, template });
    }
  }
  return runs.sort((left, right) => {
    const dateDifference = left.date.getTime() - right.date.getTime();
    return dateDifference || left.schedule.local_pickup_time.localeCompare(
      right.schedule.local_pickup_time,
    );
  });
}

const styles = StyleSheet.create({
  shell: {
    alignSelf: "center",
    backgroundColor: palette.canvas,
    flex: 1,
    maxWidth: 480,
    width: "100%",
  },
  page: { paddingBottom: 28 },
  hero: {
    backgroundColor: palette.surface,
    borderRadius: radius.large,
    marginHorizontal: space.lg,
    marginTop: space.sm,
    padding: space.xl,
    ...shadow.card,
  },
  heroTop: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  heroTools: { alignItems: "center", flexDirection: "row", gap: 8 },
  helpAction: {
    alignItems: "center",
    backgroundColor: palette.surfaceMuted,
    borderRadius: radius.pill,
    height: 40,
    justifyContent: "center",
    width: 40,
  },
  brand: {
    color: palette.ink,
    fontFamily: type.display,
    fontSize: 34,
    letterSpacing: -2,
  },
  modeMark: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderRadius: radius.pill,
    flexDirection: "row",
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  modeMarkText: {
    color: palette.brand,
    fontFamily: type.label,
    fontSize: 12,
  },
  eyebrow: {
    color: palette.brand,
    fontFamily: type.label,
    fontSize: typeSize.meta,
    marginTop: space.xxxl,
  },
  title: {
    color: palette.ink,
    fontFamily: type.display,
    fontSize: 36,
    letterSpacing: -1.8,
    lineHeight: 39,
    marginTop: space.sm,
  },
  subtitle: {
    color: palette.muted,
    fontFamily: type.body,
    fontSize: typeSize.body,
    lineHeight: 23,
    marginTop: space.md,
    maxWidth: 340,
  },
  createAction: {
    alignItems: "center",
    backgroundColor: palette.brand,
    borderRadius: radius.pill,
    flexDirection: "row",
    gap: 10,
    justifyContent: "center",
    marginTop: space.xl,
    minHeight: 52,
    paddingHorizontal: 18,
  },
  createActionText: {
    color: palette.white,
    fontFamily: type.strong,
    fontSize: typeSize.body,
  },
  manageAction: {
    alignItems: "center",
    alignSelf: "center",
    flexDirection: "row",
    gap: 8,
    marginTop: space.lg,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  manageActionText: {
    color: palette.ink,
    fontFamily: type.label,
    fontSize: typeSize.meta,
  },
  weekRail: {
    backgroundColor: palette.surface,
    borderRadius: radius.large,
    flexDirection: "row",
    marginHorizontal: space.lg,
    marginTop: space.md,
    minHeight: 76,
    overflow: "hidden",
    ...shadow.card,
  },
  day: {
    alignItems: "center",
    flex: 1,
    justifyContent: "center",
  },
  dayToday: {
    backgroundColor: palette.brandSoft,
    borderRadius: radius.medium,
    margin: 5,
  },
  dayName: {
    color: palette.muted,
    fontFamily: type.label,
    fontSize: 12,
  },
  dayNumber: {
    color: palette.ink,
    fontFamily: type.strong,
    fontSize: 20,
    marginTop: 2,
  },
  dayTextToday: { color: palette.brand },
  daySignal: {
    backgroundColor: "transparent",
    height: 4,
    marginTop: 5,
    width: 14,
  },
  daySignalActive: { backgroundColor: palette.cobalt },
  loading: { padding: 36 },
  error: {
    backgroundColor: palette.dangerSoft,
    borderRadius: radius.medium,
    color: palette.danger,
    fontFamily: type.label,
    marginHorizontal: space.lg,
    marginTop: space.md,
    padding: 14,
  },
  notice: {
    backgroundColor: palette.brandSoft,
    borderRadius: radius.medium,
    color: palette.cobalt,
    fontFamily: type.label,
    marginHorizontal: space.lg,
    marginTop: space.md,
    padding: 12,
    textAlign: "center",
  },
  sectionHeader: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: space.xxl,
    paddingHorizontal: space.xl,
    paddingVertical: space.sm,
  },
  sectionTitle: {
    color: palette.ink,
    fontFamily: type.strong,
    fontSize: typeSize.subheading,
  },
  sectionCount: {
    backgroundColor: palette.surfaceMuted,
    borderRadius: radius.pill,
    color: palette.muted,
    fontFamily: type.label,
    fontSize: typeSize.caption,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  actionCard: {
    backgroundColor: palette.surface,
    borderRadius: radius.large,
    marginHorizontal: space.lg,
    marginTop: space.sm,
    padding: space.lg,
    ...shadow.card,
  },
  actionCardTop: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
  },
  actionDate: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderRadius: radius.medium,
    height: 68,
    justifyContent: "center",
    width: 58,
  },
  actionDateDay: {
    color: palette.brand,
    fontFamily: type.label,
    fontSize: 12,
  },
  actionDateNumber: {
    color: palette.brand,
    fontFamily: type.strong,
    fontSize: 29,
  },
  actionCopy: { flex: 1 },
  actionStatus: {
    color: palette.cobalt,
    fontFamily: type.label,
    fontSize: 12,
  },
  actionName: {
    color: palette.ink,
    fontFamily: type.strong,
    fontSize: 17,
    marginTop: 3,
  },
  actionMeta: {
    color: palette.muted,
    fontFamily: type.body,
    fontSize: 12,
    marginTop: 5,
  },
  actionPrice: {
    color: palette.ink,
    fontFamily: type.strong,
    fontSize: 25,
  },
  reviewAction: {
    alignItems: "center",
    backgroundColor: palette.brand,
    borderRadius: radius.pill,
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 12,
    minHeight: 48,
    paddingHorizontal: 14,
  },
  reviewActionText: {
    color: palette.white,
    fontFamily: type.strong,
    fontSize: 15,
  },
  secondaryActions: {
    flexDirection: "row",
    gap: space.sm,
    marginTop: space.sm,
  },
  secondaryAction: {
    alignItems: "center",
    backgroundColor: palette.surfaceMuted,
    borderRadius: radius.pill,
    flex: 1,
    flexDirection: "row",
    gap: 7,
    justifyContent: "center",
    minHeight: 42,
  },
  secondaryActionText: {
    color: palette.ink,
    fontFamily: type.label,
    fontSize: 12,
  },
  upcomingRow: {
    backgroundColor: palette.surface,
    borderRadius: radius.large,
    flexDirection: "row",
    marginHorizontal: space.lg,
    marginTop: space.sm,
    minHeight: 118,
    overflow: "hidden",
    ...shadow.card,
  },
  routeIndex: {
    alignItems: "center",
    backgroundColor: palette.surfaceMuted,
    justifyContent: "center",
    width: 72,
  },
  routeIndexActive: { backgroundColor: palette.brandSoft },
  routeIndexDay: {
    color: palette.muted,
    fontFamily: type.label,
    fontSize: 12,
  },
  routeIndexNumber: {
    color: palette.ink,
    fontFamily: type.strong,
    fontSize: 34,
  },
  routeBody: { flex: 1, justifyContent: "center", padding: 13 },
  routeTop: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  routeTime: {
    color: palette.cobalt,
    fontFamily: type.label,
    fontSize: 13,
  },
  routePrice: {
    color: palette.ink,
    fontFamily: type.strong,
    fontSize: 24,
  },
  routeName: {
    color: palette.ink,
    fontFamily: type.strong,
    fontSize: 17,
    marginTop: 4,
  },
  routeMeta: {
    color: palette.muted,
    fontFamily: type.body,
    fontSize: 12,
    marginTop: 7,
  },
  template: {
    backgroundColor: palette.surface,
    borderRadius: radius.large,
    marginHorizontal: space.lg,
    marginTop: space.sm,
    padding: space.lg,
    ...shadow.card,
  },
  templateTop: { flexDirection: "row", gap: 12 },
  templateCopy: { flex: 1 },
  templateKicker: {
    color: palette.cobalt,
    fontFamily: type.label,
    fontSize: 12,
  },
  templateName: {
    color: palette.ink,
    fontFamily: type.strong,
    fontSize: 20,
    lineHeight: 23,
    marginTop: 4,
  },
  templateMeta: {
    color: palette.muted,
    fontFamily: type.body,
    fontSize: 12,
    marginTop: 8,
  },
  templatePrice: {
    color: palette.ink,
    fontFamily: type.strong,
    fontSize: 31,
  },
  scheduleRow: {
    alignItems: "center",
    backgroundColor: palette.surfaceMuted,
    borderRadius: radius.medium,
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 15,
    padding: 11,
  },
  scheduleLabel: {
    color: palette.ink,
    fontFamily: type.label,
    fontSize: 12,
  },
  scheduleDays: {
    color: palette.ink,
    fontFamily: type.strong,
    fontSize: 12,
    marginTop: 3,
  },
  repeatAction: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderRadius: radius.pill,
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 10,
    minHeight: 48,
    paddingHorizontal: 14,
  },
  repeatActionText: {
    color: palette.brand,
    fontFamily: type.strong,
    fontSize: 15,
  },
  actionPressed: { opacity: 0.7 },
  supplierRow: {
    alignItems: "center",
    backgroundColor: palette.surface,
    borderRadius: radius.large,
    flexDirection: "row",
    gap: 14,
    marginHorizontal: space.lg,
    marginTop: space.sm,
    minHeight: 82,
    paddingHorizontal: space.lg,
    ...shadow.card,
  },
  supplierIndex: {
    color: palette.brand,
    fontFamily: type.strong,
    fontSize: 26,
  },
  supplierCopy: { flex: 1 },
  supplierName: {
    color: palette.ink,
    fontFamily: type.strong,
    fontSize: 17,
  },
  supplierMeta: {
    color: palette.muted,
    fontFamily: type.body,
    fontSize: 12,
    marginTop: 4,
  },
  summary: {
    backgroundColor: palette.ink,
    borderRadius: radius.large,
    margin: space.lg,
    minHeight: 170,
    padding: space.xl,
  },
  summaryLabel: {
    color: palette.white,
    fontFamily: type.label,
    fontSize: typeSize.meta,
  },
  summaryAmount: {
    color: palette.white,
    fontFamily: type.display,
    fontSize: 52,
    letterSpacing: -3,
    marginTop: 8,
  },
  summaryMeta: {
    borderTopColor: palette.white,
    borderTopWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 16,
    paddingTop: 12,
  },
  summaryMetaText: {
    color: palette.white,
    fontFamily: type.label,
    fontSize: 12,
  },
  emptyRow: {
    backgroundColor: palette.surface,
    borderRadius: radius.large,
    marginHorizontal: space.lg,
    marginTop: space.sm,
    minHeight: 90,
    padding: 20,
    ...shadow.card,
  },
  emptyText: {
    color: palette.muted,
    fontFamily: type.body,
  },
});
