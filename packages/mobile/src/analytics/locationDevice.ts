import AsyncStorage from "@react-native-async-storage/async-storage";
import { Alert, Linking, PermissionsAndroid } from "react-native";
import { nativeIntl } from "../l10n/nativeIntl";
import { bloomReaderAndroid } from "../util/bloomReaderAndroid";
import { track } from "./analytics";
import type { LocationDevice } from "./location";

const FINE_LOCATION = PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION;

/** The location analytics' device on Android: React Native's permissions and alerts, and modules/bloom-reader-android. */
export function locationDevice(): LocationDevice {
    const intl = nativeIntl();
    return {
        hasPermission: () => PermissionsAndroid.check(FINE_LOCATION),
        requestPermission: async () => {
            await PermissionsAndroid.request(FINE_LOCATION);
        },
        isLocationEnabled: () => bloomReaderAndroid?.isLocationEnabled() ?? false,
        lastKnownLocations: () => bloomReaderAndroid?.lastKnownLocations() ?? [],
        keepLocationCurrent: () => bloomReaderAndroid?.keepLocationCurrent(),
        openLocationSettings: () => {
            Linking.sendIntent("android.settings.LOCATION_SOURCE_SETTINGS").catch((e) =>
                console.warn("Could not open the location settings.", e)
            );
        },
        // On Android, React Native's alert is Android's AlertDialog. Of two buttons, the first is the negative one and
        // the second the positive one, as in the existing Bloom Reader's alerts.
        ask: (title, message, buttons) =>
            new Promise((resolve) =>
                Alert.alert(
                    title,
                    message,
                    buttons.map((text, index) => ({ text, onPress: () => resolve(index) })),
                    { cancelable: true, onDismiss: () => resolve(undefined) }
                )
            ),
        text: (id) => intl.formatMessage({ id }),
        track: (event, properties) => track(event, properties),
        storage: AsyncStorage,
    };
}
