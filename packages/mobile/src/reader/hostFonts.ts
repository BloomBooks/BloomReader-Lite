import { Asset } from "expo-asset";

/**
 * The Andika fonts that Bloom Player asks the host for, under `host/fonts/<name>` beside its page, as the existing
 * Bloom Reader serves them (docs/android-reference/reader-and-library.md, 1.7). Each name the player may ask for, with
 * the font file that answers it. Andika New Basic is Andika's old name, which older books use.
 */
export function hostFonts(): [requestedName: string, font: Asset][] {
    const regular = Asset.fromModule(require("../../assets/fonts/Andika/Andika-Regular.ttf"));
    const bold = Asset.fromModule(require("../../assets/fonts/Andika/Andika-Bold.ttf"));
    const italic = Asset.fromModule(require("../../assets/fonts/Andika/Andika-Italic.ttf"));
    const boldItalic = Asset.fromModule(require("../../assets/fonts/Andika/Andika-BoldItalic.ttf"));
    return [
        ["Andika New Basic", regular],
        ["Andika", regular],
        ["Andika New Basic Bold", bold],
        ["Andika Bold", bold],
        ["Andika New Basic Italic", italic],
        ["Andika Italic", italic],
        ["Andika New Basic Bold Italic", boldItalic],
        ["Andika Bold Italic", boldItalic],
    ];
}
