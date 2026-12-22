import AsyncStorage from "@react-native-async-storage/async-storage";
import { appVersion } from "./appVersion";

/**
 * Runs the task unless it has already run for this `value` of what it depends on. The value is recorded only after the
 * task succeeds, so a task that fails runs again on the next launch. `isStillDone`, when given, says whether what the
 * task made is still there; the task runs again when it is not. The value recorded before goes before the task starts, so
 * what a task leaves half made, when the app stops during it, is not taken as whole.
 */
export async function oncePerValue(
    key: string,
    value: string,
    task: () => Promise<void>,
    isStillDone: () => boolean = () => true
): Promise<void> {
    if ((await AsyncStorage.getItem(key)) === value && isStillDone()) return;
    await AsyncStorage.removeItem(key);
    await task();
    await AsyncStorage.setItem(key, value);
}

/** Runs the task on the first run after an install or an update (see oncePerValue). */
export function oncePerAppVersion(
    key: string,
    task: () => Promise<void>,
    isStillDone?: () => boolean
): Promise<void> {
    return oncePerValue(key, appVersion(), task, isStillDone);
}
