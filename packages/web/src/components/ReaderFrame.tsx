/** @jsxImportSource @emotion/react **/
import { css } from "@emotion/react";
import { FunctionComponent, useEffect, useRef } from "react";
import { backend } from "../api/backend";

/**
 * SPIKE (player frame): Bloom Player in a full-screen frame over the book list, which stays loaded underneath with its
 * scroll, shelf and selection. Bloom Player posts its messages to its parent window (this page) with
 * `window.parent.postMessage(json, "*")`. Its Back button closes the frame here; every other message goes on to the
 * host as a `bloomPlayerMessage` call. The host's messages for Bloom Player arrive as `toBloomPlayer` events and are
 * posted into the frame, where Bloom Player listens for them.
 */
export const ReaderFrame: FunctionComponent<{
    url: string;
    onClose: () => void;
}> = ({ url, onClose }) => {
    const frameRef = useRef<HTMLIFrameElement>(null);

    // An effect, because the messages come from the frame's window, outside React.
    useEffect(() => {
        const receive = (event: MessageEvent) => {
            // Only what the frame posted; the page's own bridge messages also arrive at this window.
            if (event.source !== frameRef.current?.contentWindow) return;
            let message: unknown;
            try {
                message = JSON.parse(String(event.data));
            } catch {
                return;
            }
            const messageType = (message as { messageType?: unknown })?.messageType;
            console.log(`[ReaderFrame] Bloom Player posted ${String(messageType)}`);
            if (messageType === "backButtonClicked") {
                onClose();
                return;
            }
            backend()
                .methods.bloomPlayerMessage(message as never)
                .catch((e) => console.warn(`Could not pass on Bloom Player's ${String(messageType)}.`, e));
        };
        window.addEventListener("message", receive);
        const client = backend();
        const unsubscribe = [
            client.on("toBloomPlayer", ({ message }) => {
                console.log(`[ReaderFrame] To Bloom Player: ${message.slice(0, 80)}`);
                frameRef.current?.contentWindow?.postMessage(message, "*");
            }),
            client.on("closeBook", onClose),
        ];
        return () => {
            window.removeEventListener("message", receive);
            unsubscribe.forEach((stop) => stop());
        };
    }, [onClose]);

    // An effect, because it tells the host, outside React, that the book closed when the frame goes.
    useEffect(
        () => () => {
            backend()
                .methods.setReading({ reading: false })
                .catch((e) => console.warn("Could not report that the book closed.", e));
        },
        []
    );

    return (
        <iframe
            ref={frameRef}
            src={url}
            title="Bloom Player"
            allow="autoplay; fullscreen"
            // The host sends the book's page data once Bloom Player is listening.
            onLoad={() =>
                backend()
                    .methods.setReading({ reading: true })
                    .catch((e) => console.warn("Could not report that the book opened.", e))
            }
            css={css`
                position: fixed;
                top: 0;
                left: 0;
                width: 100vw;
                height: 100vh;
                border: none;
                z-index: 2000;
                background: black;
            `}
        />
    );
};
