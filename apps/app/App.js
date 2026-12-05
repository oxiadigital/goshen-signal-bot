import { StatusBar } from 'expo-status-bar';
import { useEffect, useState, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, FlatList, Dimensions, ScrollView,
  TouchableWithoutFeedback, TextInput, Switch, Modal, ActivityIndicator,
  Alert, SafeAreaView, StyleSheet,
} from 'react-native';
import { useStore, PAIRS, BROKERS, TF, TH } from './src/store';
import { api } from './src/services/api';
import ScoreRing from './src/components/ScoreRing';
import CandleChart from './src/components/CandleChart';
import PatternChips from './src/components/PatternChips';
import GaleCard from './src/components/GaleCard';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const COLORS = {
  bg: '#f3f5fb',
  card: '#fff',
  ink: '#131a33',
  mu: '#6b7490',
  bd: '#e3e7f3',
  chip: '#eceffa',
  ac: '#5b5bf0',
  up: '#12a36a',
  dn: '#e5484d',
};

const SOURCE_OPTIONS = [
  { label: 'Demo', value: 'demo' },
  { label: 'Twelve Data', value: 'twelve' },
  { label: 'Binance', value: 'binance' },
];

const TZ_OPTIONS = [
  { label: 'auto', value: 'auto' },
  { label: 'UTC', value: 'UTC' },
  { label: 'New York', value: 'America/New_York' },
];

