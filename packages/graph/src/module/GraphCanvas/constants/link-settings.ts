import type { LinkOptionsInterface, LinkSettingsInterface } from "../types/link-settings";

export const LINK_SETTINGS: Omit<
  Required<LinkSettingsInterface<Record<string, unknown>, Record<string, unknown>>>,
  "options"
> = {
  hairline: true,
  hairlineWidth: 1,
  curve: true,
  arrow: true,
  arrowByHighlight: true,
  particles: true,
  // spawn one more particle for N px
  particleCountByDistance: 25,
  // speed for 1px
  particleSpeedByDistance: 50,
};

export const LINK_OPTIONS: Omit<
  Required<LinkOptionsInterface<Record<string, unknown>, Record<string, unknown>>>,
  "drawLink" | "drawExtraLink"
> = {
  alpha: 1,
  width: 1,
  color: "#C5C5C5FF",
  arrowColor: "#C5C5C5FF",
  arrowAlpha: 1,
  arrowSize: 2,
  arrowBorderColor: "#C5C5C5FF",
  arrowBorderWidth: 0.1,
  particleAlpha: 1,
  particleColor: "#C5C5C5FF",
  particleBorderColor: "#C5C5C5FF",
  particleBorderWidth: 0.1,
  particleRadius: 0.5,
};
