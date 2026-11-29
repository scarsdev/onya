import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { coverageAreaSchema, DISTRIBUTION_MATERIALS, isCalendarDate } from '@onya/shared';
import { CampaignAreaMap } from '../components/CampaignAreaMap';
import { LetterboxCampaignHub } from '../components/LetterboxCampaignHub';
import { useAuth } from '../providers/AuthProvider';
import { CampaignConflictError, type CoverageArea, type DistributionCampaign, loadCampaigns, loadDeviceCampaigns, newCampaign, saveCampaign } from '../lib/distributionCampaigns';
import { palette, type } from '../lib/theme';

const steps = ['Campaign', 'Audience', 'Collection', 'Review'];
export default function Distribution() {
  const { session } = useAuth();
  const user = session?.user.id;
  if (!user) return <View style={styles.content}><Text style={styles.title}>Letterbox campaigns</Text><Text style={styles.body}>Sign in to save your campaign plans.</Text></View>;
  return <CampaignPlanner key={user} user={user} />;
}

function CampaignPlanner({ user }: { user: string }) {
  const router = useRouter();
  const scroll = useRef<ScrollView>(null);
  const [campaigns, setCampaigns] = useState<DistributionCampaign[]>([]);
  const [deviceCampaigns, setDeviceCampaigns] = useState<DistributionCampaign[]>([]);
  const [deviceWarning, setDeviceWarning] = useState('');
  const [draft, setDraft] = useState<DistributionCampaign | null>(null);
  const [area, setArea] = useState<CoverageArea | null>(null);
  const [step, setStep] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [notice, setNotice] = useState('');
  const [conflict, setConflict] = useState(false);
  useEffect(() => { scroll.current?.scrollTo({ y: 0, animated: false }); }, [draft?.id, step]);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    const controller = new AbortController();
    setLoaded(false); setLoadFailed(false); setError('');
    void Promise.all([
      loadCampaigns(user, controller.signal),
      loadDeviceCampaigns(user).catch(() => ({ campaigns: [], invalidCount: 0, unavailable: true })),
    ]).then(([cloud, device]) => {
      if (controller.signal.aborted) return;
      setCampaigns(cloud); setDeviceCampaigns(device.campaigns);
      setDeviceWarning('unavailable' in device ? 'Device storage could not be checked. Your account plans are available; retry to check for older drafts.' : device.invalidCount ? `${device.invalidCount} older device draft(s) need recovery. The original copies have been kept on this device.` : '');
    }).catch(() => {
      if (!controller.signal.aborted) { setLoadFailed(true); setError('Could not load your account plans. Check your connection and retry.'); }
    }).finally(() => { if (!controller.signal.aborted) setLoaded(true); });
    return () => controller.abort();
  }, [user, refresh]);
  const pendingImports = deviceCampaigns.filter(item => !campaigns.some(cloud => cloud.id === item.id));
  function update(patch: Partial<DistributionCampaign>) { setDraft(value => value ? { ...value, ...patch } : value); setError(''); }
  function problem() {
    if (!draft?.name.trim()) return 'Give your campaign a name.';
    if (step >= 1 && (!draft.areas.length || (!draft.houses && !draft.units))) return 'Save at least one area and choose houses or units.';
    if (step >= 2 && (!draft.pickup.trim() || !isCalendarDate(draft.date))) return 'Add a pickup address and a valid date (YYYY-MM-DD).';
    return '';
  }
  function remember(saved: DistributionCampaign) {
    setCampaigns(items => [saved, ...items.filter(item => item.id !== saved.id)]);
  }
  async function importDevicePlans() {
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      for (const item of pendingImports) {
        if (!alive.current) return;
        const saved = await saveCampaign(user, item, true);
        if (alive.current) remember(saved);
      }
      if (alive.current) setNotice('Device plans copied to your account. Original device copies have been kept.');
    } catch { if (alive.current) setError('Some device plans could not be copied. Successfully saved plans are below; retry to copy the rest.'); }
    finally { if (alive.current) setBusy(false); }
  }
  async function save(planned: boolean, asCopy = false) {
    if (!draft || !user || busy) return;
    const message = planned ? problem() : !draft.name.trim() ? 'Give your draft a name first.' : '';
    if (message) { setError(message); return; }
    setBusy(true);
    const candidate: DistributionCampaign = { ...draft, ...(asCopy ? { id: newCampaign().id, version: 0 } : {}), status: planned ? 'planned' : 'draft' };
    // Keep the same copy ID if a save succeeds but its response is lost.
    if (asCopy) setDraft(candidate);
    try {
      const saved = await saveCampaign(user, candidate);
      if (!alive.current) return;
      remember(saved); setDraft(null); setArea(null); setError(''); setConflict(false);
      setNotice('Saved to your ONYA account. This campaign is not published and no runner has been booked.');
    }
    catch (cause) { if (alive.current) { setConflict(cause instanceof CampaignConflictError); setError(cause instanceof Error ? cause.message : 'Your plan was not saved. Please try again.'); } }
    finally { if (alive.current) setBusy(false); }
  }
  function openCampaign(item: DistributionCampaign, targetStep = 0) { setDraft(item); setArea(null); setStep(targetStep); setError(''); setNotice(''); setConflict(false); }
  const button = (label: string, action: () => void, primary = false) => <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy }} disabled={busy} onPress={action} style={[styles.button, primary && styles.primary, busy && { opacity: 0.5 }]}><Text style={[styles.buttonText, primary && { color: 'white' }]}>{label}</Text></Pressable>;
  const field = (label: string, value: string, change: (value: string) => void, placeholder = '', maxLength = 500) => <View style={styles.field}><Text style={styles.label}>{label}</Text><TextInput accessibilityLabel={label} editable={!busy} maxLength={maxLength} value={value} onChangeText={change} placeholder={placeholder} placeholderTextColor={palette.muted} style={styles.input} /></View>;
  if (!draft) return <LetterboxCampaignHub campaigns={campaigns} loaded={loaded} loadFailed={loadFailed} busy={busy}
    error={error} notice={notice} deviceWarning={deviceWarning} pendingImports={pendingImports.length}
    onCreate={() => openCampaign(newCampaign())} onOpen={openCampaign}
    onEditArea={(campaign, selected) => { openCampaign(campaign, 1); setArea({ ...selected, points: selected.points.map(point => [...point] as [number, number]) }); }}
    onRefresh={() => setRefresh(value => value + 1)} onImport={() => void importDevicePlans()} onBack={() => router.push('/')}/>;
  return <ScrollView ref={scroll} style={styles.page} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <Text style={styles.eyebrow}>ONYA / LETTERBOX DISTRIBUTION</Text>
    <Text style={styles.title}>{steps[step]}</Text>
    <Text style={styles.body}>Plan a local flyer drop and save it to your ONYA account. Letterbox counts, pricing and runner publishing are coming later.</Text>
    {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    {!!notice && <Text accessibilityLiveRegion="polite" style={styles.body}>{notice}</Text>}
    <>
      <View style={styles.row}>{steps.map((name, index) => <Text key={name} style={[styles.step, index === step && { color: palette.ink }]}>{index + 1}. {name}</Text>)}</View>
      <View style={styles.card}>
      {step === 0 && <>{field('Campaign name', draft.name, name => update({ name }), 'e.g. Spring local launch', 160)}<Text style={styles.body}>Create one campaign with multiple delivery areas. You can save a draft at any point.</Text></>}
      {step === 1 && <>
        <Text style={styles.heading}>Who should receive it?</Text>
        <View style={styles.row}><Text style={styles.label}>Houses</Text><Switch accessibilityLabel="Include houses" disabled={busy} value={draft.houses} onValueChange={houses => update({ houses })}/><Text style={styles.label}>Units</Text><Switch accessibilityLabel="Include units" disabled={busy} value={draft.units} onValueChange={units => update({ units })}/></View>
        <Text style={styles.body}>Draw the coverage boundary for each area. Address counts are not available yet.</Text>
        {draft.areas.map(item => <View style={styles.card} key={item.id}><Text style={styles.label}>{item.name}</Text><View style={styles.row}>{button('Edit area', () => setArea({ ...item, points: [...item.points] }))}{button('Remove area', () => update({ areas: draft.areas.filter(a => a.id !== item.id) }))}</View></View>)}
        {!area && button('Add area', () => setArea({ id: String(Date.now()), name: '', points: [] }))}
        {area && <View style={styles.field}>{field('Area name', area.name, name => setArea({ ...area, name }), 'e.g. Angourie village', 100)}<CampaignAreaMap key={area.id} initialPoints={area.points} onChange={points => setArea(current => current ? { ...current, points } : null)}/><Text style={styles.body}>{area.points.length} boundary points · Zoom or pan to your delivery area.</Text><View style={styles.row}>{button('Save area', () => { const parsed = coverageAreaSchema.safeParse(area); if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? 'Check the area boundary.'); return; } if (draft.areas.length >= 50 && !draft.areas.some(item => item.id === area.id)) { setError('Use at most 50 areas per campaign.'); return; } update({ areas: [...draft.areas.filter(a => a.id !== area.id), parsed.data] }); setArea(null); }, true)}{button('Cancel area edit', () => { setArea(null); setError(''); })}</View></View>}
      </>}
      {step === 2 && <>{field('Pickup address', draft.pickup, pickup => update({ pickup }), 'Street, suburb and state')}{field('Available from (YYYY-MM-DD)', draft.date, date => update({ date }), 'YYYY-MM-DD', 10)}<Text style={styles.label}>Material type</Text><View style={styles.row}>{DISTRIBUTION_MATERIALS.map(material => <Pressable key={material} accessibilityRole="radio" accessibilityState={{ checked: draft.material === material }} disabled={busy} onPress={() => update({ material })} style={[styles.button, draft.material === material && styles.primary]}><Text style={[styles.buttonText, draft.material === material && { color: 'white' }]}>{material}</Text></Pressable>)}</View>{field('Collection and delivery notes', draft.notes, notes => update({ notes }), 'Collection hours, access instructions…', 4000)}</>}
      {step === 3 && <><Text style={styles.heading}>{draft.name}</Text><Text style={styles.body}>{draft.areas.map(a => a.name).join(' · ')}</Text><Text style={styles.body}>Audience: {[draft.houses && 'Houses', draft.units && 'Units'].filter(Boolean).join(' + ')}</Text><Text style={styles.body}>{draft.material} · Available {draft.date}</Text><Text style={styles.body}>Collect from: {draft.pickup}</Text>{!!draft.notes && <Text style={styles.body}>{draft.notes}</Text>}<Text style={styles.label}>No charge. Saving this plan does not book a runner or publish a job.</Text></>}
      </View>
      {conflict && button('Save my edits as a new draft', () => void save(false, true), true)}
      {!area && <View style={styles.row}>{step > 0 && button('Back', () => { setStep(step - 1); setError(''); })}{step < 3 ? button('Continue', () => { const message = problem(); if (message) setError(message); else setStep(step + 1); }, true) : button(busy ? 'Saving…' : 'Save campaign plan', () => void save(true), true)}{button('Save draft & close', () => void save(false))}{button('Close without saving', () => { setDraft(null); setArea(null); setError(''); })}</View>}
    </>
  </ScrollView>;
}
const styles = StyleSheet.create({ page: { flex: 1, backgroundColor: palette.canvas }, content: { padding: 24, paddingBottom: 120, gap: 20, maxWidth: 1050, width: '100%', alignSelf: 'center' }, eyebrow: { fontFamily: type.strong, fontSize: 12, color: palette.muted }, title: { fontFamily: type.display, fontSize: 32, color: palette.ink }, heading: { fontFamily: type.strong, fontSize: 22, color: palette.ink }, body: { fontFamily: type.body, fontSize: 16, lineHeight: 24, color: palette.muted }, card: { backgroundColor: palette.surface, borderRadius: 20, padding: 20, gap: 16, borderWidth: 1, borderColor: palette.outline }, row: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'center' }, step: { fontFamily: type.strong, color: palette.muted, fontSize: 14 }, field: { gap: 10 }, label: { fontFamily: type.strong, fontSize: 16, color: palette.ink }, input: { fontFamily: type.body, color: palette.ink, fontSize: 16, padding: 16, backgroundColor: palette.canvas, borderRadius: 12, borderWidth: 1, borderColor: palette.outline }, button: { paddingHorizontal: 18, paddingVertical: 14, borderRadius: 14, backgroundColor: palette.surfaceMuted, alignSelf: 'flex-start' }, primary: { backgroundColor: palette.ink }, buttonText: { fontFamily: type.strong, fontSize: 15, color: palette.ink }, error: { color: palette.danger, fontFamily: type.label, fontSize: 16 } });
