import { ThemeProvider } from "@mui/material/styles";
import { lightTheme as bloomLightTheme } from "./bloomMaterialUiTheme";
import { Home } from "./components/Home";
import { LocalizationProvider } from "./l10n/LocalizationProvider";
import { getQueryParam } from "./util/UrlUtil";

function App({ uiLanguage }: { uiLanguage: string }) {
    const booksUrlRoot = getQueryParam("booksUrlRoot") ?? "../Books";

    console.info({ booksUrlRoot });

    return (
        <LocalizationProvider uiLanguage={uiLanguage}>
            <ThemeProvider theme={bloomLightTheme}>
                <Home booksUrlRoot={booksUrlRoot} />
            </ThemeProvider>
        </LocalizationProvider>
    );
}

export default App;
