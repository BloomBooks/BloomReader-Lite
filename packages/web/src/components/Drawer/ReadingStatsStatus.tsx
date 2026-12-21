import ListItemButton from "@mui/material/ListItemButton";
import ListItemText from "@mui/material/ListItemText";
import { Color } from "bloom-reader-shared/dist/constants/Color";
import { FunctionComponent, useState } from "react";
import { useIntl } from "react-intl";
import { backend } from "../../api/backend";
import { useMountEffect } from "bloom-reader-shared/dist/util/useMountEffect";

/** How long the line waits before it tries again to send the reading stats, while the device is offline. */
const RETRY_MS = 5000;

/**
 * The navigation drawer's last line, as in the existing Bloom Reader: "Attempting to send reading stats..." while the
 * app sends the analytics events that wait, then "✓ All reading stats sent." once the analytics service has taken them
 * all. While the service cannot be reached it tries again every few seconds, for as long as the drawer is open. The
 * drawer shows it only while open, so each opening of the drawer tries again. A tap on it calls `onClick` and leaves the
 * drawer open, as a tap on the existing Bloom Reader's line does (see StatsLines).
 */
export const ReadingStatsStatus: FunctionComponent<{ onClick?: () => void }> = ({ onClick }) => {
    const intl = useIntl();
    const [status, setStatus] = useState<"attempting" | "sent" | "failed">("attempting");

    // An effect, because the backend sends the events outside React, and the retries must stop when the drawer closes.
    useMountEffect(() => {
        let stopped = false;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const attempt = () =>
            backend().methods.sendReadingStats().then(
                ({ allSent }) => {
                    if (stopped) return;
                    if (allSent) setStatus("sent");
                    else timer = setTimeout(attempt, RETRY_MS);
                },
                (e) => {
                    console.warn("Could not send the reading stats.", e);
                    if (!stopped) setStatus("failed");
                }
            );
        attempt();
        return () => {
            stopped = true;
            clearTimeout(timer);
        };
    });

    const text =
        status === "attempting"
            ? intl.formatMessage({ id: "attempting_to_send_reading_stats" })
            : status === "sent"
              ? `✓ ${intl.formatMessage({ id: "all_reading_stats_sent" })}`
              : intl.formatMessage({ id: "app.drawer.readingStatsFailed" });
    return (
        <ListItemButton onClick={onClick}>
            <ListItemText
                primary={text}
                sx={{ color: status === "attempting" ? Color.deemphasizeText : Color.bloomRed }}
            />
        </ListItemButton>
    );
};
