// The script of an activity that the book brings, which Bloom Player runs in its own page.
setInterval(
    () =>
        document
            .querySelectorAll("iframe[src*=probe]")
            .forEach((frame) => frame.contentWindow.postMessage("activity", "*")),
    200
);
export const activityRequirements = () => ({});
export default class {}
