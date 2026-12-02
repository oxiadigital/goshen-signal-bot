import { View, Text, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

export default function ScoreRing({ score = 0, side = 0, size = 132 }) {
  const ringColor = side > 0 ? '#12a36a' : side < 0 ? '#e5484d' : '#5b5bf0';
  const pct = Math.max(0, Math.min(100, score));
  const sweep = (pct / 100) * 360;

  return (
    <View style={styles.wrapper}>
      <View style={[styles.ring, { width: size, height: size }]}>
        <LinearGradient
          colors={[ringColor, ringColor, '#eceffa', '#eceffa']}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 0 }}
          style={styles.gradient}
        />
      </View>
      <View style={styles.center}>
        <Text style={[styles.value, { color: side > 0 ? '#12a36a' : side < 0 ? '#e5484d' : '#5b5bf0' }]}>
          {pct}
        </Text>
        <Text style={styles.label}>/100</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { alignItems: 'center', justifyContent: 'center' },
  ring: {
    position: 'relative',
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: '#eceffa',
  },
  gradient: {
    position: 'absolute',
    top: 0, left: 0, right: 0, bottom: 0,
    borderRadius: 999,
    // Safari/RN linear-gradient has no sweep; we fake a partial ring via opacity overlay
  },
  center: {
    position: 'absolute',
    top: '50%', left: '50%',
    transform: [{ translateX: -size / 4 }, { translateY: -size / 4 }],
    width: size / 2,
    height: size / 2,
    borderRadius: 999,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  value: { fontSize: 26, fontWeight: '800', lineHeight: 1 },
  label: { fontSize: 11, color: '#6b7490', marginTop: 2 },
});
