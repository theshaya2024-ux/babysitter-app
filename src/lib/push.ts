/**
 * Phone alerts. Asks permission once, gets this phone's push address and saves it on the
 * user, so the server can alert them (new job nearby, she says she finished, ...).
 */
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { arrayUnion, doc, updateDoc } from 'firebase/firestore';
import { Platform } from 'react-native';

import { db } from './firebase';

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

export async function registerForAlerts(uid: string): Promise<void> {
  try {
    if (!Device.isDevice) return; // simulators can't get alerts
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', { name: 'Alerts', importance: AndroidImportance.HIGH });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) return; // set by `eas init` before building the store app
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    await updateDoc(doc(db, 'users', uid), { pushTokens: arrayUnion(token) });
  } catch {
    // Alerts are a nice extra; the app works without them (texts still go out).
  }
}
