// mse-voicekit inside CodeZoo (codezoo_plugin.py): so far a link to the teach page in the
// Grown-ups area. Voice commands in the levels come later.
export function setup(codezoo) {
  codezoo.addForGrownUps({
    title: { en: "Voice commands (experiment)", sk: "Hlasové príkazy (pokus)" },
    text: {
      en: "A child can teach the computer their own words for the commands, in any language and way of speaking. The levels don't listen yet; this page is for teaching and testing. Nothing said leaves this device.",
      sk: "Dieťa môže počítač naučiť svoje vlastné slová pre príkazy, v hocijakom jazyku a s hocijakou výslovnosťou. Levely zatiaľ nepočúvajú; táto stránka je na učenie a skúšanie. Nič z povedaného neodchádza z tohto zariadenia.",
    },
    label: { en: "Teach words", sk: "Učiť slová" },
    href: "index.html",
  });
}
