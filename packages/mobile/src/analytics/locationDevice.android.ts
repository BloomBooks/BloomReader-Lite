import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import { Alert, Linking, PermissionsAndroid } from "react-native";
import { nativeIntl } from "../l10n/nativeIntl";
import { bloomReaderAndroid } from "../util/bloomReaderAndroid";
import { track } from "./analytics";
import type { LocationDevice } from "./location";

const FINE_LOCATION = PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION;
const COARSE_LOCATION = PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION;

/**
 * The location analytics' device on Android: React Native's permissions and alerts, expo-location, and the last
 * location of each of Android's providers from modules/bloom-reader-android, which no Expo module gives.
 */
export function locationDevice(): LocationDevice {
    const intl = nativeIntl();
    let keepingCurrent = false;
    return {
        hasPermission: () => PermissionsAndroid.check(FINE_LOCATION),
        // Android 12 and later ignore a request for the fine location that does not ask for the coarse one with it.
        requestPermission: async () => {
            await PermissionsAndroid.requestMultiple([FINE_LOCATION, COARSE_LOCATION]);
        },
        isLocationEnabled: () => Location.hasServicesEnabledAsync(),
        lastKnownLocations: () => bloomReaderAndroid?.lastKnownLocations() ?? [],
        // An hourly request, as the existing Bloom Reader makes, once for each run of the app. The locations themselves
        // are ignored; the requests keep the providers' last known locations recent. No dialog asks the user to turn on
        // better accuracy, as the existing Bloom Reader shows none.
        keepLocationCurrent: () => {
            if (keepingCurrent) return;
            keepingCurrent = true;
            Location.watchPositionAsync(
                {
                    accuracy: Location.Accuracy.High,
                    timeInterval: 60 * 60_000,
                    distanceInterval: 0,
                    mayShowUserSettingsDialog: false,
                },
                () => {}
            ).catch((e: unknown) => {
                keepingCurrent = false;
                console.warn("Could not keep the location current.", e);
            });
        },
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
