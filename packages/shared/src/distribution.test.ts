import { describe, expect, it } from "vitest";
import { coverageAreaSchema, distributionCampaignSchema, isCalendarDate, parseDeviceCampaigns } from "./distribution";

const draft = {
  id: "legacy-123", name: "Local spring drop", areas: [], houses: true, units: true,
  pickup: "", date: "", material: "Standard DL", notes: "", status: "draft", updatedAt: "2026-10-02T00:00:00Z",
};
const area = { id: "north", name: "North patch", points: [[153.3, -28.1], [153.4, -28.1], [153.4, -28.2]] };

describe("letterbox campaign plans", () => {
  it("preserves incomplete drafts while requiring collection and audience for a finished plan", () => {
    expect(distributionCampaignSchema.parse(draft).version).toBe(0);
    expect(distributionCampaignSchema.safeParse({ ...draft, status: "planned" }).success).toBe(false);
    expect(distributionCampaignSchema.safeParse({ ...draft, status: "planned", areas: [area], pickup: "1 Test Street", date: "2026-10-09" }).success).toBe(true);
    expect(distributionCampaignSchema.safeParse({ ...draft, status: "planned", areas: [area], pickup: "1 Test Street", date: "2026-10-09", houses: false, units: false }).success).toBe(false);
  });
  it("rejects impossible calendar dates instead of silently rolling into another month", () => {
    expect(isCalendarDate("2026-02-30")).toBe(false);
    expect(isCalendarDate("2026-02-29")).toBe(false);
    expect(isCalendarDate("2028-02-29")).toBe(true);
    expect(isCalendarDate("2026-10-09")).toBe(true);
  });
  it("validates map bounds, distinct points and area identifiers", () => {
    expect(coverageAreaSchema.safeParse(area).success).toBe(true);
    expect(coverageAreaSchema.safeParse({ ...area, points: [[181, 0], [0, 1], [1, 0]] }).success).toBe(false);
    expect(coverageAreaSchema.safeParse({ ...area, points: [[0, 0], [0, 0], [0, 0]] }).success).toBe(false);
    expect(distributionCampaignSchema.safeParse({ ...draft, areas: [area, area] }).success).toBe(false);
  });
  it("keeps readable device plans available and reports corrupt entries", () => {
    const result = parseDeviceCampaigns(JSON.stringify([draft, { broken: true }]));
    expect(result.campaigns.map(item => item.id)).toEqual(["legacy-123"]);
    expect(result.invalidCount).toBe(1);
    expect(parseDeviceCampaigns("not json").invalidCount).toBe(1);
    expect(parseDeviceCampaigns(null)).toEqual({ campaigns: [], invalidCount: 0 });
  });
  it("cannot turn a saved plan into a published or paid campaign", () => {
    expect(distributionCampaignSchema.safeParse({ ...draft, status: "published" }).success).toBe(false);
    expect(distributionCampaignSchema.safeParse({ ...draft, version: -1 }).success).toBe(false);
  });
});
