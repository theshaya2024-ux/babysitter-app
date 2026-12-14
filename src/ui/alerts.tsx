/** New alerts for this person (the same ones that pop up on the phone). */
import { router } from 'expo-router';
import { collection, doc, limit, onSnapshot, orderBy, query, updateDoc, where } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { db } from '@/lib/firebase';
import { Button, Card, H2, P, Pill, Row } from './kit';
import { colors } from './theme';

interface Alert { id: string; title: string; body: string; link?: string }

export function AlertsBox({ uid }: { uid: string }) {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  useEffect(() => onSnapshot(
    query(collection(db, 'notifications'), where('uid', '==', uid), where('read', '==', false), orderBy('createdAt', 'desc'), limit(5)),
    (s) => setAlerts(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Alert, 'id'>) }))),
    () => setAlerts([]),
  ), [uid]);
  if (!alerts.length) return null;
  const seen = (id: string) => updateDoc(doc(db, 'notifications', id), { read: true }).catch(() => undefined);
  return (
    <Card accent="gold">
      <Row><H2>{alerts.length === 1 ? 'New alert' : `${alerts.length} new alerts`}</H2><Pill text="New" tone="lamp" dot /></Row>
      {alerts.map((a, i) => (
        <View key={a.id} style={[{ gap: 2, paddingVertical: 4 }, i > 0 && { borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 10 }]}>
          <Pressable accessibilityRole="button" onPress={() => { void seen(a.id); if (a.link) router.push(a.link as never); }}>
            <P style={{ fontWeight: '700' }}>{a.title}</P>
            <P muted>{a.body}</P>
          </Pressable>
        </View>
      ))}
      <Button kind="ghost" title="OK, seen" onPress={() => alerts.forEach((a) => seen(a.id))} />
    </Card>
  );
}
