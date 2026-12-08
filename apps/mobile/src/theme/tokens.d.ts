type Shades<K extends number> = { readonly [P in K]: string };
export declare const colors: {
  readonly brand: Shades<50 | 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900>;
  readonly teal: Shades<50 | 100 | 200 | 400 | 500 | 600 | 700>;
  readonly surface: string;
  readonly card: string;
  readonly line: string;
  readonly ink: Shades<300 | 400 | 500 | 700 | 900>;
  readonly success: Shades<50 | 600 | 700>;
  readonly warning: Shades<50 | 600 | 700>;
  readonly danger: Shades<50 | 600 | 700>;
  readonly info: Shades<50 | 600>;
};
