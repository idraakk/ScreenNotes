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
    .scrim { inset: 0; background: #10251fbb; display: grid; place-items: center; padding: 16px; }
    form { width: min(100%, 1030px); max-height: calc(100vh - 32px); overflow: hidden; border: 1px solid #c4caba;
      display: grid; grid-template-rows: auto minmax(0, 1fr) auto; border-radius: 18px;
      padding: clamp(16px, 2.3vw, 26px); background: #f8f5e9; box-shadow: 0 20px 70px #0009; }
    header, footer, .tools { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    h2 { font-size: 29px; line-height: 1.2; letter-spacing: -.025em; margin: 0; }
    header button, .primary { margin-left: auto; }
    p { margin: 4px 0 12px; color: #536457; overflow-wrap: anywhere; }
    button, input, textarea, select { font: inherit; }
    button { cursor: pointer; background: #fffdf6; color: #233a2d; border: 1px solid #b9c4b5;
      border-radius: 8px; padding: 7px 11px; }
    button:disabled { opacity: .6; cursor: wait; }
    :focus-visible { outline: 2px solid #397e68; outline-offset: 2px; }
