/** A piece of text, and the URL that it links to when it is a link. */
export interface TextPiece {
    text: string;
    url?: string;
}

// An email address, or a web address with or without its scheme, such as "sil.org" or
// "github.com/bloombooks/bloom-player". A web address ends before punctuation that ends a sentence.
const linkPattern =
    /([\w.+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+)|((?:https?:\/\/)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}(?:\/[^\s]*[^\s.,;:!?)"'])?)/gi;

/**
 * Splits text into plain pieces and links, for the About and Release Notes dialogs. The existing Bloom Reader turns
 * the same kinds of address into links with Android's `Linkify.ALL`, which adds "http://" to a web address that has no
 * scheme and "mailto:" to an email address.
 */
export function findLinks(text: string): TextPiece[] {
    const pieces: TextPiece[] = [];
    let end = 0;
    for (const match of text.matchAll(linkPattern)) {
        const [link, email] = match;
        if (match.index > end) pieces.push({ text: text.slice(end, match.index) });
        const url = email
            ? `mailto:${email}`
            : /^https?:\/\//i.test(link)
              ? link
              : `http://${link}`;
        pieces.push({ text: link, url });
        end = match.index + link.length;
    }
    if (end < text.length) pieces.push({ text: text.slice(end) });
    return pieces;
}
