import AsyncStorage from "@react-native-async-storage/async-storage";
import { oncePerValue as oncePerStoredValue } from "bloom-reader-shared/backend/oncePerValue";
import { appVersion } from "./appVersion";

/** Runs the task unless it has already run for this `value`, which AsyncStorage records (see the shared oncePerValue). */
export function oncePerValue(
    key: string,
    value: string,
    task: () => Promise<void>,
    isStillDone?: () => boolean
): Promise<void> {
    return oncePerStoredValue(AsyncStorage, key, value, task, isStillDone);
}

/** Runs the task on the first run after an install or an update (see oncePerValue). */
export function oncePerAppVersion(
    key: string,
    task: () => Promise<void>,
    isStillDone?: () => boolean
): Promise<void> {
    return oncePerValue(key, appVersion(), task, isStillDone);
}
