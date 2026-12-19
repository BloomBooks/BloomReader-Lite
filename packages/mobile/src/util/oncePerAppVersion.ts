import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";

// Runs the task on the first run after an install or an update, the way the existing Bloom Reader's
// isFirstRunAfterInstallOrUpdate gates its sample book. The version is recorded only after the task
// succeeds, so a task that fails runs again on the next launch.
export async function oncePerAppVersion(
    key: string,
    task: () => Promise<void>
): Promise<void> {
    const appVersion = Constants.expoConfig?.version ?? "";
    if ((await AsyncStorage.getItem(key)) === appVersion) return;
    await task();
    await AsyncStorage.setItem(key, appVersion);
}
