// The library bar's buttons. src/library.ts handles the messages, and calls showBar when the site's page changes.
// src/libraryPreload.ts provides window.ParentProxy.
const element = (id) => document.getElementById(id);

element("back").addEventListener("click", () => window.ParentProxy.postMessage("library-back"));
element("home").addEventListener("click", () => window.ParentProxy.postMessage("go_home"));

/** Shows the page's title, and a message in place of the site, if any. */
window.showBar = ({ title, message }) => {
    element("title").textContent = title;
    element("message").textContent = message;
};
