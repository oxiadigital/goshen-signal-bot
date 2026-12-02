import { View, Text, StyleSheet } from 'react-native';
import Svg, { Line, Rect } from 'react-native-svg';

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
  const padH = 24;
  const cw = (width - padW * 2) / Math.max(data.length, 1);

  const y = (p) => height - padH - ((Number(p) - lo) / range) * (height - padH * 2);

  return (
    <View style={[styles.container, { width, height }]}>
      <Svg width={width} height={height}>
        {/* FVG bands placeholder (subtle) */}
        {data.map((d, i) => {
          const x = padW + i * cw + cw / 2;
          const top = y(d.h);
          const bottom = y(d.l);
          const openY = y(d.o);
          const closeY = y(d.c);
          const isUp = Number(d.c) >= Number(d.o);
          const color = isUp ? '#12a36a' : '#e5484d';
          return (
            <React.Fragment key={i}>
              <Line x1={x} y1={top} x2={x} y2={bottom} stroke={color} strokeWidth={1.2} />
              <Rect
                x={x - cw * 0.35}
                y={Math.min(openY, closeY)}
                width={cw * 0.7}
                height={Math.max(1.5, Math.abs(closeY - openY))}
                fill={color}
              />
            </React.Fragment>
          );
        })}
      </Svg>
      <View style={styles.axis}>
        <Text style={styles.axisText}>{hi.toFixed(4)}</Text>
        <Text style={[styles.axisText, styles.right]}>{lo.toFixed(4)}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: '#eceffa', borderRadius: 12, padding: 10, position: 'relative' },
  empty: { color: '#6b7490', fontSize: 12, textAlign: 'center', marginTop: height / 2 - 10 },
  axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  axisText: { fontSize: 9, color: '#6b7490' },
  right: { textAlign: 'right' },
});
