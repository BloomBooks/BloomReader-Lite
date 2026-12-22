import { ThemeProvider } from "@mui/material/styles";
import { lightTheme as bloomLightTheme } from "./bloomMaterialUiTheme";
import { Home } from "./components/Home";
import { LocalizationProvider } from "./l10n/LocalizationProvider";

function App({ uiLanguage }: { uiLanguage: string }) {
    return (
        <LocalizationProvider uiLanguage={uiLanguage}>
            <ThemeProvider theme={bloomLightTheme}>
                <Home />
            </ThemeProvider>
        </LocalizationProvider>
    );
}

export default App;
