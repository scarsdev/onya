import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import Svg, { Polygon } from 'react-native-svg';
import { campaignChecklist, campaignHubSummary, coverageOutline, filterCampaigns, isCalendarDate, nextCampaignStep, type CampaignFilter, type CoverageArea, type DistributionCampaign } from '@onya/shared';
import { CampaignCoverageMap } from './CampaignCoverageMap';
import { palette, type } from '../lib/theme';

// Reuse ONYA's own community artwork rather than copying the reference brand.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const communityArt = require('../assets/illustrations/community-pickup.png');

type Icon = React.ComponentProps<typeof Ionicons>['name'];
type Props = {
  campaigns: DistributionCampaign[];
  loaded: boolean;
  loadFailed: boolean;
  busy: boolean;
  error: string;
  notice: string;
  deviceWarning: string;
  pendingImports: number;
  onCreate: () => void;
  onOpen: (campaign: DistributionCampaign, step: number) => void;
  onEditArea: (campaign: DistributionCampaign, area: CoverageArea) => void;
  onRefresh: () => void;
  onImport: () => void;
  onBack: () => void;
};

function Action({ label, icon, onPress, primary = false, disabled = false, expanded, selected, accessibilityLabel }: {
  label: string; icon?: Icon; onPress: () => void; primary?: boolean; disabled?: boolean;
  expanded?: boolean; selected?: boolean; accessibilityLabel?: string;
}) {
  const [focused, setFocused] = useState(false);
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label}
    accessibilityState={{ disabled, ...(expanded === undefined ? {} : { expanded }), ...(selected === undefined ? {} : { selected }) }}
    disabled={disabled} onPress={onPress} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
    style={({ pressed }) => [styles.action, primary && styles.primaryAction, selected && styles.selectedAction, focused && styles.focused, pressed && styles.pressed, disabled && styles.disabled]}>
    {icon && <Ionicons name={icon} size={18} color={primary ? palette.white : selected ? palette.brand : palette.ink} />}
    <Text style={[styles.actionText, primary && styles.primaryText, selected && styles.selectedText]}>{label}</Text>
  </Pressable>;
}

function BoundaryThumbnail({ areas, small = false }: { areas: CoverageArea[]; small?: boolean }) {
  const outlines = useMemo(() => coverageOutline(areas), [areas]);
  return <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.thumbnail, small && styles.smallThumbnail]}>
    {outlines.length ? <Svg width="100%" height="100%" viewBox="0 0 100 100">
      {outlines.map(outline => <Polygon key={outline.id} points={outline.points} fill={palette.brand} fillOpacity={0.13} stroke={palette.brand} strokeWidth={2.5} strokeLinejoin="round" />)}
    </Svg> : <Ionicons name="mail-outline" size={small ? 22 : 30} color={palette.brand} />}
  </View>;
}

function dateLabel(value: string) {
  return isCalendarDate(value)
    ? new Date(`${value}T12:00:00Z`).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
    : 'Date to be added';
}

const nextSteps = ['Name your campaign', 'Choose your delivery areas', 'Add collection details', 'Review and save your plan'];

