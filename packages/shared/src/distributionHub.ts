import { isCalendarDate, type CoverageArea, type DistributionCampaign } from './distribution';

export type CampaignFilter = 'all' | DistributionCampaign['status'];

export function campaignChecklist(campaign: DistributionCampaign) {
  return [
    { label: 'Campaign', complete: !!campaign.name.trim() },
    { label: 'Areas', complete: campaign.areas.length > 0 && (campaign.houses || campaign.units) },
    { label: 'Collection', complete: !!campaign.pickup.trim() && isCalendarDate(campaign.date) },
    { label: 'Plan saved', complete: campaign.status === 'planned' },
  ];
}

export function nextCampaignStep(campaign: DistributionCampaign) {
  const missing = campaignChecklist(campaign).findIndex(item => !item.complete);
  return missing < 0 ? 3 : missing;
}

export function campaignHubSummary(campaigns: DistributionCampaign[]) {
  return {
    total: campaigns.length,
    drafts: campaigns.filter(item => item.status === 'draft').length,
    planned: campaigns.filter(item => item.status === 'planned').length,
    areas: campaigns.reduce((total, item) => total + item.areas.length, 0),
  };
}

export function filterCampaigns(campaigns: DistributionCampaign[], filter: CampaignFilter, query: string) {
  const needle = query.trim().toLocaleLowerCase();
  return campaigns.filter(item => (filter === 'all' || item.status === filter)
    && (!needle || [item.name, item.pickup, ...item.areas.map(area => area.name)]
      .some(value => value.toLocaleLowerCase().includes(needle))));
}

/** A small boundary preview, not a street map or a distance/coverage estimate. */
export function coverageOutline(areas: CoverageArea[], size = 100, padding = 12) {
  const points = areas.flatMap(area => area.points);
  if (!points.length) return [];
  const minLng = Math.min(...points.map(point => point[0]));
  const maxLng = Math.max(...points.map(point => point[0]));
  const minLat = Math.min(...points.map(point => point[1]));
  const maxLat = Math.max(...points.map(point => point[1]));
  const longitudeScale = Math.max(0.01, Math.cos((minLat + maxLat) / 2 * Math.PI / 180));
  const width = (maxLng - minLng) * longitudeScale;
  const height = maxLat - minLat;
  const scale = (size - padding * 2) / Math.max(width, height, 0.000001);
  const xOffset = (size - width * scale) / 2;
  const yOffset = (size - height * scale) / 2;
  return areas.map(area => ({
    id: area.id,
    points: area.points.map(([lng, lat]) => `${((lng - minLng) * longitudeScale * scale + xOffset).toFixed(2)},${((maxLat - lat) * scale + yOffset).toFixed(2)}`).join(' '),
  }));
}

/** Escape embedded JSON so even a user-supplied area name cannot close a script tag. */
export function campaignCoverageJSON(areas: CoverageArea[]) {
  return JSON.stringify({
    type: 'FeatureCollection',
    features: areas.map((area, index) => ({
      type: 'Feature',
      properties: { name: area.name, number: index + 1 },
      geometry: { type: 'Polygon', coordinates: [[...area.points, area.points[0]]] },
    })),
  }).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}
