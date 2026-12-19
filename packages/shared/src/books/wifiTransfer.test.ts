import { describe, expect, test } from "vite-plus/test";
import {
    bookRequestMessage,
    isSameBookVersion,
    parseAdvertisement,
    protocolProblem,
    quotedNetworkName,
} from "./wifiTransfer";

describe("parseAdvertisement", () => {
    test("reads the advertisement that Bloom Editor broadcasts", () => {
        // WiFiAdvertiser's fields, with the two that the phone does not read.
        const packet = JSON.stringify({
            title: "The Moon and the Cap",
            version: "a1b2c3",
            language: "en",
            protocolVersion: "2.0",
            sender: "OFFICE-PC",
            senderIP: "192.168.1.20",
        });
        expect(parseAdvertisement(packet)).toEqual({
            title: "The Moon and the Cap",
            version: "a1b2c3",
            protocolVersion: 2,
            sender: "OFFICE-PC",
        });
    });

    test("gives a missing protocol version 0.0 and a missing sender 'unknown'", () => {
        expect(parseAdvertisement('{"title":"T","version":"v"}')).toEqual({
            title: "T",
            version: "v",
            protocolVersion: 0,
            sender: "unknown",
        });
    });

    test("reads numbers as text, as JSONObject.getString does", () => {
        expect(
            parseAdvertisement('{"title":12,"version":3,"protocolVersion":2.5,"sender":true}')
        ).toEqual({ title: "12", version: "3", protocolVersion: 2.5, sender: "true" });
    });

    test("allows spaces around the protocol version, as Float.parseFloat does", () => {
        expect(
            parseAdvertisement('{"title":"T","version":"v","protocolVersion":" 2.0 "}')
                ?.protocolVersion
        ).toBe(2);
    });

    test.each([
        ["text that is not JSON", "hello"],
        ["an empty packet", ""],
        ["a JSON array", '["T","v"]'],
        ["JSON that is not an object", '"T"'],
        ["no title", '{"version":"v","protocolVersion":"2.0"}'],
        ["no version", '{"title":"T","protocolVersion":"2.0"}'],
        ["a null title", '{"title":null,"version":"v"}'],
        ["a title that is an object", '{"title":{},"version":"v"}'],
        ["a protocol version that is not a number", '{"title":"T","version":"v","protocolVersion":"two"}'],
        ["an empty protocol version", '{"title":"T","version":"v","protocolVersion":""}'],
    ])("ignores %s", (_, packet) => {
        expect(parseAdvertisement(packet)).toBeUndefined();
    });
});

describe("protocolProblem", () => {
    test.each([
        [0, "editorTooOld"],
        [1.9, "editorTooOld"],
        [2, undefined],
        [2.9, undefined],
        [3, "readerTooOld"],
        [4.1, "readerTooOld"],
    ])("protocol %s gives %s", (version, problem) => {
        expect(protocolProblem(version)).toBe(problem);
    });
});

describe("isSameBookVersion", () => {
    test("compares the texts exactly", () => {
        expect(isSameBookVersion("abc", "abc")).toBe(true);
        expect(isSameBookVersion("abc", "abd")).toBe(false);
        expect(isSameBookVersion("abc", "ABC")).toBe(false);
        expect(isSameBookVersion("abc", "abc ")).toBe(false);
    });

    test("ignores a byte order mark at the start of either", () => {
        expect(isSameBookVersion("\uFEFFabc", "abc")).toBe(true);
        expect(isSameBookVersion("abc", "\uFEFFabc")).toBe(true);
        expect(isSameBookVersion("\uFEFFabc", "\uFEFFabc")).toBe(true);
    });
});

describe("bookRequestMessage", () => {
    test("is the JSON that Bloom Editor reads from the request", () => {
        expect(JSON.parse(bookRequestMessage("192.168.1.31", "Pixel 7"))).toEqual({
            deviceAddress: "192.168.1.31",
            deviceName: "Pixel 7",
        });
    });
});

describe("quotedNetworkName", () => {
    test.each([
        ["HomeNet", '"HomeNet"'],
        ['"HomeNet"', '"HomeNet"'],
        ['"HomeNet', '"HomeNet"'],
        ['HomeNet"', '"HomeNet"'],
        ["<unknown ssid>", '"<unknown ssid>"'],
    ])("quotes %s as %s", (name, quoted) => {
        expect(quotedNetworkName(name)).toBe(quoted);
    });
});
