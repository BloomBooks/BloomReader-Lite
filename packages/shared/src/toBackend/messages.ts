import { BloomLibraryMessage } from "./bloomLibraryMessages";
import { BloomPlayerMessage } from "./bloomPlayerMessages";
import { RequestToBackend } from "./requests";

export type MessageToBackend =
    | BloomPlayerMessage
    | BloomLibraryMessage
    | RequestToBackend;
