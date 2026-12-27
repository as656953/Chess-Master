/** cm-chessboard ships plain ES modules without type declarations. */
declare module 'cm-chessboard/src/Chessboard.js' {
  export const Chessboard: any;
  export const COLOR: { white: 'w'; black: 'b' };
  export const INPUT_EVENT_TYPE: Record<string, string>;
  export const BORDER_TYPE: Record<string, string>;
}
declare module 'cm-chessboard/src/extensions/markers/Markers.js' {
  export const Markers: any;
  export const MARKER_TYPE: Record<string, unknown>;
}
declare module 'cm-chessboard/src/extensions/arrows/Arrows.js' {
  export const Arrows: any;
  export const ARROW_TYPE: Record<string, unknown>;
}
declare module 'cm-chessboard/src/extensions/promotion-dialog/PromotionDialog.js' {
  export const PromotionDialog: any;
  export const PROMOTION_DIALOG_RESULT_TYPE: Record<string, string>;
}
declare module 'cm-chessboard/src/extensions/accessibility/Accessibility.js' {
  export const Accessibility: unknown;
}
