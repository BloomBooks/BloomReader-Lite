import type { WifiProgress } from "bloom-reader-shared/dist/bridge/contract";
import { createIntl } from "react-intl";
import { describe, expect, test } from "vite-plus/test";
import { englishMessages } from "../../l10n/messages";
import { wifiProgressText } from "./wifiProgressText";

const intl = createIntl({ locale: "en", messages: englishMessages });
const book = {
    id: "b",
    title: "The Moon",
    allTitles: {},
    tags: [],
    features: [],
    hasThumbnail: false,
    modifiedAt: 1,
};

describe("wifiProgressText", () => {
    test.each<[WifiProgress, string]>([
        [{ step: "noWifi" }, "The device does not appear to be connected to a WiFi network.\n\n"],
        [
            { step: "looking", network: '"HomeNet"' },
            'Looking for book advertisements on WiFi network "HomeNet"…\n\n',
        ],
        [
            { step: "looking", network: "HomeNet" },
            'Looking for book advertisements on WiFi network "HomeNet"…\n\n',
        ],
        [
            { step: "looking", network: null },
            'Looking for book advertisements on WiFi network "Device Hotspot"…\n\n',
        ],
        [
            { step: "editorTooOld" },
            "You need a newer version of Bloom editor to exchange data with this BloomReader\n",
        ],
        [
            { step: "readerTooOld" },
            "You need a newer version of BloomReader to exchange data with this sender\n",
        ],
        [
            { step: "alreadyHave", title: "The Moon" },
            'Found "The Moon", already have this version.\n\n',
        ],
        [
            { step: "requesting", title: "The Moon", sender: "OFFICE-PC", newVersion: false },
            'Found "The Moon" from "OFFICE-PC", requesting…\n',
        ],
        [
            { step: "requesting", title: "The Moon", sender: "OFFICE-PC", newVersion: true },
            'Found new version of "The Moon" from "OFFICE-PC", requesting…\n',
        ],
        [{ step: "downloading" }, "Downloading…\n"],
        [{ step: "done", item: book }, "Done.\n\n"],
        [
            { step: "failed" },
            "Something went wrong. If the source is still available, we'll try again soon.\n\n",
        ],
    ])("%o is the existing Bloom Reader's line", (progress, text) => {
        expect(wifiProgressText(intl, progress)).toBe(text);
    });
});
