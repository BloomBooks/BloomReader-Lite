// The library bar's buttons. library.mjs handles the messages, and calls setTitle when the site's page changes.
// libraryPreload.cjs provides window.ParentProxy.
const page = /** @type {any} */ (window);

/** @param {string} id */
const element = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

element("back").addEventListener("click", () => page.ParentProxy.postMessage("library-back"));
element("home").addEventListener("click", () => page.ParentProxy.postMessage("go_home"));

/** @param {string} title */
page.setTitle = (title) => {
    element("title").textContent = title;
};
