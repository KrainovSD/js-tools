import plugins from "@krainovsd/presets/eslint";

export default [
  ...plugins.presets.vue,
  {
    ignores: [
      "tmp/",
      "node_modules/",
      "lib/",
      "src/typescript/",
      ".turbo/",
      "dist/",
      "storybook-static/",
      "bench/",
    ],
  },
  {
    rules: {
      camelcase: "off",
      "max-params": "off",
      "no-warning-comments": "off",
      "@typescript-eslint/no-invalid-void-type": "off",
    },
  },
];