export function LetterboxCampaignHub(props: Props) {
  const { campaigns, loaded, loadFailed, busy, onOpen } = props;
  const { width } = useWindowDimensions();
  const compact = width < 760;
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<CampaignFilter>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [mapTarget, setMapTarget] = useState<{ campaignId: string; areaId?: string } | null>(null);
  const [searchFocused, setSearchFocused] = useState(false);
  const summary = useMemo(() => campaignHubSummary(campaigns), [campaigns]);
  const visible = useMemo(() => filterCampaigns(campaigns, filter, query), [campaigns, filter, query]);
  const unavailable = busy || !loaded || loadFailed;
  const hasCampaigns = loaded && !loadFailed && campaigns.length > 0;
  const resetSearch = () => { setQuery(''); setFilter('all'); };
  const filters: { value: CampaignFilter; label: string; count: number }[] = [
    { value: 'all', label: 'All', count: summary.total },
    { value: 'draft', label: 'Drafts', count: summary.drafts },
    { value: 'planned', label: 'Plans saved', count: summary.planned },
  ];

  return <ScrollView style={styles.page} contentContainerStyle={[styles.content, compact && styles.compactContent]} keyboardShouldPersistTaps="handled">
    <View style={styles.topbar}>
      <View style={styles.topbarTitle}><Text style={styles.eyebrow}>ONYA / FOR YOUR NEIGHBOURHOOD</Text><Text accessibilityRole="header" style={styles.pageTitle}>Letterbox drops</Text></View>
      <Action label={compact ? 'Back' : 'Back to ONYA'} accessibilityLabel="Back to ONYA" icon="arrow-back" onPress={props.onBack} disabled={busy}/>
    </View>

    <View style={[styles.hero, hasCampaigns && styles.savedHero, compact && styles.compactHero, compact && hasCampaigns && styles.compactSavedHero]}>
      <View style={styles.heroCopy}>
        <View style={styles.heroTag}><Ionicons name="mail" size={14} color={palette.brand}/><Text style={styles.heroTagText}>A LITTLE LOCAL REACH</Text></View>
        <Text style={[styles.heroTitle, compact && styles.compactHeroTitle]}>Big news.{ '\n' }Local letterboxes.</Text>
        {!hasCampaigns && <Text style={[styles.heroBody, compact && styles.compactHeroBody]}>Pick your patch. Plan your flyer drop.{ '\n' }We’ll keep it all together.</Text>}
        <View style={styles.heroAction}><Action label="New campaign" icon="add" primary onPress={props.onCreate} disabled={unavailable}/></View>
      </View>
      <Image accessible={false} source={communityArt} resizeMode="contain" style={[styles.heroArt, compact && styles.compactHeroArt]}/>
    </View>

    <View style={styles.planningNote}><Ionicons name="information-circle-outline" size={20} color={palette.muted}/><Text style={styles.noteText}>Planning mode · Save your ideas now. Letterbox counts, pricing and runner booking are coming later.</Text></View>
    {!!props.error && <View style={styles.errorBox}><Ionicons name="alert-circle-outline" size={22} color={palette.danger}/><Text accessibilityRole="alert" style={styles.errorText}>{props.error}</Text></View>}
    {!!props.notice && <View style={styles.successBox}><Ionicons name="checkmark-circle" size={22} color={palette.success}/><Text accessibilityLiveRegion="polite" style={styles.successText}>{props.notice}</Text></View>}
    {!!props.deviceWarning && <Text style={styles.body}>{props.deviceWarning}</Text>}

    {!loaded ? <View style={styles.empty}><ActivityIndicator color={palette.brand}/><Text style={styles.body}>Getting your saved campaigns…</Text></View>
      : loadFailed ? <View style={styles.empty}><Ionicons name="cloud-offline-outline" size={32} color={palette.muted}/><Text style={styles.sectionTitle}>Let’s reconnect.</Text><Text style={styles.body}>Your plans haven’t been changed.</Text><Action label="Retry loading plans" icon="refresh" primary onPress={props.onRefresh}/></View>
        : <>
          <View style={[styles.stats, compact && styles.compactStats]}>
            {[
              { label: 'Drafts to finish', value: summary.drafts, icon: 'create-outline' as Icon },
              { label: 'Drawn areas', value: summary.areas, icon: 'map-outline' as Icon },
              { label: 'Plans saved', value: summary.planned, icon: 'checkmark-circle-outline' as Icon },
            ].map(item => <View key={item.label} style={styles.stat}>
              <Ionicons name={item.icon} color={palette.brand} size={20}/><Text style={styles.statNumber}>{item.value}</Text><Text style={styles.statLabel}>{item.label}</Text>
            </View>)}
          </View>

          {props.pendingImports > 0 && <View style={styles.importCard}><Text style={styles.sectionTitle}>Bring your drafts with you</Text><Text style={styles.body}>{props.pendingImports} device {props.pendingImports === 1 ? 'plan is' : 'plans are'} waiting to be copied to your account. Original copies stay safe and newer account versions won’t be overwritten.</Text><Action label={busy ? 'Copying plans…' : 'Copy device plans to my account'} icon="cloud-upload-outline" onPress={props.onImport} disabled={busy}/></View>}

          <View style={styles.sectionHead}><View style={styles.sectionCopy}><Text accessibilityRole="header" style={styles.sectionTitle}>Your campaigns</Text></View><Action label={compact ? 'Refresh' : 'Refresh plans'} accessibilityLabel="Refresh plans" icon="refresh" onPress={props.onRefresh} disabled={busy}/></View>

          {!!campaigns.length && <View style={styles.toolbar}>
            <View style={[styles.search, searchFocused && styles.focused]}>
              <Ionicons name="search-outline" size={20} color={palette.muted}/>
              <TextInput accessibilityLabel="Search campaigns, areas or pickup addresses" value={query} onChangeText={setQuery} placeholder="Find a campaign or neighbourhood" placeholderTextColor={palette.muted} style={styles.searchInput} onFocus={() => setSearchFocused(true)} onBlur={() => setSearchFocused(false)} autoCorrect={false} returnKeyType="search"/>
              {!!query && <Action label="Clear" onPress={() => setQuery('')} accessibilityLabel="Clear campaign search"/>}
            </View>
            <View style={styles.filters}>{filters.map(item => <Action key={item.value} label={`${item.label} ${item.count}`} selected={filter === item.value} onPress={() => setFilter(item.value)}/>)}</View>
          </View>}
          {!!campaigns.length && <Text accessibilityLiveRegion="polite" style={styles.resultCount}>{visible.length} {visible.length === 1 ? 'campaign' : 'campaigns'}{query ? ' matching your search' : ''}</Text>}

          {!campaigns.length ? <View style={styles.empty}><BoundaryThumbnail areas={[]}/><Text style={styles.emptyTitle}>Hello, neighbourhood.</Text><Text style={[styles.body, styles.centered]}>Your first flyer drop starts with a place.{ '\n' }Draw an area, add collection details, and save it for later.</Text><Action label="Plan my first drop" icon="add" primary onPress={props.onCreate} disabled={busy}/></View>
            : !visible.length ? <View style={styles.empty}><Ionicons name="search-outline" size={32} color={palette.muted}/><Text style={styles.sectionTitle}>No campaigns here yet.</Text><Text style={[styles.body, styles.centered]}>Try a different name, area or filter.</Text><Action label="Show all campaigns" onPress={resetSearch}/></View>
              : visible.map(campaign => {
                const expanded = expandedId === campaign.id;
                const planned = campaign.status === 'planned';
                const next = nextCampaignStep(campaign);
                const audience = [campaign.houses && 'Houses', campaign.units && 'Units'].filter(Boolean).join(' + ') || 'Audience to be chosen';
                const showingMap = expanded && mapTarget?.campaignId === campaign.id;
                const mapAreas = mapTarget?.areaId ? campaign.areas.filter(area => area.id === mapTarget.areaId) : campaign.areas;
                return <View key={campaign.id} style={styles.campaignCard}>
                  <View style={[styles.cardBody, compact && styles.compactCardBody]}>
                    <View style={styles.cardHeading}>
                      <BoundaryThumbnail areas={campaign.areas}/>
                      <View style={styles.campaignHeadingCopy}><Text style={[styles.status, planned && styles.plannedStatus]}>{planned ? 'PLAN SAVED' : 'DRAFT'}</Text><Text accessibilityRole="header" style={styles.campaignTitle}>{campaign.name}</Text><Text style={styles.smallText}>{campaign.areas.length} {campaign.areas.length === 1 ? 'area' : 'areas'} · {campaign.material}</Text></View>
                    </View>
                    <View style={styles.metadata}><View style={styles.metaItem}><Ionicons name="calendar-outline" size={16} color={palette.muted}/><Text style={styles.smallText}>{campaign.date && isCalendarDate(campaign.date) ? 'From ' : ''}{dateLabel(campaign.date)}</Text></View><View style={styles.metaItem}><Ionicons name="home-outline" size={16} color={palette.muted}/><Text style={styles.smallText}>{audience}</Text></View></View>
                    <View style={styles.checklist} accessibilityLabel="Planning checklist">{campaignChecklist(campaign).map((item, index) => <View key={item.label} accessible accessibilityLabel={`${item.label}: ${item.complete ? 'complete' : 'to do'}`} style={styles.checklistItem}><View style={[styles.checklistLine, item.complete && styles.completeLine]}/><View style={styles.checklistLabel}><Ionicons name={item.complete ? 'checkmark-circle' : 'ellipse-outline'} size={14} color={item.complete ? palette.success : palette.muted}/><Text style={styles.checklistText}>{index === 0 ? 'Name' : index === 3 ? 'Saved' : item.label}</Text></View></View>)}</View>
                    <View style={styles.nextStep}><Ionicons name={planned ? 'cloud-done-outline' : 'arrow-forward-circle-outline'} size={20} color={planned ? palette.success : palette.brand}/><Text style={styles.nextText}>{planned ? 'Saved to your account. Not published or booked.' : `Up next: ${nextSteps[next]}`}</Text></View>
                    <View style={styles.actions}><Action label={planned ? 'Review plan' : 'Continue planning'} icon={planned ? 'document-text-outline' : 'arrow-forward'} onPress={() => onOpen(campaign, next)} primary={!planned} disabled={busy} accessibilityLabel={`${planned ? 'Review plan' : 'Continue planning'}: ${campaign.name}`}/><Action label={expanded ? 'Hide details' : 'View areas & details'} icon={expanded ? 'chevron-up' : 'chevron-down'} expanded={expanded} onPress={() => { setExpandedId(expanded ? null : campaign.id); setMapTarget(null); }} disabled={busy} accessibilityLabel={`${expanded ? 'Hide details' : 'View areas and details'}: ${campaign.name}`}/></View>
                  </View>

                  {expanded && <View style={[styles.expandedBody, compact && styles.compactCardBody]}>
                    <View style={styles.sectionHead}><Text style={styles.detailsTitle}>Your patch{campaign.areas.length === 1 ? '' : 'es'}</Text><Action label="Manage areas" icon="create-outline" onPress={() => onOpen(campaign, 1)} disabled={busy}/></View>
                    {!campaign.areas.length ? <Text style={styles.body}>No areas drawn yet. Choose the streets you’d like to reach.</Text> : <>
                      <View style={styles.areaList}>{campaign.areas.map((area, index) => <View key={area.id} style={styles.areaRow}>
                        <BoundaryThumbnail areas={[area]} small/>
                        <View style={styles.areaCopy}><Text style={styles.areaTitle}>{index + 1}. {area.name}</Text><Text style={styles.smallText}>Saved boundary · Counts pending</Text></View>
                        <View style={styles.areaActions}><Action label="Map" icon="map-outline" selected={showingMap && mapTarget?.areaId === area.id} onPress={() => setMapTarget({ campaignId: campaign.id, areaId: area.id })} accessibilityLabel={`View map: ${area.name}`}/><Action label="Edit" icon="create-outline" onPress={() => props.onEditArea(campaign, area)} disabled={busy} accessibilityLabel={`Edit area: ${area.name}`}/></View>
                      </View>)}</View>
                      <View style={styles.actions}>
                        {campaign.areas.length > 1 && <Action label="View all areas on map" icon="map-outline" onPress={() => setMapTarget({ campaignId: campaign.id })}/>}
                        {showingMap && <Action label="Close map" icon="close" onPress={() => setMapTarget(null)}/>}
                      </View>
                      {showingMap && <View style={styles.mapSection}><CampaignCoverageMap key={`${campaign.id}-${mapTarget?.areaId ?? 'all'}`} areas={mapAreas}/><Text style={styles.mapCaption}>Your drawn boundaries only. This is not a delivery route, live tracking or proof of coverage.</Text></View>}
                    </>}
                    <View style={styles.collectionSection}>
                      <View style={styles.sectionHead}><Text style={styles.detailsTitle}>Collection plan</Text><Action label="Edit collection" icon="create-outline" onPress={() => onOpen(campaign, 2)} disabled={busy}/></View>
                      <View style={styles.collectionItem}><Ionicons name="location-outline" size={21} color={palette.brand}/><View style={styles.collectionCopy}><Text style={styles.detailLabel}>PICKUP ADDRESS</Text><Text style={styles.detailValue}>{campaign.pickup || 'Add where your flyers can be collected'}</Text></View></View>
                      <View style={styles.collectionItem}><Ionicons name="calendar-outline" size={21} color={palette.brand}/><View style={styles.collectionCopy}><Text style={styles.detailLabel}>AVAILABLE FROM</Text><Text style={styles.detailValue}>{dateLabel(campaign.date)}</Text></View></View>
                      {!!campaign.notes && <View style={styles.collectionItem}><Ionicons name="chatbox-ellipses-outline" size={21} color={palette.brand}/><View style={styles.collectionCopy}><Text style={styles.detailLabel}>YOUR NOTES</Text><Text style={styles.detailValue}>{campaign.notes}</Text></View></View>}
                      <Text style={styles.mapCaption}>Collection details are a plan, not a confirmed pickup. Runner assignment will appear here once booking is available.</Text>
                    </View>
                  </View>}
                </View>;
              })}
        </>}
  </ScrollView>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: palette.canvas },
  content: { width: '100%', maxWidth: 1100, alignSelf: 'center', padding: 28, paddingBottom: 120, gap: 22 },
  compactContent: { padding: 20, paddingBottom: 110, gap: 16 },
  topbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14 },
  topbarTitle: { gap: 7 },
  eyebrow: { fontFamily: type.strong, fontSize: 10, letterSpacing: 1.1, color: palette.muted },
  pageTitle: { fontFamily: type.display, fontSize: 28, color: palette.ink, letterSpacing: -0.8 },
  hero: { minHeight: 272, borderRadius: 26, backgroundColor: palette.brandSoft, padding: 28, overflow: 'hidden' },
  savedHero: { minHeight: 230 },
  compactHero: { minHeight: 288, padding: 20 },
  compactSavedHero: { minHeight: 212 },
  heroCopy: { alignItems: 'flex-start', gap: 13, zIndex: 1 },
  heroTag: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  heroTagText: { fontFamily: type.strong, fontSize: 10, letterSpacing: 0.9, color: palette.brand },
  heroTitle: { fontFamily: type.display, fontSize: 38, lineHeight: 43, letterSpacing: -1.4, color: palette.ink },
  compactHeroTitle: { fontSize: 28, lineHeight: 32, letterSpacing: -0.8, maxWidth: '75%' },
  heroBody: { fontFamily: type.body, fontSize: 16, lineHeight: 24, color: palette.ink },
  compactHeroBody: { fontSize: 13, lineHeight: 20, maxWidth: '65%' },
  heroAction: { marginTop: 6 },
  heroArt: { position: 'absolute', width: '34%', maxWidth: 350, height: 280, right: 22, bottom: -5, pointerEvents: 'none' },
  compactHeroArt: { width: 163, height: 166, right: -30, bottom: 15, opacity: 0.95 },
  planningNote: { flexDirection: 'row', alignItems: 'flex-start', gap: 9 },
  noteText: { flex: 1, fontFamily: type.body, fontSize: 13, lineHeight: 20, color: palette.muted },
  stats: { flexDirection: 'row', borderColor: palette.outline, borderWidth: 1, borderRadius: 22, backgroundColor: palette.surface, paddingVertical: 19 },
  compactStats: { paddingVertical: 13 },
  stat: { flex: 1, alignItems: 'center', gap: 6, paddingHorizontal: 6 },
  statNumber: { fontFamily: type.display, fontSize: 28, color: palette.ink },
  statLabel: { fontFamily: type.label, fontSize: 12, color: palette.muted, textAlign: 'center' },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 },
  sectionCopy: { gap: 6 },
  sectionTitle: { fontFamily: type.strong, fontSize: 22, letterSpacing: -0.5, color: palette.ink },
  body: { fontFamily: type.body, fontSize: 14, lineHeight: 22, color: palette.muted },
  toolbar: { gap: 12 },
  search: { flexDirection: 'row', alignItems: 'center', backgroundColor: palette.surface, borderWidth: 2, borderColor: palette.outline, borderRadius: 16, paddingLeft: 15, paddingRight: 5, gap: 8, minHeight: 54 },
  searchInput: { flex: 1, minWidth: 0, fontFamily: type.body, fontSize: 14, color: palette.ink, paddingVertical: 16, outlineWidth: 0 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  resultCount: { fontFamily: type.label, fontSize: 12, color: palette.muted, marginTop: -8, marginBottom: -6 },
  action: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 15, paddingVertical: 11, borderRadius: 24, backgroundColor: palette.surfaceMuted, borderWidth: 2, borderColor: 'transparent', alignSelf: 'flex-start' },
  primaryAction: { backgroundColor: palette.ink },
  selectedAction: { backgroundColor: palette.brandSoft, borderColor: palette.brand },
  actionText: { fontFamily: type.strong, fontSize: 13, lineHeight: 18, color: palette.ink, flexShrink: 1 },
  primaryText: { color: palette.white },
  selectedText: { color: palette.brand },
  focused: { borderColor: palette.brand },
  pressed: { opacity: 0.72 },
  disabled: { opacity: 0.45 },
  campaignCard: { backgroundColor: palette.surface, borderRadius: 24, borderColor: palette.outline, borderWidth: 1, overflow: 'hidden' },
  cardBody: { padding: 24, gap: 19 },
  compactCardBody: { padding: 18 },
  cardHeading: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  campaignHeadingCopy: { flex: 1, minWidth: 0, gap: 6 },
  status: { fontFamily: type.strong, fontSize: 10, letterSpacing: 1, color: palette.brand },
  plannedStatus: { color: palette.success },
  campaignTitle: { fontFamily: type.strong, fontSize: 21, lineHeight: 27, letterSpacing: -0.4, color: palette.ink },
  smallText: { fontFamily: type.body, fontSize: 13, lineHeight: 20, color: palette.muted, flexShrink: 1 },
  thumbnail: { width: 70, height: 70, borderRadius: 18, backgroundColor: palette.brandSoft, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  smallThumbnail: { width: 44, height: 44, borderRadius: 12 },
  metadata: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  checklist: { flexDirection: 'row', gap: 8 },
  checklistItem: { flex: 1, gap: 8 },
  checklistLine: { height: 4, borderRadius: 2, backgroundColor: palette.surfaceMuted },
  completeLine: { backgroundColor: palette.success },
  checklistLabel: { flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' },
  checklistText: { fontFamily: type.label, fontSize: 11, color: palette.muted },
  nextStep: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  nextText: { flex: 1, fontFamily: type.label, fontSize: 13, lineHeight: 20, color: palette.ink },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  expandedBody: { padding: 24, gap: 18, borderTopWidth: 1, borderColor: palette.outline, backgroundColor: '#FBFCFA' },
  detailsTitle: { fontFamily: type.strong, fontSize: 18, color: palette.ink },
  areaList: { gap: 10 },
  areaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 11, borderBottomWidth: 1, borderColor: palette.outline, paddingVertical: 12 },
  areaCopy: { flex: 1, minWidth: 150, gap: 3 },
  areaTitle: { fontFamily: type.strong, fontSize: 15, lineHeight: 21, color: palette.ink },
  areaActions: { flexDirection: 'row', gap: 8 },
  mapSection: { gap: 9 },
  mapCaption: { fontFamily: type.body, fontSize: 12, lineHeight: 19, color: palette.muted },
  collectionSection: { gap: 19, borderTopWidth: 1, borderColor: palette.outline, paddingTop: 20 },
  collectionItem: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  collectionCopy: { flex: 1, gap: 5 },
  detailLabel: { fontFamily: type.strong, fontSize: 10, letterSpacing: 0.7, color: palette.muted },
  detailValue: { fontFamily: type.body, fontSize: 14, lineHeight: 22, color: palette.ink },
  empty: { paddingVertical: 38, paddingHorizontal: 20, gap: 17, alignItems: 'center', borderWidth: 1, borderColor: palette.outline, borderRadius: 24, backgroundColor: palette.surface },
  emptyTitle: { fontFamily: type.display, fontSize: 25, color: palette.ink },
  centered: { textAlign: 'center', maxWidth: 390 },
  importCard: { padding: 22, borderRadius: 22, backgroundColor: palette.brandSoft, gap: 13 },
  errorBox: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', padding: 16, borderRadius: 16, backgroundColor: palette.dangerSoft },
  errorText: { flex: 1, fontFamily: type.label, fontSize: 14, lineHeight: 22, color: palette.danger },
  successBox: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', padding: 16, borderRadius: 16, backgroundColor: palette.successSoft },
  successText: { flex: 1, fontFamily: type.label, fontSize: 14, lineHeight: 22, color: palette.success },
});
