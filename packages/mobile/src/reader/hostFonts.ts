import { Asset } from "expo-asset";

/**
 * The Andika fonts that Bloom Player asks the host for, under `host/fonts/<name>` beside its page, as the existing
 * Bloom Reader serves them (docs/android-reference/reader-and-library.md, 1.7). Each name the player may ask for, with
 * the font file that answers it. Andika New Basic is Andika's old name, which older books use.
 */
export function hostFonts(): [requestedName: string, font: Asset][] {
    // Metro needs each require to name its file literally.
    const styles: [suffix: string, font: Asset][] = [
        ["", Asset.fromModule(require("../../assets/fonts/Andika/Andika-Regular.ttf"))],
        [" Bold", Asset.fromModule(require("../../assets/fonts/Andika/Andika-Bold.ttf"))],
        [" Italic", Asset.fromModule(require("../../assets/fonts/Andika/Andika-Italic.ttf"))],
        [" Bold Italic", Asset.fromModule(require("../../assets/fonts/Andika/Andika-BoldItalic.ttf"))],
    ];
    return styles.flatMap(([suffix, font]) => [
        [`Andika New Basic${suffix}`, font],
        [`Andika${suffix}`, font],
    ]);
}
