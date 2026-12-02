import { View, Text, StyleSheet } from 'react-native';

export default function PatternChips({ patterns = [] }) {
  if (patterns.length === 0) {
    return (
      <View style={styles.wrapper}>
        <Text style={styles.empty}>—</Text>
      </View>
    );
  }
  return (
    <View style={styles.wrapper}>
      {patterns.map((p, i) => (
        <View key={i} style={[styles.chip, p.v > 0 ? styles.up : styles.down]}>
          <Text style={styles.chipText}>{p.n}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 16,
    fontSize: 11.5, fontWeight: '600',
  },
  chipText: {},
  up: { backgroundColor: 'rgba(18, 163, 106, 0.14)', borderWidth: 1, borderColor: 'rgba(18, 163, 106, 0.35)' },
  down: { backgroundColor: 'rgba(229, 72, 77, 0.14)', borderWidth: 1, borderColor: 'rgba(229, 72, 77, 0.35)' },
  empty: { color: '#6b7490', fontSize: 11 },
});
