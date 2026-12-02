import { View, Text, StyleSheet } from 'react-native';

export default function GaleCard({ lv, t, gale, stake, mult, pay }) {
  const d = lv?.v?.d ?? 0;
  const conf = lv?.v?.conf ?? 0;
  const py = pay / 100;
  const st = stepMs => {
    const s = stake * Math.pow(mult, st);
    return { stake: s, win: s * py - (st > 0 ? 0 : 0) };
  };

  const rows = [];
  let lost = 0;
  for (let k = 0; k <= gale; k++) {
    const s = stake * Math.pow(mult, k);
    const w = s * py - lost;
    rows.push({ k, s, w, label: k === 0 ? t('en0') : `G${k}` });
    lost += s;
  }

  return (
    <View style={[styles.card, lv && d ? {} : styles.disabled]}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
        <Text style={styles.label}>{t('gl')}</Text>
        <Text style={styles.risk}>Risk {(-lost).toFixed(2)}</Text>
      </View>
      {rows.map((r) => (
        <View key={r.k} style={styles.row}>
          <Text style={styles.rowLabel}>{r.label}</Text>
          <Text style={styles.rowStake}>${r.s.toFixed(2)}</Text>
          <Text style={[styles.rowWin, r.w > 0 ? styles.win : styles.loss]}>
            {r.w >= 0 ? '+' : ''}{r.w.toFixed(2)}
          </Text>
        </View>
      ))}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
        <Text style={[styles.label, styles.muted]}>{t('rk')}</Text>
        <Text style={[styles.label, { color: '#e5484d', fontWeight: '800' }]}>{(-lost).toFixed(2)}</Text>
      </View>
      {!d && (
        <View style={styles.hint}>
          <Text style={styles.hintText}>{t('disc')}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#fff', borderWidth: 1, borderColor: '#e3e7f3', borderRadius: 14,
    padding: 12, marginTop: 8,
  },
  disabled: { opacity: 0.55 },
  label: { fontSize: 10, fontWeight: '600', color: '#6b7490', marginBottom: 4 },
  risk: { fontSize: 11, color: '#e5484d', fontWeight: '700' },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5 },
  rowLabel: { fontSize: 11, color: '#131a33' },
  rowStake: { fontSize: 11, color: '#6b7490' },
  rowWin: { fontSize: 11, fontWeight: '600' },
  win: { color: '#12a36a' },
  loss: { color: '#e5484d' },
  hint: { marginTop: 8, padding: 8, backgroundColor: '#eceffa', borderRadius: 10 },
  hintText: { fontSize: 9, color: '#6b7490' },
  muted: { color: '#9aa3c7' },
});
