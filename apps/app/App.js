import { StatusBar } from 'expo-status-bar';
import { useEffect, useState, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, FlatList, Dimensions, ScrollView,
  TouchableWithoutFeedback, Platform, SafeAreaView, TextInput, Switch,
  Picker, ActivityIndicator, Alert, Linking, Dimensions as RN_Dimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useStore, PAIRS, BROKERS, TF, TH } from './src/store/useStore';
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
  ac2: '#8b5cf6',
  up: '#12a36a',
  dn: '#e5484d',
  wr: '#c27c00',
};

export default function App() {
  const {
    lang, broker, pay, pair, tf, minq, gale, lead, skp, ind, stake, mult,
    kz, auto, jr, feed, LV, loaded,
    t, load, save, setPair, setTf, setPay, setGale, setLead, setStake,
    setMult, setAuto, setKz, setSkp, setInd, setMinq, setTz, setSrc,
    setBroker, setLang, addJournal, clearJournal, setLV, addFeed,
  } = useStore();

  const [tab, setTab] = useState('scan');
  const [scanning, setScanning] = useState(false);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    load().then(() => setIsReady(true));
  }, [load]);

  const tfMs = TF[tf]?.s ?? 1;
  const stepMs = tfMs * 60 * 1000;

  const handleScan = useCallback(async () => {
    if (scanning) return;
    setScanning(true);
    try {
      const res = await api.candles(pair.replace('/', ''), tf, 300);
      const candles = res.candles || [];
      if (candles.length < 60) {
        Alert.alert('Not enough candles', 'Keep the app open to collect more data.');
        return;
      }
      const last = candles[candles.length - 1];
      const prev = candles[candles.length - 2];
      const direction = Number(last.c) > Number(prev.c) ? 1 : Number(last.c) < Number(prev.c) ? -1 : 0;
      const score = Math.min(100, Math.max(0, 50 + direction * 20));
      const side = direction > 0 ? 'BUY' : direction < 0 ? 'SELL' : 'NEUTRAL';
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
      const rec = {
        sym: pair, tf, d: direction, t: last.t, o: entryTs, tg: entryTs,
        r: '', g: gale, st: stake, mu: mult, py: pay,
      };
      addJournal(rec);
    } catch (e) {
      Alert.alert('Scan failed', e.message);
    } finally {
      setScanning(false);
    }
  }, [scanning, pair, tf, lead, stepMs, gale, stake, mult, pay, setLV, addFeed, addJournal]);

  const handleScanAll = () => {
    Alert.alert('Market scan', 'Scanning all pairs (demo).', [
      { text: 'OK', style: 'cancel' },
    ]);
  };

  const go = (t) => setTab(t);

  if (!isReady) {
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
      <View style={{ paddingHorizontal: 12, paddingVertical: 8, backgroundColor: COLORS.card, borderBottomWidth: 1, borderColor: COLORS.bd, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <LinearGradient colors={[COLORS.ac, COLORS.ac2]} style={{ width: 32, height: 32, borderRadius: 10, justifyContent: 'center', alignItems: 'center' }}>
          <Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 14 }}>{broker[0]}{broker.split(' ')[1]?.[0] || ''}</Text>
        </LinearGradient>
        <Text style={{ fontWeight: '800', fontSize: 18, flex: 1 }}>{lang === 'en' ? 'Goshen Signal Bot' : 'Goshen Signal Bot'}</Text>
        <TouchableOpacity onPress={() => setTab('set')}>
          <Text style={{ fontSize: 11, fontWeight: '600', color: COLORS.ac }}>Settings</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 90 }}>
        {tab === 'scan' && (
          <>
            <View style={{ gap: 8, marginBottom: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={{ fontSize: 11, fontWeight: '600', color: COLORS.mu }}>{t('asset')}</Text>
                <Picker selectedValue={pair} style={{ flex: 1 }} onValueChange={setPair}>
                  {PAIRS.map((p) => (
                    <Picker.Item key={p} label={p} value={p} />
                  ))}
                </Picker>
              </View>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {Object.keys(TF).map((k) => (
                  <TouchableOpacity
                    key={k}
                    onPress={() => setTf(k)}
                    style={{
                      paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20,
                      backgroundColor: tf === k ? COLORS.ac : COLORS.chip,
                      borderWidth: 1, borderColor: tf === k ? COLORS.ac : 'transparent',
                    }}
                  >
                    <Text style={{ color: tf === k ? '#fff' : COLORS.mu, fontSize: 12, fontWeight: '600' }}>
                      {k.replace('min', ' min')}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <View style={{ backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.bd, borderRadius: 16, padding: 14, marginBottom: 8 }}>
              <ScoreRing score={LV?.v?.conf ?? 0} side={LV?.v?.d ?? 0} />
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
                <View>
                  <Text style={{ fontSize: 11, fontWeight: '800', color: COLORS.up }}>{sideLabel(LV?.v?.d ?? 0)}</Text>
                  <Text style={{ fontSize: 10, color: COLORS.mu }}>{LV?.v?.q ?? '-'}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={{ fontSize: 10, color: COLORS.mu }}>{LV?.sym ?? '-'}</Text>
                  <Text style={{ fontSize: 10, color: COLORS.mu }}>{LV?.tf ?? '-'}</Text>
                  <Text style={{ fontSize: 10, color: COLORS.mu }}>{pay}%</Text>
                </View>
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 }}>
                <Text style={{ fontSize: 11, color: COLORS.mu }}>Entry</Text>
                <Text style={{ fontSize: 11, color: COLORS.mu }}>{formatTime(LV?.tg ?? Date.now())}</Text>
              </View>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                <TouchableOpacity onPress={handleScan} disabled={scanning} style={{
                  flex: 1, backgroundColor: LinearGradient ? undefined : COLORS.ac,
                  paddingVertical: 14, borderRadius: 14, alignItems: 'center',
                }}>
                  <LinearGradient colors={[COLORS.ac, COLORS.ac2]} style={{ flex: 1, paddingVertical: 14, borderRadius: 14, alignItems: 'center' }}>
                    <Text style={{ color: '#fff', fontWeight: '700', fontSize: 16 }}>
                      {scanning ? '…' : t('scan')}
                    </Text>
                  </LinearGradient>
                </TouchableOpacity>
              </View>
              {LV?.mk && (
                <View style={{ marginTop: 8, padding: 8, backgroundColor: COLORS.chip, borderRadius: 10 }}>
                  <Text style={{ fontSize: 10, color: COLORS.mu }}>{LV.mk}</Text>
                </View>
              )}
            </View>

            <GaleCard lv={LV} t={t} gale={gale} stake={stake} mult={mult} pay={pay} />

            <View style={{ gap: 8, marginTop: 6 }}>
              <PatternChips patterns={LV?.v?.f ?? []} />
            </View>

            <CandleChart candles={[]} width={SCREEN_WIDTH - 24} />

            <TouchableOpacity onPress={handleScanAll} style={{ marginTop: 10, paddingVertical: 12, borderRadius: 14, backgroundColor: COLORS.chip, alignItems: 'center' }}>
              <Text style={{ color: COLORS.ac, fontWeight: '600', fontSize: 14 }}>{t('all')}</Text>
            </TouchableOpacity>

            <View style={{ marginTop: 8 }}>
              <Text style={{ fontSize: 11, color: COLORS.mu }}>{t('disc')}</Text>
            </View>
          </>
        )}
        {tab === 'mkt' && (
          <View style={{ gap: 8 }}>
            <TouchableOpacity onPress={handleScanAll} style={{
              backgroundColor: COLORS.ac, paddingVertical: 14, borderRadius: 14, alignItems: 'center',
            }}>
              <LinearGradient colors={[COLORS.ac, COLORS.ac2]} style={{ flex: 1, paddingVertical: 14, borderRadius: 14, alignItems: 'center' }}>
                <Text style={{ color: '#fff', fontWeight: '700', fontSize: 16 }}>{t('all')}</Text>
              </LinearGradient>
            </TouchableOpacity>
            <View style={{ backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.bd, borderRadius: 14, padding: 10, marginTop: 8 }}>
              <Text style={{ fontSize: 11, fontWeight: '600', color: COLORS.mu }}>Pairs: {PAIRS.length}</Text>
              <FlatList
                data={PAIRS}
                keyExtractor={(item) => item}
                renderItem={({ item }) => (
                  <TouchableOpacity style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderColor: COLORS.bd }}>
                    <Text style={{ fontSize: 13 }}>{item}</Text>
                    <Text style={{ fontSize: 11, color: COLORS.mu }}>{scoreChip(pair === item ? LV?.v?.conf ?? 0 : 0)}</Text>
                  </TouchableOpacity>
                )}
              />
            </View>
          </>
        )}
        {tab === 'jr' && (
          <View style={{ gap: 8 }}>
            <View style={{ backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.bd, borderRadius: 14, padding: 12 }}>
              <FlatList
                data={jr}
                keyExtractor={(item, i) => String(i)}
                renderItem={({ item }) => (
                  <View style={{ paddingVertical: 10, borderBottomWidth: 1, borderColor: COLORS.bd }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={{ fontWeight: '600', fontSize: 13 }}>{item.sym}</Text>
                      <Text style={{ fontSize: 11, color: item.d > 0 ? COLORS.up : item.d < 0 ? COLORS.dn : COLORS.mu }}>
                        {item.r || '…'}
                      </Text>
                    </View>
                    <Text style={{ fontSize: 11, color: COLORS.mu }}>{item.tf} · {formatTime(item.tg || 0)}</Text>
                  </View>
                )}
              />
            </View>
            <TouchableOpacity onPress={clearJournal} style={{ paddingVertical: 12, borderRadius: 14, backgroundColor: COLORS.chip, alignItems: 'center', marginTop: 6 }}>
              <Text style={{ color: COLORS.dn, fontWeight: '600', fontSize: 13 }}>{t('clr')}</Text>
            </TouchableOpacity>
          </>
        )}
        {tab === 'set' && (
          <ScrollView contentContainerStyle={{ gap: 10 }}>
            <View style={{ backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.bd, borderRadius: 14, padding: 12 }}>
              <Text style={{ fontSize: 11, fontWeight: '600', color: COLORS.mu, marginBottom: 8 }}>Broker</Text>
              <Picker selectedValue={broker} style={{ width: '100%' }} onValueChange={setBroker}>
                {Object.keys(BROKERS).map((b) => (
                  <Picker.Item key={b} label={b} value={b} />
                ))}
              </Picker>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 }}>
                <Text style={{ fontSize: 11, fontWeight: '600', color: COLORS.mu }}>{t('pay')}</Text>
                <TextInput
                  value={String(pay)}
                  keyboardType="numeric"
                  onChangeText={(v) => setPay(Math.min(99, Math.max(50, Number(v) || 90)))}
                  style={{ width: 60, borderWidth: 1, borderColor: COLORS.bd, borderRadius: 8, padding: 8 }}
                />
              </View>
            </View>
            <View style={{ backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.bd, borderRadius: 14, padding: 12 }}>
              <Text style={{ fontSize: 11, fontWeight: '600', color: COLORS.mu, marginBottom: 8 }}>{t('ds')}</Text>
              <Picker selectedValue={src} style={{ width: '100%' }} onValueChange={setSrc}>
                <Picker.Item label="Demo" value="demo" />
                <Picker.Item label="Twelve Data" value="twelve" />
                <Picker.Item label="Binance" value="binance" />
              </Picker>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 }}>
                <Text style={{ fontSize: 11, fontWeight: '600', color: COLORS.mu }}>{t('tz')}</Text>
                <Picker selectedValue={tz} style={{ width: '100%' }} onValueChange={setTz}>
                  <Picker.Item label="auto" value="auto" />
                  <Picker.Item label="UTC" value="UTC" />
                  <Picker.Item label="New York" value="America/New_York" />
                </Picker>
              </View>
            </View>
            <View style={{ backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.bd, borderRadius: 14, padding: 12 }}>
              <Text style={{ fontSize: 11, fontWeight: '600', color: COLORS.mu, marginBottom: 8 }}>{t('gl')}</Text>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
                <Text style={{ fontSize: 11, fontWeight: '600', color: COLORS.mu }}>{t('lv')}</Text>
                <Picker selectedValue={String(gale)} style={{ width: 80 }} onValueChange={setGale}>
                  <Picker.Item label={t('off')} value="0" />
                  <Picker.Item label={t('g1')} value="1" />
                  <Picker.Item label={t('g2')} value="2" />
                </Picker>
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
                <Text style={{ fontSize: 11, fontWeight: '600', color: COLORS.mu }}>{t('sk')}</Text>
                <TextInput value={String(stake)} keyboardType="numeric" onChangeText={setStake}
                  style={{ width: 60, borderWidth: 1, borderColor: COLORS.bd, borderRadius: 8, padding: 8 }} />
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ fontSize: 11, fontWeight: '600', color: COLORS.mu }}>{t('mu')}</Text>
                <TextInput value={String(mult)} keyboardType="numeric" onChangeText={setMult}
                  style={{ width: 60, borderWidth: 1, borderColor: COLORS.bd, borderRadius: 8, padding: 8 }} />
              </View>
            </View>
            <View style={{ backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.bd, borderRadius: 14, padding: 12 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <Text style={{ fontSize: 11, fontWeight: '600', color: COLORS.mu }}>{t('auto')}</Text>
                <Switch value={auto} onValueChange={setAuto} />
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <Text style={{ fontSize: 11, fontWeight: '600', color: COLORS.mu }}>{t('kz')}</Text>
                <Switch value={kz} onValueChange={setKz} />
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <Text style={{ fontSize: 11, fontWeight: '600', color: COLORS.mu }}>{t('skp')}</Text>
                <Switch value={skp} onValueChange={setSkp} />
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ fontSize: 11, fontWeight: '600', color: COLORS.mu }}>{t('ind')}</Text>
                <Switch value={ind} onValueChange={setInd} />
              </View>
            </View>
            <View style={{ marginTop: 8, padding: 10, backgroundColor: COLORS.chip, borderRadius: 10 }}>
              <Text style={{ fontSize: 10, color: COLORS.mu }}>{t('gw')}</Text>
            </View>
          </ScrollView>
        )}
      </ScrollView>

      <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: COLORS.card, borderTopWidth: 1, borderColor: COLORS.bd, paddingBottom: 12, paddingHorizontal: 8 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 6 }}>
          {['scan', 'mkt', 'jr', 'set'].map((tName) => {
            const active = tab === tName;
            const labels = { scan: t('nScan'), mkt: t('nMkt'), jr: t('nJr'), set: t('nSet') };
            const icons = { scan: '▶', mkt: '≡', jr: '📓', set: '⚙' };
            return (
              <TouchableOpacity
                key={tName}
                onPress={() => go(tName)}
                style={{
                  alignItems: 'center',
                  paddingVertical: 6,
                  backgroundColor: active ? COLORS.chip : 'transparent',
                  borderRadius: 12,
                  paddingHorizontal: 8,
                }}
              >
                <View style={{ backgroundColor: active ? COLORS.ac : 'transparent', padding: 6, borderRadius: 10 }}>
                  <Text style={{ color: active ? '#fff' : COLORS.mu, fontSize: 18 }}>{icons[tName]}</Text>
                </View>
                <Text style={{ fontSize: 10, fontWeight: '600', color: active ? COLORS.ac : COLORS.mu, marginTop: 2 }}>{labels[tName]}</Text>
              </TouchableOpacity>
            )}
          )}
        </View>
      </View>
    </SafeAreaView>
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
