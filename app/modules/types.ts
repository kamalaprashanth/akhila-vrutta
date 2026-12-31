/** What every module gives the shell. */
export interface Module {
  /** Route id, used in the address: #/money */
  id: string;
  /** Tab label (also the page title) */
  label: string;
  /** A shorter tab label when the full one doesn't fit the phone's tab bar */
  tab?: string;
  /** Inline SVG path data for the tab icon (24×24, stroked) */
  icon: string;
  /** The section's own pages: tabs at the top */
  subs?(): Sub[];
  /** Extra entries after the tabs (none since the revamp) */
  more?(): Sub[];
  /** The tab open now */
  sub?(): string;
  /** The bottom-bar place this page belongs to now, when it isn't the module's own (Money settings: "more") */
  place?(): string;
  /** Where the header's back arrow goes now ("" = none, or the default: More for sections under More) */
  back?(): string;
  /** Handles the back arrow itself, when it can (a level inside a page, or a step back in the browser's history); false: go to back() */
  up?(): boolean;
  /** Keep the section's tabs with the back arrow (a level inside a tab's page, Your advisor under Insights) */
  keepTabs?(): boolean;
  /** The page title now, when it isn't the label */
  title?(): string;
  /** A second line under the title (Home: the date) */
  note?(): string;
  /** The new design: the place this page is in now and the tab that's lit, when it isn't the module's own */
  spot?(): import("../orbit/frame.ts").Spot;
  /** Not listed in the side menu (reached another way, like Search) */
  hidden?: boolean;
  /** Renders the module's page into the main area */
  render(root: HTMLElement): void;
}

export interface Sub { id: string; label: string; icon: string; href: string }
