import { View, Text, StyleSheet } from 'react-native';

export default function ScoreRing({ score = 0, side = 0, size = 132 }) {
  const ringColor = side > 0 ? '#12a36a' : side < 0 ? '#e5484d' : '#5b5bf0';
  const ringBase = side > 0 ? 'rgba(18,163,106,0.14)' : side < 0 ? 'rgba(229,72,77,0.14)' : 'rgba(91,91,240,0.14)';
  const pct = Math.max(0, Math.min(100, score));
  const centerSize = size / 2;

  return (
    <View style={styles.wrapper}>
      <View style={[styles.circle, { width: size, height: size, backgroundColor: ringBase }]}>
        <View style={[styles.progress, { width: `${pct}%`, backgroundColor: ringColor }]} />
        <View
          style={[
            styles.center,
            {
              width: centerSize,
              height: centerSize,
              borderRadius: centerSize / 2,
              transform: [{ translateX: -centerSize / 2 }, { translateY: -centerSize / 2 }],
            },
          ]}
        >
          <Text style={[styles.value, { color: ringColor }]}>{pct}</Text>
          <Text style={styles.label}>/100</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { alignItems: 'center', justifyContent: 'center' },
  circle: {
    position: 'relative',
    borderRadius: 999,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  progress: {
    position: 'absolute',
    left: 0,
    bottom: 0,
    height: '100%',
  },
  center: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  value: { fontSize: 26, fontWeight: '800' },
  label: { fontSize: 11, color: '#6b7490', marginTop: 2 },
});
