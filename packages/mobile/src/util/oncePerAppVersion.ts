import AsyncStorage from "@react-native-async-storage/async-storage";
import { appVersion } from "./appVersion";

// Runs the task on the first run after an install or an update, the way the existing Bloom Reader's
// isFirstRunAfterInstallOrUpdate gates its sample book. The version is recorded only after the task
// succeeds, so a task that fails runs again on the next launch.
export async function oncePerAppVersion(
    key: string,
    task: () => Promise<void>
): Promise<void> {
    const version = appVersion();
    if ((await AsyncStorage.getItem(key)) === version) return;
    await task();
    await AsyncStorage.setItem(key, version);
}
