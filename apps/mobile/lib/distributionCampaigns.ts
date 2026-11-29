import AsyncStorage from '@react-native-async-storage/async-storage';
import { distributionCampaignSchema, parseDeviceCampaigns, type DistributionCampaign } from '@onya/shared';
import { requireSupabase } from './supabase';

export type { CoverageArea, DistributionCampaign } from '@onya/shared';

export function newCampaign(): DistributionCampaign {
  return { id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, name: '', areas: [], houses: true, units: true, pickup: '', date: '', material: 'Standard DL', notes: '', status: 'draft', updatedAt: new Date().toISOString(), version: 0 };
}

type CampaignRow = { client_key: string; plan: Record<string, unknown>; version: number; updated_at: string };
function fromRow(row: CampaignRow): DistributionCampaign {
  return distributionCampaignSchema.parse({ ...row.plan, id: row.client_key, version: row.version, updatedAt: row.updated_at });
}

export async function loadCampaigns(user: string, signal: AbortSignal): Promise<DistributionCampaign[]> {
  const campaigns: DistributionCampaign[] = [];
  const pageSize = 100;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await requireSupabase().from('distribution_campaigns')
      .select('client_key,plan,version,updated_at').eq('owner_id', user)
      .order('id').range(offset, offset + pageSize - 1).abortSignal(signal);
    if (error) throw error;
    const rows = (data ?? []) as CampaignRow[];
    campaigns.push(...rows.map(fromRow));
    if (rows.length < pageSize) break;
  }
  return campaigns.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** Legacy copies are never deleted or silently overwritten during migration. */
export async function loadDeviceCampaigns(user: string) {
  return parseDeviceCampaigns(await AsyncStorage.getItem(`onya:distribution-plans:v1:${user}`));
}

export class CampaignConflictError extends Error {}

export async function saveCampaign(user: string, campaign: DistributionCampaign, importOnly = false) {
  const parsed = distributionCampaignSchema.safeParse(campaign);
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? 'Check your campaign details.');
  const { id, version, updatedAt: _updatedAt, ...plan } = parsed.data;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);
  try {
    const { data, error } = await requireSupabase().rpc('save_distribution_campaign', {
      p_owner_id: user, p_client_key: id, p_plan: plan, p_expected_version: version, p_import_only: importOnly,
    }).abortSignal(controller.signal).single();
    if (error?.code === 'PT409') throw new CampaignConflictError('A newer version was saved on another device. Your edits are still here. Save them as a new draft, or close and refresh to open the latest version.');
    if (error) throw new Error('We could not confirm this save. Your edits are still here. Check your connection and retry to safely save again.');
    return fromRow(data as CampaignRow);
  } finally { clearTimeout(timeout); }
}
