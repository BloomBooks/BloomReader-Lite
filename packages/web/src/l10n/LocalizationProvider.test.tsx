import { act } from "react";
import { createRoot } from "react-dom/client";
import { FormattedMessage } from "react-intl";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { LocalizationProvider } from "./LocalizationProvider";
import { setUpUiLanguage } from "./messages";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => vi.unstubAllGlobals());

/** Starts the UI as on a device whose languages are these, and shows one existing and one new string. */
async function showOnDevice(languages: string[]) {
    vi.stubGlobal("navigator", { ...navigator, languages, language: languages[0] });
    const uiLanguage = setUpUiLanguage();
    const container = document.createElement("div");
    const root = createRoot(container);
    await act(async () =>
        root.render(
            <LocalizationProvider uiLanguage={uiLanguage}>
                <FormattedMessage id="get_more_books" />|<FormattedMessage id="app.bookList.talkingBook" />
            </LocalizationProvider>,
        ),
    );
    const text = container.textContent;
    act(() => root.unmount());
    return text;
}

test("a French device gets the existing Bloom Reader's French, and English for a new string", async () => {
    expect(await showOnDevice(["fr-CA", "en"])).toBe("Téléchargez d'autres livres depuis notre bibliothèque|Talking Book");
    expect(document.documentElement.lang).toBe("fr");
    expect(document.documentElement.dir).toBe("ltr");
});

test("a Dari device gets a right-to-left page", async () => {
    await showOnDevice(["fa-AF"]);
    expect(document.documentElement.lang).toBe("prs");
    expect(document.documentElement.dir).toBe("rtl");
});

test("a device in a language that does not ship gets English", async () => {
    expect(await showOnDevice(["de-DE"])).toBe("Get more books from our library|Talking Book");
    expect(document.documentElement.lang).toBe("en");
});
