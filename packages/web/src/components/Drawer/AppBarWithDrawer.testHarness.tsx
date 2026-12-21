import { ComponentProps } from "react";
import { AppBarWithDrawer as AppBarWithDrawerItself } from "./AppBarWithDrawer";

/** For the drawer's tests: the top-level app bar and its drawer, with handlers that do nothing unless a test gives one. */
export function AppBarWithDrawer(props: Partial<ComponentProps<typeof AppBarWithDrawerItself>>) {
    return (
        <AppBarWithDrawerItself
            onOpenFile={() => {}}
            onWifiBookReceived={() => {}}
            onLostBooks={() => {}}
            {...props}
        />
    );
}
