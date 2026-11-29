import { describe, expect, it } from 'vitest';
import type { CoverageArea, DistributionCampaign } from './distribution';
import { campaignChecklist, campaignCoverageJSON, campaignHubSummary, coverageOutline, filterCampaigns, nextCampaignStep } from './distributionHub';

const area: CoverageArea = { id: 'north', name: 'North village', points: [[153.3, -28.1], [153.4, -28.1], [153.4, -28.2]] };
const draft: DistributionCampaign = {
  id: 'draft', name: 'Spring drop', areas: [], houses: true, units: true, pickup: '', date: '',
  material: 'Standard DL', notes: '', status: 'draft', updatedAt: '2026-10-02T00:00:00Z', version: 1,
};
const plan: DistributionCampaign = { ...draft, id: 'plan', name: 'Village news', areas: [area], pickup: '1 Sample Road', date: '2026-10-09', status: 'planned' };

describe('letterbox campaign hub', () => {
  it('continues at the first missing planning step, never skips missing audience or an invalid date', () => {
    expect(nextCampaignStep({ ...draft, name: '' })).toBe(0);
    expect(nextCampaignStep(draft)).toBe(1);
    expect(nextCampaignStep({ ...plan, houses: false, units: false })).toBe(1);
    expect(nextCampaignStep({ ...draft, areas: [area] })).toBe(2);
    expect(nextCampaignStep({ ...plan, date: '2026-02-30' })).toBe(2);
    expect(nextCampaignStep({ ...plan, status: 'draft' })).toBe(3);
    expect(nextCampaignStep(plan)).toBe(3);
  });
  it('only marks the last step complete for a saved plan, not a complete draft', () => {
    expect(campaignChecklist({ ...plan, status: 'draft' }).map(step => step.complete)).toEqual([true, true, true, false]);
    expect(campaignChecklist(plan).every(step => step.complete)).toBe(true);
  });
  it('counts actual saved records and areas without implying deliveries or unique addresses', () => {
    expect(campaignHubSummary([draft, plan])).toEqual({ total: 2, drafts: 1, planned: 1, areas: 1 });
    expect(campaignHubSummary([])).toEqual({ total: 0, drafts: 0, planned: 0, areas: 0 });
  });
  it('combines status filters with case-insensitive campaign, area or collection searches', () => {
    expect(filterCampaigns([draft, plan], 'all', '  NORTH  ')).toEqual([plan]);
    expect(filterCampaigns([draft, plan], 'planned', 'sample')).toEqual([plan]);
    expect(filterCampaigns([draft, plan], 'draft', 'north')).toEqual([]);
    expect(filterCampaigns([draft, plan], 'draft', 'spring')).toEqual([draft]);
    expect(filterCampaigns([draft, plan], 'all', '   ')).toEqual([draft, plan]);
  });
  it('fits every area in a bounded preview without mutating the original geometry', () => {
    const before = JSON.stringify(area);
    const outline = coverageOutline([area]);
    const coordinates = outline[0]!.points.split(' ').flatMap(point => point.split(',').map(Number));
    expect(coordinates.every(value => Number.isFinite(value) && value >= 12 && value <= 88)).toBe(true);
    expect(JSON.stringify(area)).toBe(before);
    expect(coverageOutline([])).toEqual([]);
    expect(coverageOutline([{ ...area, points: [[0, 0], [0, 1], [0, 2]] }])[0]!.points).not.toContain('NaN');
  });
  it('closes map polygons and safely embeds untrusted names without modifying saved points', () => {
    const hostile = { ...area, name: '</script><script>alert(1)</script>\u2028' };
    const encoded = campaignCoverageJSON([hostile]);
    expect(encoded).not.toContain('<');
    expect(encoded).not.toContain('\u2028');
    const feature = JSON.parse(encoded).features[0];
    expect(feature.properties.name).toBe(hostile.name);
    expect(feature.geometry.coordinates[0]).toEqual([...area.points, area.points[0]]);
    expect(area.points).toHaveLength(3);
    expect(JSON.parse(campaignCoverageJSON([])).features).toEqual([]);
  });
});
