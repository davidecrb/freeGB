import React, { useMemo, useState } from 'react';
import {
  SafeAreaView, View, Text, Pressable, SectionList, Image, StyleSheet, Alert, Dimensions, StatusBar,
} from 'react-native';
import * as MediaLibrary from 'expo-media-library';
import { scanGallery, PhotoResult, REASON_LABELS, ReasonType } from './src/scanner';
import { THRESHOLDS } from './src/config';

const COLS = 3;
const TILE = (Dimensions.get('window').width - 16 * 2 - 6 * (COLS - 1)) / COLS;

type Phase = 'idle' | 'scanning' | 'done';

export default function App() {
  const [phase, setPhase] = useState<Phase>('idle');
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [results, setResults] = useState<PhotoResult[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  async function startScan() {
    const perm = await MediaLibrary.requestPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permesso negato', "Serve l'accesso alla galleria per analizzare le foto.");
      return;
    }
    if (perm.accessPrivileges === 'limited') {
      Alert.alert('Accesso limitato', 'Hai condiviso solo alcune foto: verranno analizzate solo quelle.');
    }
    setPhase('scanning');
    const found = await scanGallery((done, total) => setProgress({ done, total }));
    setResults(found);
    setSelected(new Set(found.filter((r) => r.score >= THRESHOLDS.preselect).map((r) => r.id)));
    setPhase('done');
  }

  // Raggruppa per motivo principale (quello con peso maggiore)
  const sections = useMemo(() => {
    const byReason = new Map<ReasonType, PhotoResult[]>();
    for (const r of results) {
      const main = r.reasons.reduce((a, b) => (b.weight > a.weight ? b : a)).type;
      byReason.set(main, [...(byReason.get(main) ?? []), r]);
    }
    return [...byReason.entries()].map(([type, items]) => ({
      title: REASON_LABELS[type],
      count: items.length,
      data: chunk(items, COLS),
    }));
  }, [results]);

  const selectedBytes = results.filter((r) => selected.has(r.id)).reduce((s, r) => s + r.bytes, 0);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  async function deleteSelected() {
    const ids = [...selected];
    if (!ids.length) return;
    try {
      // Il sistema operativo mostra la sua conferma: nulla viene cancellato senza il tuo ok.
      const ok = await MediaLibrary.deleteAssetsAsync(ids);
      if (ok) {
        setResults((prev) => prev.filter((r) => !selected.has(r.id)));
        setSelected(new Set());
        Alert.alert('Fatto', `Liberati circa ${formatBytes(selectedBytes)}.`);
      }
    } catch (e) {
      Alert.alert('Errore', String(e));
    }
  }

  return (
    <SafeAreaView style={s.root}>
      <StatusBar barStyle="dark-content" />
      <View style={s.header}>
        <Text style={s.title}>Pulisci Galleria</Text>
        <Text style={s.subtitle}>L'analisi avviene sul telefono: le foto non vengono caricate da nessuna parte.</Text>
      </View>

      {phase === 'idle' && (
        <View style={s.center}>
          <Pressable style={s.primary} onPress={startScan}>
            <Text style={s.primaryText}>Scansiona la galleria</Text>
          </Pressable>
        </View>
      )}

      {phase === 'scanning' && (
        <View style={s.center}>
          <Text style={s.progressText}>
            Analizzo {progress.done} di {progress.total || '…'} foto
          </Text>
          <View style={s.bar}>
            <View style={[s.barFill, { width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }]} />
          </View>
        </View>
      )}

      {phase === 'done' && (
        <>
          {results.length === 0 ? (
            <View style={s.center}><Text>Nessuna foto superflua trovata 🎉</Text></View>
          ) : (
            <SectionList
              sections={sections}
              keyExtractor={(row) => row.map((r) => r.id).join('|')}
              contentContainerStyle={{ padding: 16, paddingBottom: 120 }}
              stickySectionHeadersEnabled={false}
              renderSectionHeader={({ section }) => (
                <Text style={s.section}>{section.title} · {section.count}</Text>
              )}
              renderItem={({ item: row }) => (
                <View style={s.row}>
                  {row.map((p) => {
                    const on = selected.has(p.id);
                    return (
                      <Pressable key={p.id} onPress={() => toggle(p.id)} style={[s.tile, on && s.tileOn]}>
                        <Image source={{ uri: p.uri }} style={s.img} />
                        <View style={[s.check, on && s.checkOn]}>
                          <Text style={s.checkText}>{on ? '✓' : ''}</Text>
                        </View>
                        <Text style={s.badge}>{Math.round(p.score * 100)}%</Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            />
          )}
          <View style={s.footer}>
            <Pressable style={s.secondary} onPress={startScan}>
              <Text style={s.secondaryText}>Ripeti</Text>
            </Pressable>
            <Pressable style={[s.danger, !selected.size && { opacity: 0.4 }]} onPress={deleteSelected} disabled={!selected.size}>
              <Text style={s.primaryText}>
                Elimina {selected.size} foto{selectedBytes ? ` · ${formatBytes(selectedBytes)}` : ''}
              </Text>
            </Pressable>
          </View>
        </>
      )}
    </SafeAreaView>
  );
}

function chunk<T>(arr: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
}

function formatBytes(b: number) {
  if (b > 1e9) return `${(b / 1e9).toFixed(1)} GB`;
  if (b > 1e6) return `${(b / 1e6).toFixed(0)} MB`;
  return `${Math.round(b / 1e3)} KB`;
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F7F7F5' },
  header: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  title: { fontSize: 28, fontWeight: '700', color: '#111' },
  subtitle: { fontSize: 13, color: '#666', marginTop: 4 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  primary: { backgroundColor: '#1F6FEB', paddingVertical: 16, paddingHorizontal: 28, borderRadius: 14 },
  primaryText: { color: '#fff', fontWeight: '600', fontSize: 16 },
  progressText: { fontSize: 16, marginBottom: 12, color: '#333' },
  bar: { width: '80%', height: 8, borderRadius: 4, backgroundColor: '#E2E2DF', overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: '#1F6FEB' },
  section: { fontSize: 16, fontWeight: '600', marginTop: 16, marginBottom: 8, color: '#222' },
  row: { flexDirection: 'row', gap: 6, marginBottom: 6 },
  tile: { width: TILE, height: TILE, borderRadius: 8, overflow: 'hidden', borderWidth: 2, borderColor: 'transparent' },
  tileOn: { borderColor: '#D93025' },
  img: { width: '100%', height: '100%' },
  check: {
    position: 'absolute', top: 6, right: 6, width: 22, height: 22, borderRadius: 11,
    borderWidth: 2, borderColor: '#fff', backgroundColor: 'rgba(0,0,0,0.25)', alignItems: 'center', justifyContent: 'center',
  },
  checkOn: { backgroundColor: '#D93025' },
  checkText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  badge: {
    position: 'absolute', bottom: 4, left: 4, color: '#fff', fontSize: 11, fontWeight: '600',
    backgroundColor: 'rgba(0,0,0,0.5)', paddingHorizontal: 5, borderRadius: 4, overflow: 'hidden',
  },
  footer: {
    position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', gap: 10,
    padding: 16, paddingBottom: 32, backgroundColor: '#fff', borderTopWidth: 1, borderColor: '#E5E5E2',
  },
  secondary: { paddingVertical: 14, paddingHorizontal: 18, borderRadius: 12, backgroundColor: '#EEE' },
  secondaryText: { fontWeight: '600', color: '#333' },
  danger: { flex: 1, backgroundColor: '#D93025', paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
});
