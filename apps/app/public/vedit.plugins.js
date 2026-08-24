// vedit.plugins.js — optional user plugin file, auto-loaded at boot.
//
// Keep your registrations in this file; the in-app editor (Text panel </>
// button) stores its code separately and runs AFTER this file, so ids
// defined there override ids defined here.
//
// Examples (uncomment to try):
//
// vedit.registerFont({
//   id: "pacifo",
//   label: "Pacifo",
//   family: "Pacifo",
//   url: "/fonts/pacifo.woff2", // woff2/ttf served from public/ or a data: URL
// });
//
// vedit.registerFont({
//   id: "retro",
//   label: "Retro Stack",
//   stack: "'Cooper Black', 'Arial Rounded MT Bold', Verdana, sans-serif",
// });
//
// vedit.registerTextStyle({
//   id: "retro-title",
//   name: "Retro Title",
//   props: {
//     fontFamily: "'Cooper Black', 'Arial Rounded MT Bold', Verdana, sans-serif",
//     fontWeight: "800",
//     fill: "#94e2d5",
//     fontSize: 88,
//     strokeColor: "#0f766e",
//     strokeWidth: 2,
//   },
//   rotation: -3,
// });
