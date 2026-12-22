import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogContent from "@mui/material/DialogContent";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { Color } from "bloom-reader-shared/dist/constants/Color";
import { useMountEffect } from "bloom-reader-shared/dist/util/useMountEffect";
import { FunctionComponent, useState } from "react";
import { useIntl } from "react-intl";
import { backend } from "../../api/backend";
import { warn } from "../../api/warn";

/**
 * The existing Bloom Reader's dialog for the analytics' project and device ID (its "Stats ID"), which a triple tap on
 * the drawer's analytics lines opens: no title, an English explanation, the two fields filled with the stored values,
 * Save and Cancel. Save needs both fields; the Stats ID cannot be cleared. A touch outside it, or Back, cancels it.
 */
export const StatsIdDialog: FunctionComponent<{ onClose: () => void }> = ({ onClose }) => {
    const intl = useIntl();
    const [project, setProject] = useState("");
    const [device, setDevice] = useState("");
    const [errors, setErrors] = useState<{ project?: string; device?: string }>({});

    // An effect, because the stored Stats ID is in the backend, outside React.
    useMountEffect(() => {
        backend()
            .methods.getStatsId()
            .then(({ statsId }) => {
                if (!statsId) return;
                setProject(statsId.project);
                setDevice(statsId.device);
            })
            .catch(warn("Could not get the Stats ID."));
    });

    // The English of the existing Bloom Reader's AnalyticsDeviceInfoEntryDialogFragment.
    const save = () => {
        const trimmed = { project: project.trim(), device: device.trim() };
        setErrors({
            project: trimmed.project ? undefined : "project is required",
            device: trimmed.device ? undefined : "device ID is required",
        });
        if (!trimmed.project || !trimmed.device) return;
        backend().methods.setStatsId(trimmed).catch(warn("Could not save the Stats ID."));
        onClose();
    };

    return (
        <Dialog open onClose={onClose}>
            <DialogContent sx={{ display: "flex", flexDirection: "column", px: "20px" }}>
                <Typography
                    sx={{ color: Color.primary, textAlign: "center", mt: "10px", mb: "30px" }}
                >
                    Enter project and device ID to record stats specific to this device
                </Typography>
                <TextField
                    variant="standard"
                    placeholder="project"
                    value={project}
                    onChange={(e) => setProject(e.target.value)}
                    error={errors.project !== undefined}
                    helperText={errors.project}
                    slotProps={{ htmlInput: { "aria-label": "project", autoComplete: "off" } }}
                />
                <TextField
                    variant="standard"
                    placeholder="device ID"
                    value={device}
                    onChange={(e) => setDevice(e.target.value)}
                    error={errors.device !== undefined}
                    helperText={errors.device}
                    slotProps={{ htmlInput: { "aria-label": "device ID", autoComplete: "off" } }}
                    sx={{ mt: 1, mb: 2 }}
                />
                <Button
                    fullWidth
                    onClick={save}
                    sx={{
                        backgroundColor: Color.bloomRed,
                        color: "#fff",
                        "&:hover": { backgroundColor: Color.bloomRed },
                    }}
                >
                    Save
                </Button>
                <Button fullWidth onClick={onClose} sx={{ color: Color.bloomRed }}>
                    {intl.formatMessage({ id: "cancel" })}
                </Button>
            </DialogContent>
        </Dialog>
    );
};