export default function App() {
  const {
    lang, broker, pay, pair, tf, minq, gale, lead, skp, ind, stake, mult,
    kz, auto, jr, feed, LV, loaded, src, tz, useP2p,
    t, load, save, setPair, setTf, setPay, setGale, setLead, setStake,
    setMult, setAuto, setKz, setSkp, setInd, setMinq, setTz, setSrc,
    setBroker, setLang, addJournal, clearJournal, setLV, addFeed, setUseP2p,
  } = useStore();

  const [tab, setTab] = useState('scan');
  const [scanning, setScanning] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [chartCandles, setChartCandles] = useState([]);
  const [feedMeta, setFeedMeta] = useState(null);

  useEffect(() => {
    load().then(() => setIsReady(true));
  }, [load]);

  const tfMs = TF[tf]?.s ?? 1;
  const stepMs = tfMs * 60 * 1000;
  const galeOptions = [
    { label: t('off'), value: 0 },
    { label: t('g1'), value: 1 },
    { label: t('g2'), value: 2 },
  ];

  const handleScan = useCallback(async () => {
    if (scanning) return;
    setScanning(true);
    try {
      const res = await api.candles(pair.replace('/', ''), tf, 300, { p2p: useP2p, broker });
      const candles = Array.isArray(res.candles) ? res.candles : [];
      setChartCandles(candles);
      setFeedMeta({ source: res.source, p2p: res.p2p, note: res.note });
      if (candles.length < 60) {
        Alert.alert('Not enough candles', 'Keep the app open to collect more data.');
        return;
      }
      const last = candles[candles.length - 1];
      const prev = candles[candles.length - 2];
      const direction = Number(last.c) > Number(prev.c) ? 1 : Number(last.c) < Number(prev.c) ? -1 : 0;
      const score = Math.min(100, Math.max(0, 50 + direction * 20));
      const conf = Math.min(100, Math.round(Math.abs(score - 50) / 10 * 100));
      const entryTs = Date.now() + stepMs * (lead + 1);
      const lv = {
        v: { d: direction, conf, q: conf >= 70 ? 'high' : conf >= 50 ? 'medium' : 'low' },
        sym: pair,
        tf,
        tg: entryTs,
        hz: lead + 1,
        at: Date.now(),
        mk: '',
      };
      setLV(lv);
      addFeed({ p: pair, at: Date.now(), tg: entryTs, d: direction, c: score });
      addJournal({
        sym: pair, tf, d: direction, t: last.t, o: entryTs, tg: entryTs,
        r: '', g: gale, st: stake, mu: mult, py: pay,
      });
    } catch (e) {
      Alert.alert('Scan failed', e.message);
    } finally {
      setScanning(false);
    }
  }, [scanning, pair, tf, lead, stepMs, gale, stake, mult, pay, useP2p, broker, setLV, addFeed, addJournal]);

  const handleScanAll = () => {
    Alert.alert('Market scan', 'Scanning all pairs is available from the extension.', [
      { text: 'OK', style: 'cancel' },
    ]);
  };

  if (!isReady || !loaded) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.bg }}>
        <ActivityIndicator size="large" color={COLORS.ac} />
        <Text style={{ marginTop: 12, color: COLORS.mu }}>Loading…</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.bg }}>
      <StatusBar style="auto" />
      <View style={styles.header}>
        <View style={styles.logo}>
          <Text style={styles.logoText}>{broker[0]}{broker.split(' ')[1]?.[0] || ''}</Text>
        </View>
        <Text style={styles.title}>Goshen Signal Bot</Text>
        <TouchableOpacity onPress={() => setTab('set')}>
          <Text style={styles.linkText}>Settings</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {tab === 'scan' && (
          <>
            <View style={{ gap: 8, marginBottom: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={styles.label}>{t('asset')}</Text>
                <OptionPicker value={pair} options={PAIRS} onChange={setPair} style={{ flex: 1 }} />
              </View>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {Object.keys(TF).map((k) => (
                  <TouchableOpacity
                    key={k}
                    onPress={() => setTf(k)}
                    style={[
                      styles.tfChip,
                      tf === k ? styles.tfChipActive : null,
                    ]}
                  >
                    <Text style={[styles.tfText, tf === k ? styles.tfTextActive : null]}>
                      {k.replace('min', ' min')}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <View style={styles.card}>
              <ScoreRing score={LV?.v?.conf ?? 0} side={LV?.v?.d ?? 0} />
              <View style={styles.rowBetween}>
                <View>
                  <Text style={[styles.side, { color: LV?.v?.d > 0 ? COLORS.up : LV?.v?.d < 0 ? COLORS.dn : COLORS.mu }]}>
                    {sideLabel(LV?.v?.d ?? 0)}
                  </Text>
                  <Text style={styles.muted}>{LV?.v?.q ?? '-'}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.muted}>{LV?.sym ?? '-'}</Text>
                  <Text style={styles.muted}>{LV?.tf ?? '-'}</Text>
                  <Text style={styles.muted}>{pay}%</Text>
                </View>
              </View>
              <View style={styles.rowBetweenSpaced}>
                <Text style={styles.muted}>Entry</Text>
                <Text style={styles.muted}>{formatTime(LV?.tg ?? Date.now())}</Text>
              </View>
              <TouchableOpacity
                onPress={handleScan}
                disabled={scanning}
                style={[styles.primaryButton, { marginTop: 10 }]}
              >
                <Text style={styles.primaryText}>{scanning ? '…' : t('scan')}</Text>
              </TouchableOpacity>
              {LV?.mk ? (
                <View style={styles.note}>
                  <Text style={styles.muted}>{LV.mk}</Text>
                </View>
              ) : null}
              {feedMeta ? (
                <View style={styles.note}>
                  <Text style={[styles.muted, feedMeta.source === 'p2p' ? { color: COLORS.up } : null]}>
                    {feedMeta.source === 'p2p'
                      ? `Open Feed · ${feedMeta.p2p?.contributors || 0} peer(s) · ${feedMeta.p2p?.barCount || 0} shared candles · ${feedMeta.p2p?.tickCount || 0} live ticks`
                      : feedMeta.note || 'Open Feed: no shared data yet (demo prices).'}
                  </Text>
                </View>
              ) : null}
            </View>

            <GaleCard lv={LV} t={t} gale={gale} stake={stake} mult={mult} pay={pay} />
            <View style={{ gap: 8, marginTop: 6 }}>
              <PatternChips patterns={LV?.v?.f ?? []} />
            </View>
            <CandleChart candles={chartCandles} width={SCREEN_WIDTH - 24} />
            <TouchableOpacity onPress={handleScanAll} style={styles.secondaryButton}>
              <Text style={styles.accentText}>{t('all')}</Text>
            </TouchableOpacity>
            <Text style={[styles.muted, { marginTop: 8 }]}>{t('disc')}</Text>
          </>
        )}

        {tab === 'mkt' && (
          <View style={{ gap: 8 }}>
            <TouchableOpacity onPress={handleScanAll} style={styles.primaryButton}>
              <Text style={styles.primaryText}>{t('all')}</Text>
            </TouchableOpacity>
            <View style={styles.card}>
              <Text style={styles.muted}>Pairs: {PAIRS.length}</Text>
              <FlatList
                data={PAIRS}
                keyExtractor={(item) => item}
                scrollEnabled={false}
                renderItem={({ item }) => (
                  <TouchableOpacity style={styles.listRow}>
                    <Text style={styles.rowText}>{item}</Text>
                    <Text style={styles.muted}>{scoreChip(pair === item ? LV?.v?.conf ?? 0 : 0)}</Text>
                  </TouchableOpacity>
                )}
              />
            </View>
          </View>
        )}

        {tab === 'jr' && (
          <View style={{ gap: 8 }}>
            <View style={styles.card}>
              <FlatList
                data={jr}
                keyExtractor={(item, i) => String(i)}
                renderItem={({ item }) => (
                  <View style={styles.listRow}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.rowText}>{item.sym}</Text>
                      <Text style={{ color: item.d > 0 ? COLORS.up : item.d < 0 ? COLORS.dn : COLORS.mu }}>
                        {item.r || '…'}
                      </Text>
                    </View>
                    <Text style={styles.muted}>{item.tf} · {formatTime(item.tg || 0)}</Text>
                  </View>
                )}
              />
            </View>
            <TouchableOpacity onPress={clearJournal} style={styles.secondaryButton}>
              <Text style={styles.dangerText}>{t('clr')}</Text>
            </TouchableOpacity>
          </View>
        )}

        {tab === 'set' && (
          <ScrollView contentContainerStyle={{ gap: 10 }}>
            <View style={styles.card}>
              <Text style={styles.label}>Broker</Text>
              <OptionPicker
                value={broker}
                options={Object.keys(BROKERS)}
                onChange={setBroker}
                style={styles.pickerWide}
              />
              <View style={styles.rowBetweenSpaced}>
                <Text style={styles.label}>{t('pay')}</Text>
                <TextInput
                  value={String(pay)}
                  keyboardType="numeric"
                  onChangeText={(v) => setPay(Number(v) || 92)}
                  style={styles.input}
                />
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.label}>{t('ds')}</Text>
              <OptionPicker value={src} options={SOURCE_OPTIONS} onChange={setSrc} style={styles.pickerWide} />
              <Text style={styles.label}>{t('tz')}</Text>
              <OptionPicker value={tz} options={TZ_OPTIONS} onChange={setTz} style={styles.pickerWide} />
            </View>

            <View style={styles.card}>
              <Toggle label="Open Feed (peer-shared data)" value={useP2p} onChange={setUseP2p} />
              <Text style={styles.muted}>
                When on, candle scans include real broker data shared by Goshen extension users on the same broker.
                Data is read-only for this app and expires automatically. Turn it off to use demo data only.
              </Text>
            </View>

            <View style={styles.card}>
              <Text style={styles.label}>{t('gl')}</Text>
              <View style={styles.rowBetweenSpaced}>
                <Text style={styles.label}>{t('lv')}</Text>
                <OptionPicker value={gale} options={galeOptions} onChange={setGale} style={styles.pickerNarrow} />
              </View>
              <View style={styles.rowBetweenSpaced}>
                <Text style={styles.label}>{t('sk')}</Text>
                <TextInput value={String(stake)} keyboardType="numeric" onChangeText={setStake} style={styles.input} />
              </View>
              <View style={styles.rowBetweenSpaced}>
                <Text style={styles.label}>{t('mu')}</Text>
                <TextInput value={String(mult)} keyboardType="numeric" onChangeText={setMult} style={styles.input} />
              </View>
            </View>

            <View style={styles.card}>
              <Toggle label={t('auto')} value={auto} onChange={setAuto} />
              <Toggle label={t('kz')} value={kz} onChange={setKz} />
              <Toggle label={t('skp')} value={skp} onChange={setSkp} />
              <Toggle label={t('ind')} value={ind} onChange={setInd} />
            </View>

            <View style={styles.note}>
              <Text style={styles.muted}>{t('gw')}</Text>
            </View>
            <View style={styles.card}>
              <Text style={styles.muted}>{t('minq')}: {minq}</Text>
              <Text style={styles.muted}>{t('ld')}: {lead}</Text>
              <Text style={styles.muted}>{lang.toUpperCase()} · TH {TH[minq] || TH.medium}</Text>
            </View>
          </ScrollView>
        )}
      </ScrollView>

      <View style={styles.tabBar}>
        {['scan', 'mkt', 'jr', 'set'].map((name) => {
          const active = tab === name;
          const labels = { scan: t('nScan'), mkt: t('nMkt'), jr: t('nJr'), set: t('nSet') };
          const icons = { scan: '>', mkt: '=', jr: 'J', set: 'S' };
          return (
            <TouchableOpacity
              key={name}
              onPress={() => setTab(name)}
              style={[styles.tabItem, active ? styles.tabItemActive : null]}
            >
              <View style={[styles.tabIcon, active ? styles.tabIconActive : null]}>
                <Text style={[styles.tabIconText, active ? styles.tabIconTextActive : null]}>{icons[name]}</Text>
              </View>
              <Text style={[styles.tabLabel, active ? styles.accentText : null]}>{labels[name]}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

function Toggle({ label, value, onChange }) {
  return (
    <View style={styles.rowBetweenSmall}>
      <Text style={styles.label}>{label}</Text>
      <Switch value={value} onValueChange={onChange} />
    </View>
  );
}

function OptionPicker({ value, options, onChange, style }) {
  const [open, setOpen] = useState(false);
  const list = options.map((o) => (o && typeof o === 'object' ? o : { label: String(o), value: o }));
  const current = list.find((o) => o.value === value);

  return (
    <View style={style}>
      <TouchableOpacity style={styles.pickerButton} onPress={() => setOpen(true)}>
        <Text style={styles.pickerText}>{current?.label ?? String(value)}</Text>
      </TouchableOpacity>
      <Modal transparent visible={open} animationType="fade" onRequestClose={() => setOpen(false)}>
        <TouchableWithoutFeedback onPress={() => setOpen(false)}>
          <View style={styles.backdrop}>
            <View style={styles.modalBox}>
              {list.map((o) => (
                <TouchableOpacity
                  key={String(o.value)}
                  onPress={() => {
                    onChange(o.value);
                    setOpen(false);
                  }}
                  style={[styles.modalRow, o.value === value ? styles.modalRowActive : null]}
                >
                  <Text style={[styles.modalText, o.value === value ? styles.accentText : null]}>{o.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </TouchableWithoutFeedback>
      </Modal>
    </View>
  );
}

function sideLabel(d) {
  if (d > 0) return 'BUY';
  if (d < 0) return 'SELL';
  return '—';
}

function formatTime(ts) {
  if (!ts) return '--:--';
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function scoreChip(s) {
  if (!s) return '-';
  return `${s}/100`;
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: COLORS.card,
    borderBottomWidth: 1,
    borderColor: COLORS.bd,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  logo: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: COLORS.ac,
    justifyContent: 'center',
    alignItems: 'center',
  },
  logoText: { color: '#fff', fontWeight: 'bold', fontSize: 14 },
  title: { fontWeight: '800', fontSize: 18, flex: 1, color: COLORS.ink },
  linkText: { fontSize: 11, fontWeight: '600', color: COLORS.ac },
  content: { paddingHorizontal: 12, paddingBottom: 90 },
  card: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.bd,
    borderRadius: 14,
    padding: 12,
    marginTop: 8,
  },
  label: { fontSize: 11, fontWeight: '600', color: COLORS.mu },
  muted: { fontSize: 10, color: COLORS.mu },
  side: { fontSize: 11, fontWeight: '800' },
  accentText: { color: COLORS.ac, fontWeight: '600', fontSize: 14 },
  dangerText: { color: COLORS.dn, fontWeight: '600', fontSize: 13 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 },
  rowBetweenSpaced: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 },
  rowBetweenSmall: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  tfChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, backgroundColor: COLORS.chip },
  tfChipActive: { backgroundColor: COLORS.ac },
  tfText: { color: COLORS.mu, fontSize: 12, fontWeight: '600' },
  tfTextActive: { color: '#fff' },
  primaryButton: { backgroundColor: COLORS.ac, paddingVertical: 14, borderRadius: 14, alignItems: 'center' },
  primaryText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  secondaryButton: { marginTop: 10, paddingVertical: 12, borderRadius: 14, backgroundColor: COLORS.chip, alignItems: 'center' },
  note: { marginTop: 8, padding: 8, backgroundColor: COLORS.chip, borderRadius: 10 },
  listRow: { paddingVertical: 8, borderBottomWidth: 1, borderColor: COLORS.bd },
  rowText: { fontSize: 13, color: COLORS.ink },
  input: { width: 70, borderWidth: 1, borderColor: COLORS.bd, borderRadius: 8, padding: 8, color: COLORS.ink },
  pickerWide: { width: '100%', marginTop: 6 },
  pickerNarrow: { width: 90 },
  pickerButton: {
    borderWidth: 1,
    borderColor: COLORS.bd,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 9,
    backgroundColor: COLORS.card,
  },
  pickerText: { fontSize: 12, color: COLORS.ink },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'center', alignItems: 'center' },
  modalBox: { backgroundColor: '#fff', borderRadius: 14, padding: 8, width: '80%', maxHeight: '70%' },
  modalRow: { paddingHorizontal: 12, paddingVertical: 12, borderRadius: 10 },
  modalRowActive: { backgroundColor: COLORS.chip },
  modalText: { fontSize: 13, color: COLORS.ink },
  tabBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: COLORS.card,
    borderTopWidth: 1,
    borderColor: COLORS.bd,
    paddingBottom: 12,
    paddingHorizontal: 8,
  },
  tabItem: { alignItems: 'center', paddingVertical: 6, borderRadius: 12, paddingHorizontal: 8 },
  tabItemActive: { backgroundColor: COLORS.chip },
  tabIcon: { padding: 6, borderRadius: 10 },
  tabIconActive: { backgroundColor: COLORS.ac },
  tabIconText: { color: COLORS.mu, fontSize: 18 },
  tabIconTextActive: { color: '#fff' },
  tabLabel: { fontSize: 10, fontWeight: '600', color: COLORS.mu, marginTop: 2 },
});
