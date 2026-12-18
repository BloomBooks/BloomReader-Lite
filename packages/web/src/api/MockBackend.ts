import { Handlers } from "bloom-reader-lite-shared/dist/bridge/contract";
import { createServer } from "bloom-reader-lite-shared/dist/bridge/server";
import { Transport } from "bloom-reader-lite-shared/dist/bridge/transport";

/**
 * Makes local development (on a computer's browser) easier, independent of the backend.
 * Not necessary when you're testing in conjunction with a backend, and definitely don't use it in production.
 * Hack up the handlers to simulate whatever responses you want the backend to provide.
 */
export function startMockBackend(transport: Transport) {
    console.info("Starting the mock backend");
    createServer(transport, mockHandlers);
}

const mockHandlers: Handlers = {
    getBookCollection: () =>
        JSON.parse(
            `{"books":[{"filepath":"../mock-data/Books/The_Moon_and_the_Cap.bloompub","title":"The Moon and the Cap","allTitles":{"bo":"ཟླ་དཀར་དང་ཞྭ་མོ།།","en":"The Moon and the Cap","fr":"La lune et la casquette"},"tags":["topic:Story Book"],"features":["activity","quiz"],"thumbPath":"../mock-data/Books/The_Moon_and_the_Cap/thumbnail.jpg","modifiedAt":1693406201.6894588,"brandingProjectName":"Sample-Book","bloomdVersion":1}],"shelves":[]}`
        ),

    getThumbnail: async ({ thumbPath }) => ({
        data: await getImageAsBase64(thumbPath),
        format: "jpg",
    }),

    openBook: ({ bookPath }) => {
        // The mock-data script has already extracted each book into a folder beside its .bloompub file.
        const bookFolder = new URL(
            bookPath.replace(/\.bloompub$/, ""),
            window.location.href
        );
        return {
            url: `${bookFolder.href}/${encodeURIComponent(
                "The Moon and the Cap.htm"
            )}`,
        };
    },

    deleteBook: () => {
        throw new Error("The mock backend does not delete books.");
    },

    showBookList: () => {
        throw new Error("The mock backend does not show the book list.");
    },
};

async function getImageAsBase64(imageUrl: string): Promise<string> {
    const response = await fetch(imageUrl);
    if (!response.ok) {
        throw new Error(`Could not read ${imageUrl} (${response.status}).`);
    }
    const blob = await response.blob();
    const reader = new FileReader();

    return new Promise<string>((resolve, reject) => {
        reader.onload = () => {
            const base64Data = reader.result as string;
            resolve(base64Data.split(",")[1]);
        };
        reader.onerror = () => {
            reject(new Error("Error reading image data."));
        };
        reader.readAsDataURL(blob);
    });
}
