(() => {
  let editor;
  let capturing = false;
  let toast;
  let toastTimer;

  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
    :host { all: initial; color-scheme: light; }
    * { box-sizing: border-box; }
    .scrim, .toast { position: fixed; z-index: 2147483647; font: 16px/1.48 system-ui,sans-serif; color: #233a2d; }
