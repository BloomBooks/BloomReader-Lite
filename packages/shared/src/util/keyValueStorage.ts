/** Storage of text under keys, such as the app's analytics keep. React Native's AsyncStorage has this shape. */
export type KeyValueStorage = {
    getItem(key: string): Promise<string | null>;
    setItem(key: string, value: string): Promise<void>;
};
