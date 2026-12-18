// The library bar's buttons. library.mjs handles the messages, and calls setTitle when the site's page changes.
document.getElementById("back").addEventListener("click", () => window.ParentProxy.postMessage("library-back"));
document.getElementById("home").addEventListener("click", () => window.ParentProxy.postMessage("go_home"));

window.setTitle = (title) => {
    document.getElementById("title").textContent = title;
};
