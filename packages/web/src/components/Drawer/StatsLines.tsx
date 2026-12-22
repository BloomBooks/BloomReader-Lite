import ListItemButton from "@mui/material/ListItemButton";
import ListItemText from "@mui/material/ListItemText";
import type { StatsId } from "bloom-reader-shared/dist/bridge/contract";
import { Color } from "bloom-reader-shared/dist/constants/Color";
import { useMountEffect } from "bloom-reader-shared/dist/util/useMountEffect";
import { FunctionComponent, useRef, useState } from "react";
import { backend } from "../../api/backend";
import { warn } from "../../api/warn";
import { ReadingStatsStatus } from "./ReadingStatsStatus";

/**
 * The drawer's last two lines, as in the existing Bloom Reader: the reading stats' status, and "Stats ID: <device>
 * (<project>)" in grey, or a blank line when there is no Stats ID. The third tap on either line since the drawer opened
 * calls `onTripleTap`, for the Stats ID dialog; the first two do nothing. The drawer shows the lines only while open, so
 * each opening reads the Stats ID again and starts the count afresh. A backend that sends no reading stats
 * (`readingStats` false) gets only the Stats ID line.
 */
export const StatsLines: FunctionComponent<{ readingStats: boolean; onTripleTap: () => void }> = ({
    readingStats,
    onTripleTap,
}) => {
    const [statsId, setStatsId] = useState<StatsId | null>(null);
    const taps = useRef(0);

    // An effect, because the Stats ID is in the backend, outside React.
    useMountEffect(() => {
        backend()
            .methods.getStatsId()
            .then((result) => setStatsId(result.statsId))
            .catch(warn("Could not get the Stats ID."));
    });

    const tap = () => {
        taps.current++;
        if (taps.current >= 3) onTripleTap();
    };

    return (
        <>
            {readingStats && <ReadingStatsStatus onClick={tap} />}
            <ListItemButton onClick={tap}>
                <ListItemText
                    // A blank line keeps the height of a line, as the existing Bloom Reader's empty item does.
                    primary={statsId ? `Stats ID: ${statsId.device} (${statsId.project})` : "\u00a0"}
                    sx={{ color: Color.deemphasizeText }}
                />
            </ListItemButton>
        </>
    );
};
