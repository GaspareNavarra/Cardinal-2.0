// Solo per il controllo dei tipi (tests: npm run tipi), il browser non lo carica.
// Cardinal lavora sul DOM senza cast: e.target.closest(...), el.dataset, el.style su ciò che torna da
// querySelector. Qui si dice al controllo che è normale, così segnala solo gli errori veri
// (nomi sbagliati, import mancanti, funzioni chiamate male) e non centinaia di "potrebbe non essere un HTMLElement".
export {};
declare global {
  interface EventTarget { closest(selectors: string): any; }
  interface Element {
    dataset: DOMStringMap; style: CSSStyleDeclaration; hidden: boolean;
    offsetHeight: number; offsetWidth: number; focus(options?: FocusOptions): void;
  }
  interface ChildNode { animate(k: Keyframe[] | PropertyIndexedKeyframes, o?: number | KeyframeAnimationOptions): Animation; getBoundingClientRect(): DOMRect; }
  // Lettore di codici a barre di Chrome e Android (scanner.js), non ancora nei tipi di TypeScript
  var BarcodeDetector: any;
}
