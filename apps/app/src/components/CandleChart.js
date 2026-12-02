import { View, Text, StyleSheet, ScrollView } from 'react-native';

export default function CandleChart({ candles = [], width = 300, height = 160 }) {
  const data = candles.slice(-60);
  if (data.length === 0) {
    return (
      <View style={[styles.container, { width, height }]}>
        <Text style={styles.empty}>No candle data yet</Text>
      </View>
    );
  }

  const highs = data.map((d) => Number(d.h));
  const lows = data.map((d) => Number(d.l));
  const hi = Math.max(...highs);
  const lo = Math.min(...lows);
  const range = hi - lo || 1;
  const padW = 8;
  const chartHeight = Math.max(40, height - 44);
  const cw = Math.max(4, (width - padW * 2) / data.length);
  const y = (p) => chartHeight - ((Number(p) - lo) / range) * chartHeight;

  return (
    <View style={[styles.container, { width, height }]}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.scroll}>
        <View style={{ flexDirection: 'row', width: cw * data.length, height: chartHeight }}>
          {data.map((d, i) => {
            const top = y(d.h);
            const bottom = y(d.l);
            const openY = y(d.o);
            const closeY = y(d.c);
            const color = Number(d.c) >= Number(d.o) ? '#12a36a' : '#e5484d';
            return (
              <View key={i} style={[styles.candle, { width: cw, height: chartHeight }]}>
                <View style={[styles.wick, { top, height: Math.max(1, bottom - top), backgroundColor: color }]} />
                <View
                  style={[
                    styles.body,
                    {
                      top: Math.min(openY, closeY),
                      height: Math.max(1.5, Math.abs(closeY - openY)),
                      backgroundColor: color,
                    },
                  ]}
                />
              </View>
            );
          })}
        </View>
      </ScrollView>
      <View style={styles.axis}>
        <Text style={styles.axisText}>{hi.toFixed(4)}</Text>
        <Text style={styles.axisText}>{lo.toFixed(4)}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: '#eceffa', borderRadius: 12, padding: 10 },
  scroll: { flex: 1 },
  empty: { color: '#6b7490', fontSize: 12, textAlign: 'center', marginTop: 50 },
  candle: { position: 'relative' },
  wick: { position: 'absolute', left: '50%', width: 1.2 },
  body: { position: 'absolute', left: '15%', width: '70%', borderRadius: 2 },
  axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  axisText: { fontSize: 9, color: '#6b7490' },
});
