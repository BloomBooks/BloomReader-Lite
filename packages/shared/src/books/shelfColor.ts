// A shelf's colour, as its .bloomshelf file gives it: hex digits without "#". The existing Bloom Reader passes "#" and
// the digits to Android's Color.parseColor, which reads six digits as RRGGBB and eight as AARRGGBB.

/** The channels of a shelf's colour, or undefined when Color.parseColor would refuse it. */
function channelsOf(color: string): { a: number; r: number; g: number; b: number } | undefined {
    if (!/^([0-9a-f]{6}|[0-9a-f]{8})$/i.test(color)) return undefined;
    const value = parseInt(color, 16);
    return {
        a: color.length === 8 ? Math.floor(value / 0x1000000) : 255,
        r: (value >> 16) & 0xff,
        g: (value >> 8) & 0xff,
        b: value & 0xff,
    };
}

/**
 * The shelf's colour as CSS, or undefined when the existing Bloom Reader could not read it. Its shelf rows then keep
 * their own background.
 */
export function shelfCssColor(color: string): string | undefined {
    const channels = channelsOf(color);
    if (!channels) return undefined;
    const { a, r, g, b } = channels;
    return `rgba(${r}, ${g}, ${b}, ${a / 255})`;
}

/**
 * The colour of the text, the back arrow and the shelf icon on the shelf screen's app bar, as the existing Bloom
 * Reader's `pickTextColorBasedOnBgColor` picks it. That code means to compare the colour's luminance with 0.179, but it
 * divides each channel by 255 as integers, so a channel counts only when it is 255: the result is black when red or
 * green is 255 and white otherwise. This keeps that result.
 */
export function shelfForegroundColor(color: string): "black" | "white" {
    const channels = channelsOf(color);
    return channels && (channels.r === 255 || channels.g === 255) ? "black" : "white";
}
